import { generateTile, disposeTile } from './geometry.js'
import { CollisionGrid, tileAt, tileWindow } from './spatial.js'

export async function json(url, options) {
  const response = await fetch(url, options)
  if (!response.ok) throw new Error(`${response.status} ${url}`)
  return response.json()
}

export class CityStream {
  constructor(manifest, scene, asset, onError) {
    this.world = manifest
    this.scene = scene
    this.asset = asset
    this.onError = onError
    this.collision = new CollisionGrid()
    this.active = new Map()
    this.running = 0
  }

  schedule(x, z, radius) {
    const desired = tileWindow(this.world, x, z, radius)
    const wanted = new Set(desired.map(tile => tile.key))
    for (const [key, entry] of this.active) {
      if (wanted.has(key)) continue
      entry.controller.abort()
      entry.removeCollision?.()
      if (entry.group) disposeTile(entry.group)
      this.active.delete(key)
    }
    for (const { key, distance } of desired) {
      if (!this.active.has(key)) this.active.set(key, { controller: new AbortController() })
      const entry = this.active.get(key)
      entry.near = distance === 0 || (distance === 1 && radius === 3)
    }
    this.queue = desired.map(tile => tile.key)
    this.pump()
  }

  pump() {
    for (const key of this.queue) {
      if (this.running >= 4) return
      const entry = this.active.get(key)
      if (entry.loading || entry.data || entry.retryAt > Date.now()) continue
      this.load(key, entry)
    }
  }

  async load(key, entry) {
    entry.loading = true
    this.running++
    try {
      const data = await json(this.asset(`tile-${key}.json`), { signal: entry.controller.signal })
      if (this.active.get(key) !== entry) return
      entry.data = data
      entry.removeCollision = this.collision.add(data.b)
    } catch (error) {
      if (error.name !== 'AbortError') {
        entry.retryAt = Date.now() + 3000
        this.onError(error)
      }
    } finally {
      entry.loading = false
      this.running--
      this.pump()
    }
  }

  updateMeshes() {
    // Keep tile mesh construction bounded across animation frames.
    for (const key of this.queue) {
      const entry = this.active.get(key)
      if (!entry.data || entry.builtNear === entry.near) continue
      const group = generateTile(entry.data, entry.near)
      if (entry.group) disposeTile(entry.group)
      this.scene.add(group)
      entry.group = group
      entry.builtNear = entry.near
      return
    }
  }

  blocks(x, z) {
    const next = this.active.get(tileAt(this.world, x, z).join('-'))
    return !next?.group || this.collision.blocks(x, z)
  }

  ready(x, z) {
    return tileWindow(this.world, x, z, 1).every(({ key }) => this.active.get(key)?.group)
  }
}
