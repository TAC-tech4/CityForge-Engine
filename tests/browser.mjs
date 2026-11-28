import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { chromium, devices } from 'playwright'

const port = 4187
const base = process.env.DEMO_URL || `http://127.0.0.1:${port}/`
const preview = process.env.DEMO_URL ? null : spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'inherit'})
let browser
const errors = []
const badResponses = []
const evidence = 'test-results'
await mkdir(evidence,{recursive:true})
const url = new URL('?diagnostics',base).href
const start = async page => {
  page.on('pageerror',error => errors.push(error.message))
  page.on('response',response => {
    if (response.status() >= 400 && response.url().startsWith(base)) badResponses.push(response.url())
  })
  await page.goto(url,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(() => document.querySelector('#scene').dataset.state === 'ready',undefined,{timeout:45000})
}
const player = page => page.locator('#scene').evaluate(el => JSON.parse(el.dataset.player))

try {
  if (preview) {
    for (let i = 0; i < 100; i++) {
      if (await fetch(base).then(r=>r.ok).catch(()=>false)) break
      await new Promise(resolve=>setTimeout(resolve,75))
    }
  }
  browser = await chromium.launch({
    executablePath: process.env.BROWSER_PATH,
    args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']
  })
  const desktop = await browser.newPage({ viewport: { width: 1100,height: 730 } })
  await start(desktop)
  await desktop.screenshot({ path: evidence + '/overview.png' })
  await desktop.locator('#enter').click()
  await desktop.waitForFunction(() => Number(document.querySelector('#scene').dataset.triangles) > 1000)
  const before = await player(desktop)
  const startingTile = await desktop.locator('#scene').getAttribute('data-tile')
  await desktop.keyboard.down('Shift')
  await desktop.keyboard.down('w')
  await desktop.waitForFunction(([x,z]) => {
    const [a,b] = JSON.parse(document.querySelector('#scene').dataset.player)
    return Math.hypot(x-a,z-b) > 1
  },before,{timeout:15000})
  await desktop.waitForFunction(key => document.querySelector('#scene').dataset.tile !== key,startingTile,{timeout:30000})
  await desktop.keyboard.up('w')
  await desktop.keyboard.up('Shift')
  await desktop.screenshot({ path: evidence + '/desktop.png' })
  console.log('PASS desktop: loaded real tiles, rendered city and crossed a tile on foot')
  await desktop.close()

  const mobile = await browser.newPage(devices['iPhone 13'])
  const session = await mobile.context().newCDPSession(mobile)
  const requests = new Set()
  mobile.on('request',req => {
    const match = req.url().match(/tile-(\d+-\d+)\.json$/)
    if (match) requests.add(match[1])
  })
  await start(mobile)
  assert.equal(await mobile.locator('#scene').getAttribute('data-profile'),'0')
  await mobile.locator('#enter').tap()
  assert.ok(await mobile.locator('#joystick').isVisible())
  await mobile.screenshot({ path: evidence + '/mobile.png' })
  const original = await player(mobile)
  const box = await mobile.locator('#joystick').boundingBox()
  const cx = Math.round(box.x+box.width/2), cy = Math.round(box.y+box.height/2)
  const left = {id:1,x:cx,y:cy-35}, right = {id:2,x:280,y:365}
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[left,right]})
  await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[left,{...right,x:334}]})
  await mobile.waitForFunction(([x,z,yaw]) => {
    const [a,b,c] = JSON.parse(document.querySelector('#scene').dataset.player)
    return Math.hypot(a-x,b-z) > .4 && Math.abs(c-yaw) > .08
  },original,{timeout:15000})
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  await mobile.locator('#run').tap()
  assert.equal(await mobile.locator('#run').getAttribute('aria-pressed'),'true')
  console.log('PASS phone viewport: simultaneous touch movement and look, quick-walk toggle')

  await mobile.waitForFunction(() => Number(document.querySelector('#scene').dataset.loadedTiles) === 25)
  assert.ok(requests.size < 64)
  const old = await player(mobile)
  const requestCount = requests.size
  await mobile.locator('#menu').tap()
  await mobile.locator('#start').selectOption('2')
  await mobile.locator('#enter').tap()
  await mobile.waitForFunction(([x,z]) => {
    const [a,b] = JSON.parse(document.querySelector('#scene').dataset.player)
    return Math.hypot(a-x,b-z) > 200 && Number(document.querySelector('#scene').dataset.loadedTiles) < 25
  },old)
  assert.ok(requests.size > requestCount)
  console.log('PASS movement between distant starts: requested new tiles and removed previous neighborhood')

  await mobile.locator('#menu').tap()
  await mobile.locator('#quality').selectOption('high')
  await mobile.waitForFunction(() => document.querySelector('#scene').dataset.profile === '2')
  await mobile.locator('#quality').selectOption('auto')
  await mobile.waitForFunction(() => document.querySelector('#scene').dataset.profile === '0')
  const attribution = await mobile.locator('footer a').first().getAttribute('href')
  assert.equal(attribution,'https://www.openstreetmap.org/copyright')
  assert.deepEqual(errors,[])
  assert.deepEqual(badResponses,[])
  console.log('PASS quality controls, attribution, no page or asset errors')
} finally {
  await browser?.close()
  preview?.kill()
}
