const START_PX = 7 // en dessous, c'est un toucher, pas un geste
const HELD_MS = 80 // doigt arrêté avant de lâcher : le geste n'est plus vif

/**
 * Un même geste au doigt ou à la souris.
 * `take(dx, dy, drag)` : dit si ce geste nous concerne (sinon la page défile normalement). `skip(cible, souris)` : à ignorer.
 * `move(dx, dy, drag)` pendant le geste ; `end(vitesseX, vitesseY, drag)` au lâcher, en px par ms.
 * Rend de quoi tout retirer.
 */
export function onDrag(el, { skip, take, move, end }) {
  let drag = null
  const begin = (x, y, target, mouse) => {
    if (!skip?.(target, mouse)) drag = { x, y, target, mouse, on: false, trace: [] }
  }
  const follow = (x, y, e) => {
    if (!drag) return
    if (!drag.on) {
      const [dx, dy] = [x - drag.x, y - drag.y]
      if (Math.hypot(dx, dy) < START_PX) return
      if (!take(dx, dy, drag)) return void (drag = null)
      Object.assign(drag, { on: true, x, y })
    }
    if (e.cancelable) e.preventDefault()
    drag.trace = [...drag.trace.slice(-5), [performance.now(), x, y]]
    move(x - drag.x, y - drag.y, drag)
  }
  const stop = () => {
    const done = drag
    drag = null
    if (!done?.on) return
    const [first, last] = [done.trace[0], done.trace.at(-1)]
    const time = last[0] - first[0]
    const held = performance.now() - last[0] > HELD_MS
    const speed = (i) => (held || !time ? 0 : (last[i] - first[i]) / time)
    end(speed(1), speed(2), done)
    if (done.mouse) {
      // la souris enverrait un clic en fin de geste
      const mute = (e) => {
        e.stopPropagation()
        e.preventDefault()
      }
      window.addEventListener('click', mute, true)
      setTimeout(() => window.removeEventListener('click', mute, true), 40)
    }
  }
  const events = [
    [el, 'touchstart', (e) => (e.touches.length === 1 ? begin(e.touches[0].clientX, e.touches[0].clientY, e.target, false) : stop()), { passive: true }],
    [el, 'touchmove', (e) => follow(e.touches[0].clientX, e.touches[0].clientY, e), { passive: false }],
    [el, 'touchend', stop],
    [el, 'touchcancel', stop],
    [el, 'pointerdown', (e) => e.pointerType === 'mouse' && e.button === 0 && begin(e.clientX, e.clientY, e.target, true)],
    [window, 'pointermove', (e) => drag?.mouse && follow(e.clientX, e.clientY, e)],
    [window, 'pointerup', () => drag?.mouse && stop()],
  ]
  for (const [on, type, handler, options] of events) on.addEventListener(type, handler, options)
  return () => {
    for (const [on, type, handler, options] of events) on.removeEventListener(type, handler, options)
  }
}

/** Une zone peut-elle encore remonter sous le doigt, entre la cible et `root` ? */
export function scrolledIn(target, root) {
  for (let el = target; el && el !== root.parentElement; el = el.parentElement) if (el.scrollTop > 0) return true
  return false
}
