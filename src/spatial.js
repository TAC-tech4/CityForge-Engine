export function pointInRing(x, z, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[j]
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside
  }
  return inside
}

function distanceSquared(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1]
  const length = dx * dx + dz * dz
  const t = length ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / length)) : 0
  return (x - a[0] - t * dx) ** 2 + (z - a[1] - t * dz) ** 2
}

export class CollisionGrid {
  constructor() {
    this.cells = new Map()
  }

  add(buildings) {
    const inserts = []
    for (const [, outer, holes, , , base] of buildings) {
      if (base >= 2) continue
      const xs = outer.map(p => p[0]), zs = outer.map(p => p[1])
      const limits = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]
      const shape = { outer, holes, limits }
      for (let i = Math.floor((limits[0] - 1) / 20); i <= Math.floor((limits[2] + 1) / 20); i++) {
        for (let j = Math.floor((limits[1] - 1) / 20); j <= Math.floor((limits[3] + 1) / 20); j++) {
          const key = i + ':' + j
          if (!this.cells.has(key)) this.cells.set(key, new Set())
          this.cells.get(key).add(shape)
          inserts.push([key, shape])
        }
      }
    }
    return () => {
      for (const [key, shape] of inserts) {
        const cell = this.cells.get(key)
        cell.delete(shape)
        if (!cell.size) this.cells.delete(key)
      }
    }
  }

  blocks(x, z, radius = .42) {
    const cell = this.cells.get(Math.floor(x / 20) + ':' + Math.floor(z / 20))
    if (!cell) return false
    for (const { outer, holes, limits: [a, b, c, d] } of cell) {
      if (x < a - radius || x > c + radius || z < b - radius || z > d + radius) continue
      if (pointInRing(x, z, outer) && !holes.some(hole => pointInRing(x, z, hole))) return true
      for (const ring of [outer, ...holes]) {
        if (ring.some((p, i) => distanceSquared(x, z, p, ring[(i + 1) % ring.length]) < radius ** 2)) return true
      }
    }
    return false
  }
}

export function tileAt(world, x, z) {
  return [
    Math.max(0, Math.min(world.cols - 1, Math.floor((x - world.bounds[0]) / world.tileSize))),
    Math.max(0, Math.min(world.rows - 1, Math.floor((z - world.bounds[1]) / world.tileSize)))
  ]
}

export function tileWindow(world, x, z, radius) {
  const [col, row] = tileAt(world, x, z)
  const tiles = []
  for (let j = Math.max(0, row - radius); j <= Math.min(world.rows - 1, row + radius); j++) {
    for (let i = Math.max(0, col - radius); i <= Math.min(world.cols - 1, col + radius); i++) {
      tiles.push({ key: i + '-' + j, distance: Math.max(Math.abs(i - col), Math.abs(j - row)) })
    }
  }
  return tiles.sort((a, b) => a.distance - b.distance)
}

export function movePlayer(world, player, dx, dz, blocks) {
  const [xmin, zmin, xmax, zmax] = world.bounds
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .25))
  for (let i = 0; i < steps; i++) {
    const x = Math.max(xmin + .5, Math.min(xmax - .5, player.x + dx / steps))
    const z = Math.max(zmin + .5, Math.min(zmax - .5, player.z + dz / steps))
    if (!blocks(x, player.z)) player.x = x
    if (!blocks(player.x, z)) player.z = z
  }
}
