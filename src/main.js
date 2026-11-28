import * as T from 'three'
import './style.css'
import { CityStream, json } from './stream.js'
import { movePlayer, tileAt } from './spatial.js'
import { bindInput } from './input.js'

const el = id => document.getElementById(id)
const canvas = el('scene'), map = el('map')
const menu = el('menu'), enter = el('enter'), picker = el('start'), quality = el('quality')
const panel = el('panel'), status = el('status'), pad = el('joystick'), run = el('run')
const dev = new URLSearchParams(location.search).has('diagnostics')
const touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0
const asset = file => new URL(`city/${file}`, document.baseURI).href
const levels = [
  { name: '流暢', pixel: 1, radius: 2, far: 275 },
  { name: '均衡', pixel: 1.3, radius: 2, far: 315 },
  { name: '細節', pixel: 1.65, radius: 3, far: 415 }
]

let renderer
let world, stream, overview, mapBase
let playing = false, hasPlayed = false, running = false, travel = null
let level = touch ? 0 : 1
let slow = 0, quick = 0, nowStatus = '', errorUntil = 0
let fps = 0
const player = { x: 0, z: 0, yaw: .73, pitch: 0 }
const scene = new T.Scene()
const sky = new T.Color(0xb6c9bb)
scene.background = sky
const camera = new T.PerspectiveCamera(64, 1, .12, 450)
camera.rotation.order = 'YXZ'
scene.add(new T.HemisphereLight(0xf1f6ef, 0x766b54, 2.0))
const sunlight = new T.DirectionalLight(0xffefca, 2.1)
sunlight.position.set(-120, 240, -160)
scene.add(sunlight)

function resize() {
  if (!renderer) return
  const profile = levels[level]
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, profile.pixel))
  renderer.setSize(innerWidth,innerHeight,false)
  camera.aspect = innerWidth / innerHeight
  camera.far = profile.far + 60
  camera.updateProjectionMatrix()
  scene.fog = new T.Fog(sky,profile.far * .38,profile.far)
}

function choose(levelIndex) {
  if (level === levelIndex) return
  level = levelIndex
  resize()
  schedule()
}

function tell(message) {
  if (nowStatus === message) return
  nowStatus = message
  status.textContent = message
  status.hidden = !message
}

function schedule() {
  if (stream) stream.schedule(player.x, player.z, levels[level].radius)
}

function showPlay(value) {
  playing = value
  input.reset()
  panel.hidden = value
  menu.hidden = !value
  pad.hidden = !value || !touch
  run.hidden = !value || !touch
  if (!value) enter.textContent = '繼續探索'
  const focusTarget = value ? canvas : enter
  focusTarget.focus({ preventScroll: true })
}

const input = bindInput(canvas, pad, el('stick'), (dx,dy) => {
  player.yaw -= dx * .004
  player.pitch = T.MathUtils.clamp(player.pitch - dy * .004, -1.3, 1.3)
}, () => playing && !travel)

function setStart(index) {
  const [x,z] = world.starts[index].point
  player.x = x
  player.z = z
  player.yaw = .73
  player.pitch = 0
  travel = { x, z }
  errorUntil = 0
  schedule()
}

function spawnIfReady() {
  if (!travel || !stream.ready(travel.x, travel.z)) return
  const { x,z } = travel
  if (stream.collision.blocks(x,z)) {
    outer: for (let radius = 1; radius <= 24; radius++) {
      for (let i = 0; i < 24; i++) {
        const px = x + radius * Math.cos(i*Math.PI/12), pz = z + radius * Math.sin(i*Math.PI/12)
        const [a,b,c,d] = world.bounds
        if (px < a+1 || pz < b+1 || px > c-1 || pz > d-1 || stream.blocks(px,pz)) continue
        player.x = px
        player.z = pz
        break outer
      }
    }
  }
  if (stream.blocks(player.x,player.z)) {
    errorUntil = Infinity
    tell('起點被建物阻擋。請選擇另一個起點。')
    travel = null
    return
  }
  player.yaw = openHeading()
  travel = null
  enter.disabled = false
  enter.textContent = hasPlayed ? '繼續探索' : '進入街區'
  canvas.dataset.state = 'ready'
}

function openHeading() {
  let heading = player.yaw, longest = 0
  for (let i = 0; i < 48; i++) {
    const yaw = i * Math.PI / 24
    const dx = -Math.sin(yaw), dz = -Math.cos(yaw)
    let distance = .75
    while (distance < 63 && !stream.blocks(player.x + dx * distance, player.z + dz * distance)) distance += .75
    if (distance > longest) {
      heading = yaw
      longest = distance
    }
  }
  return heading
}

function mapPoint(x,z,w) {
  const [xmin,zmin,xmax,zmax] = world.bounds
  const scale = (w - 16) / Math.max(xmax-xmin,zmax-zmin)
  return [(x-(xmax+xmin)/2)*scale+w/2,(z-(zmax+zmin)/2)*scale+w/2]
}

function drawMap() {
  const ctx = map.getContext('2d'), w = map.width
  if (!ctx) return
  if (!mapBase) {
    mapBase = document.createElement('canvas')
    mapBase.width = mapBase.height = w
    const bg = mapBase.getContext('2d')
    bg.fillStyle = '#182925'
    bg.fillRect(0,0,w,w)
    for (const tier of [1,2]) {
      bg.beginPath()
      bg.lineWidth = tier === 2 ? 1.75 : .8
      bg.strokeStyle = tier === 2 ? '#91a390' : '#526957'
      for (const [x,z,a,b,kind] of overview) {
        if (kind !== tier) continue
        bg.moveTo(...mapPoint(x,z,w))
        bg.lineTo(...mapPoint(a,b,w))
      }
      bg.stroke()
    }
  }
  ctx.drawImage(mapBase,0,0)
  ctx.save()
  ctx.translate(...mapPoint(player.x,player.z,w))
  ctx.rotate(-player.yaw)
  ctx.fillStyle = '#d5f191'
  ctx.beginPath()
  ctx.moveTo(0,-8)
  ctx.lineTo(-5,5)
  ctx.lineTo(5,5)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
  const direction = Math.round(-player.yaw * 4 / Math.PI)
  el('heading').textContent = ['N','NE','E','SE','S','SW','W','NW'][((direction % 8) + 8) % 8]
}

function updateCamera() {
  if (hasPlayed) {
    camera.position.set(player.x,1.72,player.z)
    camera.rotation.set(player.pitch,player.yaw,0)
  } else {
    camera.position.set(player.x+101,105,player.z+126)
    camera.lookAt(player.x-10,0,player.z-20)
  }
}

let frame = 0, elapsed = 0, frames = 0, last = 0, interval = 0
function tick(time) {
  const delta = last ? (time-last)/1000 : 1/60
  const dt = Math.min(.06,delta)
  last = time
  interval += dt
  if (interval > .25) {
    stream.pump()
    drawMap()
    if (performance.now() > errorUntil) tell(travel && hasPlayed ? '載入附近街區…' : '')
    interval = 0
  }
  stream.updateMeshes()
  spawnIfReady()
  if (playing && !travel) {
    const { right,forward,fast } = input.read()
    const length = Math.max(1,Math.hypot(right,forward))
    const velocity = (fast || running ? 11 : 4.6) * dt / length
    const yaw = player.yaw
    const before = tileAt(world,player.x,player.z).join('-')
    movePlayer(world,player,(Math.cos(yaw)*right-Math.sin(yaw)*forward)*velocity,
      (-Math.sin(yaw)*right-Math.cos(yaw)*forward)*velocity,(x,z) => stream.blocks(x,z))
    if (before !== tileAt(world,player.x,player.z).join('-')) schedule()
  }
  updateCamera()
  renderer.render(scene,camera)
  if (dev) {
    canvas.dataset.player = JSON.stringify([player.x,player.z,player.yaw])
    canvas.dataset.loadedTiles = String([...stream.active.values()].filter(entry => entry.group).length)
    canvas.dataset.triangles = String(renderer.info.render.triangles)
    canvas.dataset.fps = String(fps)
    canvas.dataset.profile = String(level)
    canvas.dataset.tile = tileAt(world,player.x,player.z).join('-')
  }
  if (playing && !travel && !document.hidden && delta < .35) {
    elapsed += delta
    frames++
  }
  if (elapsed >= 1.5) {
    fps = Math.round(frames / elapsed)
    elapsed = frames = 0
    if (quality.value === 'auto') {
      slow = fps < 29 ? slow + 1 : 0
      quick = fps > 52 ? quick + 1 : 0
      if (slow >= 2 && level > 0) { choose(level-1); slow = quick = 0 }
      if (quick >= 5 && level < (touch ? 1 : 2)) { choose(level+1); slow = quick = 0 }
    }
    el('perf').textContent = `${fps} FPS · ${levels[level].name}`
  }
  frame = requestAnimationFrame(tick)
}

async function boot() {
  canvas.tabIndex = -1
  renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
  renderer.setClearColor(sky)
  renderer.outputColorSpace = T.SRGBColorSpace
  resize()
  window.addEventListener('resize',resize)
  const [manifest, roads] = await Promise.all([json(asset('manifest.json')),json(asset('overview.json'))])
  world = manifest
  overview = roads
  if (world.version !== 1) throw new Error('Unsupported dataset')
  const ground = new T.Mesh(new T.PlaneGeometry(2500,2500),new T.MeshLambertMaterial({ color: 0x77806b }))
  ground.rotation.x = -Math.PI/2
  scene.add(ground)
  stream = new CityStream(world,scene,asset,() => {
    errorUntil = performance.now() + 3500
    tell('部分街區載入失敗，正在重試。')
  })
  for (const [i,start] of world.starts.entries()) picker.add(new Option(start.name,String(i)))
  picker.disabled = false
  el('area').textContent = world.areaKm2.toFixed(2)
  el('buildings').textContent = world.counts.buildings.toLocaleString('zh-TW')
  el('tiles').textContent = world.cols*world.rows
  el('facts').hidden = false
  setStart(0)
  frame = requestAnimationFrame(tick)
}

enter.addEventListener('click', () => {
  hasPlayed = true
  el('perf').hidden = false
  showPlay(true)
})
menu.addEventListener('click', () => showPlay(false))
picker.addEventListener('change', () => {
  enter.disabled = true
  enter.textContent = '載入街區中…'
  setStart(Number(picker.value))
})
quality.addEventListener('change', () => {
  slow = quick = 0
  if (quality.value !== 'auto') choose(['low','balanced','high'].indexOf(quality.value))
  else choose(touch ? 0 : 1)
  el('perf').textContent = `${fps || '—'} FPS · ${levels[level].name}`
})
run.addEventListener('click', () => {
  running = !running
  run.setAttribute('aria-pressed',String(running))
})
window.addEventListener('keydown', event => {
  if (playing && event.code === 'Escape') showPlay(false)
})
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault()
  cancelAnimationFrame(frame)
  showPlay(false)
  enter.disabled = true
  tell('3D 繪圖暫停，請重新整理頁面。')
})
boot().catch(error => {
  console.error(error)
  canvas.dataset.state = 'error'
  el('summary').textContent = '無法啟動 3D 場景。請確認瀏覽器支援 WebGL 2，並重新整理頁面。'
  enter.textContent = '場景載入失敗'
})
