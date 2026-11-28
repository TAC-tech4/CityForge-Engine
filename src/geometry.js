import * as T from 'three'

const PALETTE = [0x948e7b, 0x9b9b91, 0x7f9293, 0xa49c8a, 0x8b8174, 0xaba293,
  0x867b6e, 0x949d9d, 0x9e8779, 0x7e8582, 0x9b9380, 0x9c969a]
const glass = new T.Color(0x43585c)
const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
const box = new T.BoxGeometry(1, 1, 1)
const crown = new T.IcosahedronGeometry(1, 0)
const foliage = new T.MeshLambertMaterial({ color: 0x57805a })
const metal = new T.MeshLambertMaterial({ color: 0x3b5050 })
const temp = new T.Object3D()

class Batch {
  positions = []
  colors = []

  triangle(a, b, c, color) {
    this.positions.push(...a, ...b, ...c)
    for (let i = 0; i < 3; i++) this.colors.push(color.r, color.g, color.b)
  }

  quad(a, b, c, d, color) {
    this.triangle(a, b, c, color)
    this.triangle(a, c, d, color)
  }

  mesh() {
    if (!this.positions.length) return null
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    geometry.computeVertexNormals()
    return new T.Mesh(geometry, material)
  }
}

const v = ([x, z], y) => [x, y, z]
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]

function simplified(ring, holes) {
  if (holes.length || ring.length < 5) return ring
  const x = ring.map(p => p[0]), z = ring.map(p => p[1])
  const a = Math.min(...x), b = Math.min(...z), c = Math.max(...x), d = Math.max(...z)
  const area = Math.abs(ring.reduce((sum, p, i) => {
    const q = ring[(i + 1) % ring.length]
    return sum + p[0] * q[1] - q[0] * p[1]
  }, 0)) / 2
  return area > (c - a) * (d - b) * .81 ? [[a,b], [c,b], [c,d], [a,d]] : ring
}

function addBuilding(solid, details, building, near) {
  let [, ring, holes, height, tone, base] = building
  if (!near) ring = simplified(ring, holes)
  const color = new T.Color(PALETTE[tone])
  const roofColor = color.clone().lerp(new T.Color(0xd2c5ac), .28)
  const shape = ring.map(([x,z]) => new T.Vector2(x,z))
  const cutouts = holes.map(h => h.map(([x,z]) => new T.Vector2(x,z)))
  const triangles = T.ShapeUtils.triangulateShape(shape, cutouts)
  const vertices = [...ring, ...holes.flat()]
  for (const [a,b,c] of triangles) solid.triangle(v(vertices[c],height), v(vertices[b],height), v(vertices[a],height), roofColor)
  for (const outline of [ring, ...holes]) {
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i], b = outline[(i + 1) % outline.length]
      solid.quad(v(a,base), v(b,base), v(b,height), v(a,height), color)
      const length = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (!near || length < 2.6 || height - base < 4.5) continue
      const count = Math.min(22, Math.floor(length / 2.9))
      const nx = (a[1] - b[1]) / length * .037, nz = (b[0] - a[0]) / length * .037
      for (let y = base + 2.4; y + 1 < height && y < base + 42; y += 3.15) {
        for (let slot = 0; slot < count; slot++) {
          const p = mix(a,b,(slot + .25) / count), q = mix(a,b,(slot + .73) / count)
          for (const side of [-1,1]) {
            const l = [p[0] + nx * side, p[1] + nz * side]
            const r = [q[0] + nx * side, q[1] + nz * side]
            details.quad(v(l,y),v(r,y),v(r,y+1.03),v(l,y+1.03),glass)
          }
        }
      }
    }
  }
}

function strip(batch, a, b, w, y, color) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  if (!length) return
  const x = -(b[1] - a[1]) * w / length / 2
  const z = (b[0] - a[0]) * w / length / 2
  batch.quad([a[0]+x,y,a[1]+z],[b[0]+x,y,b[1]+z],[b[0]-x,y,b[1]-z],[a[0]-x,y,a[1]-z],color)
}

const street = [0x7b7972, 0x565c5e, 0x4e5659].map(c => new T.Color(c))
const pavement = new T.Color(0x9f998c), line = new T.Color(0xe4c77a)

function addRoad(solid, details, lamps, [a,b,width,tier,offset,seed], near) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  const y = .025 + tier * .022
  if (tier) strip(solid, a, b, width + 2.2, y - .015, pavement)
  strip(solid, a, b, width, y, street[tier])
  if (!near || tier < 2 || width < 7 || !length) return
  for (let d = Math.floor(offset / 8) * 8 - offset; d < length; d += 8) {
    if (d + 2.8 <= 0) continue
    strip(details, mix(a,b,Math.max(0,d)/length), mix(a,b,Math.min(length,d+2.8)/length), .15, y+.008, line)
  }
  const firstLamp = Math.ceil((offset + seed) / 34) * 34 - offset - seed
  for (let d = firstLamp; d < length; d += 34) {
    const [x,z] = mix(a,b,d/length)
    lamps.push([x - (b[1] - a[1]) * (width/2+.8)/length, z + (b[0] - a[0]) * (width/2+.8)/length])
  }
}

function instances(group, points, geometry, mat, y, scale) {
  if (!points.length) return
  const mesh = new T.InstancedMesh(geometry, mat, points.length)
  points.forEach(([x,z], i) => {
    temp.position.set(x,y,z)
    temp.scale.set(...scale)
    temp.updateMatrix()
    mesh.setMatrixAt(i,temp.matrix)
  })
  group.add(mesh)
}

export function generateTile(data, near) {
  const group = new T.Group()
  const solid = new Batch(), details = new Batch(), lamps = []
  for (const building of data.b) addBuilding(solid, details, building, near)
  for (const road of data.r) addRoad(solid, details, lamps, road, near)
  for (const batch of [solid,details]) {
    const mesh = batch.mesh()
    if (mesh) group.add(mesh)
  }
  if (near) {
    instances(group, data.t, box, metal, 1.5, [.27,3,.27])
    instances(group, lamps, box, metal, 2.5, [.14,5,.14])
    instances(group, lamps, box, metal, 5, [.65,.16,.3])
  }
  instances(group, data.t, crown, foliage, 4.1, [2.2,2.6,2.2])
  return group
}

export function disposeTile(group) {
  group.removeFromParent()
  for (const mesh of group.children) {
    if (mesh.isInstancedMesh) mesh.dispose()
    else mesh.geometry.dispose()
  }
}
