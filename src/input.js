export function bindInput(canvas, pad, stick, rotate, enabled) {
  const keys = new Set()
  let look = null, touch = null, x = 0, z = 0
  const movement = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight'])
  const reset = () => {
    keys.clear()
    x = z = 0
    touch = look = null
    stick.style.transform = ''
  }
  window.addEventListener('blur', reset)
  document.addEventListener('visibilitychange', reset)
  window.addEventListener('keydown', event => {
    if (!enabled() || !movement.has(event.code) || event.target.closest?.('button, select, input, a')) return
    event.preventDefault()
    keys.add(event.code)
  })
  window.addEventListener('keyup', event => keys.delete(event.code))
  const update = event => {
    const box = pad.getBoundingClientRect()
    const dx = event.clientX - box.left - box.width / 2
    const dz = event.clientY - box.top - box.height / 2
    const scale = Math.max(34, Math.hypot(dx, dz))
    x = dx / scale
    z = -dz / scale
    stick.style.transform = `translate(${x * 32}px,${-z * 32}px)`
  }
  pad.addEventListener('pointerdown', event => {
    if (!enabled() || touch !== null) return
    event.preventDefault()
    touch = event.pointerId
    pad.setPointerCapture(touch)
    update(event)
  })
  pad.addEventListener('pointermove', event => { if (event.pointerId === touch) update(event) })
  canvas.addEventListener('pointerdown', event => {
    if (!enabled() || look || event.button !== 0) return
    canvas.setPointerCapture(event.pointerId)
    look = { id: event.pointerId, x: event.clientX, y: event.clientY }
  })
  canvas.addEventListener('pointermove', event => {
    if (event.pointerId !== look?.id) return
    rotate(event.clientX - look.x, event.clientY - look.y)
    look.x = event.clientX
    look.y = event.clientY
  })
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    pad.addEventListener(name, event => {
      if (event.pointerId !== touch) return
      touch = null
      x = z = 0
      stick.style.transform = ''
    })
    canvas.addEventListener(name, event => { if (event.pointerId === look?.id) look = null })
  }
  return {
    reset,
    read() {
      const any = (...codes) => codes.some(code => keys.has(code))
      return {
        right: x + Number(any('KeyD','ArrowRight')) - Number(any('KeyA','ArrowLeft')),
        forward: z + Number(any('KeyW','ArrowUp')) - Number(any('KeyS','ArrowDown')),
        fast: any('ShiftLeft','ShiftRight')
      }
    }
  }
}
