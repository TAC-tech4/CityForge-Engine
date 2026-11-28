import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CollisionGrid, tileAt, tileWindow, movePlayer } from '../src/spatial.js'
import { generateTile, disposeTile } from '../src/geometry.js'

const asset = file => JSON.parse(readFileSync(new URL('../public/city/' + file, import.meta.url)))
const world = asset('manifest.json')
const tile = key => asset('tile-' + key + '.json')
const testBuilding = ['test', [[0,0],[12,0],[12,12],[0,12]], [[[3,3],[9,3],[9,9],[3,9]]], 9, 2, 0]

test('geographic extract totals match distributed tiles and three reachable starts', () => {
  assert.equal(world.areaKm2,1)
  const bins = { b:0,r:0,t:0 }
  const ids = new Set()
  for (let row = 0; row < world.rows; row++) {
    for (let col = 0; col < world.cols; col++) {
      const data = tile(col + '-' + row)
      for (const k of Object.keys(bins)) bins[k] += data[k].length
      for (const entry of data.b) {
        assert.match(entry[0],/^[wr]\d+(?::\d+)?$/)
        assert.ok(!ids.has(entry[0]))
        ids.add(entry[0])
        assert.ok(entry[3] > entry[5])
      }
      for (const [p,q,width,tier] of data.r) {
        assert.ok(Math.hypot(q[0]-p[0],q[1]-p[1]) <= 30.03)
        assert.ok(width > 0 && tier >= 0 && tier <= 2)
      }
    }
  }
  assert.deepEqual(bins,{ b:world.counts.buildings,r:world.counts.roadSegments,t:world.counts.trees })
  assert.equal(world.counts.height + world.counts.levels + world.counts.estimated,bins.b)
  assert.ok(bins.b > 500 && bins.r > 2500)
  for (const { point } of world.starts) {
    const grid = new CollisionGrid()
    for (const { key } of tileWindow(world,...point,1)) grid.add(tile(key).b)
    assert.equal(grid.blocks(...point),false)
  }
})

test('tile neighborhood is centered, clipped and ordered for fetch priority', () => {
  const [x,z] = world.starts[0].point
  assert.equal(tileWindow(world,x,z,2)[0].key,tileAt(world,x,z).join('-'))
  assert.equal(tileWindow(world,x,z,2).length,25)
  assert.equal(tileWindow(world,world.bounds[0],world.bounds[1],2).length,9)
})

test('collision respects footprint, courtyard, radius and unload', () => {
  const grid = new CollisionGrid()
  const dispose = grid.add([testBuilding])
  assert.ok(grid.blocks(1,1))
  assert.ok(grid.blocks(-.3,6))
  assert.ok(grid.blocks(3.2,6))
  assert.equal(grid.blocks(6,6),false)
  assert.equal(grid.blocks(-.6,6),false)
  dispose()
  assert.equal(grid.blocks(1,1),false)
  assert.equal(grid.cells.size,0)
})

test('collision prevents fast tunneling and slides along walls', () => {
  const grid = new CollisionGrid()
  grid.add([testBuilding])
  const player = { x:-2,z:1 }
  movePlayer(world,player,7,2,(x,z) => grid.blocks(x,z))
  assert.ok(player.x <= -.42)
  assert.ok(player.z > 2.9)
  movePlayer(world,player,-1000,-1000,() => false)
  assert.deepEqual(player,{x:world.bounds[0]+.5,z:world.bounds[1]+.5})
})

test('real tile produces deterministic meshes and a smaller distant LOD', () => {
  const key = tileAt(world,...world.starts[0].point).join('-')
  const data = tile(key)
  const near = generateTile(data,true), far = generateTile(data,false), repeated = generateTile(data,true)
  const counts = group => group.children.map(mesh => mesh.geometry.attributes.position.count * (mesh.count ?? 1))
  assert.ok(counts(near).reduce((a,b) => a+b,0) > counts(far).reduce((a,b) => a+b,0))
  assert.deepEqual(counts(near),counts(repeated))
  assert.deepEqual(near.children[0].geometry.attributes.position.array,repeated.children[0].geometry.attributes.position.array)
  for (const group of [near,far,repeated]) disposeTile(group)
})

test('roof triangulation preserves a mapped interior courtyard', () => {
  const group = generateTile({b:[testBuilding],r:[],t:[]},false)
  const p = group.children[0].geometry.attributes.position.array
  let area = 0
  for (let i = 0; i < p.length; i += 9) {
    if (p[i+1] !== 9 || p[i+4] !== 9 || p[i+7] !== 9) continue
    area += Math.abs((p[i+3]-p[i])*(p[i+8]-p[i+2])-(p[i+6]-p[i])*(p[i+5]-p[i+2])) / 2
  }
  assert.equal(area, 108)
  disposeTile(group)
})
