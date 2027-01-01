import { useLayoutEffect, useRef, useState } from 'react'
import { createWorld, rain, step, stir, toss } from '../utils/toss.js'
import Emblem from './Emblem.jsx'
import Medal from './Medal.jsx'

const STEP_S = 1 / 120
const TAP_PX = 8
const FLY_MS = 480
const GULP_MS = 520 // le temps de voir la boussole avaler
const HOP_MS = 2600 // tant que personne n'a joué, un plat saute pour se faire remarquer
const HOPS = 5
const SWAY = 0.3 // un médaillon qui roule se balance, sans jamais montrer son plat à l'envers

const calm = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches

// Où se place la boussole, et la taille des plats, selon l'écran
function layout(width, height) {
  if (width >= 700 && width > height) {
    const r = Math.min(height * 0.305, width * 0.19)
    return { hole: { x: width / 2, y: height - r * 1.3, r }, size: Math.min(width * 0.055, height * 0.105) }
  }
  const phone = width < 700 // sinon, une tablette debout
  // un médaillon passe toujours entre la boussole et le bord
  const r = Math.min(width * 0.285, height * (phone ? 0.21 : 0.25))
  return { hole: { x: width / 2, y: height * 0.175 + r, r }, size: Math.min(width * 0.088, height * 0.068) }
}

/**
 * Des plats tombent et s'empilent ; on en lance un dans la boussole (ou on le touche), et elle l'avale.
 * `dishes` : [clé, nom]. `onPick(clé)` dès qu'un plat est saisi, `onEat(clé, { x, y })` une fois avalé.
 */
export default function FeedCompass({ dishes, onPick, onEat, children }) {
  const stage = useRef(null)
  const pieces = useRef([])
  const game = useRef(null)
  const [gulp, setGulp] = useState(false)
  const [label, setLabel] = useState(null)
  const say = useRef({})
  say.current = { onPick, onEat }

  // avant l'affichage : une scène remplacée s'arrête en même temps que ses plats disparaissent
  useLayoutEffect(() => {
    const el = stage.current
    const still = calm()
    const box = () => [el.clientWidth, el.clientHeight]
    let [width, height] = box()
    let { hole, size } = layout(width, height)
    const sizeOf = (i) => size * (1 + ((i * 7) % 5) * 0.03)
    const world = createWorld({ width, height, hole, bodies: rain({ width, sizes: dishes.map((_, i) => sizeOf(i)) }) })
    let frame = 0
    let last = 0
    let played = false
    let over = false

    const needle = (x, y, quick) => {
      const c3d = el.querySelector('.c3d')
      const aim = (Math.atan2(x - world.hole.x, world.hole.y - y) * 180) / Math.PI
      const now = Number.parseFloat(c3d.style.getPropertyValue('--needle')) || 0
      c3d.style.setProperty('--needle', `${now + ((((aim - now) % 360) + 540) % 360) - 180}deg`)
      c3d.classList.toggle('is-quick', quick)
    }
    const draw = () => {
      el.style.setProperty('--hole-x', `${world.hole.x}px`)
      el.style.setProperty('--hole-y', `${world.hole.y}px`)
      el.style.setProperty('--hole-r', `${world.hole.r}px`)
      world.bodies.forEach((b, i) => {
        const piece = pieces.current[i]
        piece.style.width = `${b.r * 2}px`
        piece.style.transform = `translate(${b.x - b.r}px, ${b.y - b.r}px) rotate(${Math.sin(b.a) * SWAY}rad) scale(${b.shrink ?? 1})`
      })
    }

    const eat = (i) => {
      if (over) return
      over = true
      const body = world.bodies[i]
      Object.assign(body, { held: true, x: world.hole.x, y: world.hole.y, shrink: 0 })
      draw()
      const c3d = el.querySelector('.c3d')
      c3d.classList.remove('is-quick')
      c3d.style.setProperty('--needle', `${(Number.parseFloat(c3d.style.getPropertyValue('--needle')) || 0) + 1080}deg`)
      setGulp(true)
      setLabel(dishes[i][1])
      game.current.done = setTimeout(() => say.current.onEat(dishes[i][0], { x: world.hole.x, y: world.hole.y }), still ? 0 : GULP_MS)
    }

    const loop = (now) => {
      frame = 0
      const dt = Math.min(0.033, (now - (last || now)) / 1000)
      last = now
      let eaten = null
      if (!over) for (let t = 0; t < dt && !eaten; t += STEP_S) eaten = step(world, STEP_S)
      draw()
      if (eaten) eat(world.bodies.indexOf(eaten))
      if (!over && world.calm < 0.5) wake()
      else last = 0
    }
    const wake = () => {
      if (!frame && !still) frame = requestAnimationFrame(loop)
    }
    // sans animation : les plats sont déjà posés
    const settle = () => {
      for (let i = 0; i < 1400 && world.calm < 0.5; i += 1) step(world, STEP_S)
      draw()
    }

    const fly = (i) => {
      if (over) return
      played = true
      say.current.onPick(dishes[i][0])
      const body = world.bodies[i]
      if (still) return eat(i)
      const from = { x: body.x, y: body.y }
      const start = performance.now()
      body.held = true
      const move = () => {
        const t = Math.min(1, (performance.now() - start) / FLY_MS)
        const ease = t * t * (3 - 2 * t)
        body.x = from.x + (world.hole.x - from.x) * ease
        body.y = from.y + (world.hole.y - from.y) * ease - Math.sin(Math.PI * t) * 120
        body.a += 0.16
        body.shrink = 1 - 0.55 * ease
        stir(world)
        wake()
        if (t < 1) game.current.fly = requestAnimationFrame(move)
        else eat(i)
      }
      move()
    }

    // attraper, traîner, lancer
    let drag = null
    const at = (e) => {
      const r = el.getBoundingClientRect()
      return [e.clientX - r.left, e.clientY - r.top]
    }
    const onDown = (e) => {
      const i = pieces.current.indexOf(e.target.closest('.dish'))
      if (i < 0 || over || e.button) return
      const [x, y] = at(e)
      const body = world.bodies[i]
      played = true
      drag = { i, body, x, y, dx: body.x - x, dy: body.y - y, trace: [[performance.now(), x, y]], moved: false }
      pieces.current[i].setPointerCapture(e.pointerId)
      pieces.current[i].classList.add('is-held')
      say.current.onPick(dishes[i][0])
    }
    const onMove = (e) => {
      const [x, y] = at(e)
      if (!drag) return e.pointerType === 'mouse' && !over && needle(x, y, true)
      if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < TAP_PX) return undefined
      drag.moved = true
      Object.assign(drag.body, { held: true, x: x + drag.dx, y: y + drag.dy, vx: 0, vy: 0 })
      drag.trace = [...drag.trace.slice(-5), [performance.now(), x, y]]
      needle(x, y, true)
      stir(world)
      return wake()
    }
    const onUp = () => {
      if (!drag) return
      const { i, body, moved, trace } = drag
      drag = null
      pieces.current[i].classList.remove('is-held')
      if (!moved) return // un simple toucher : le clic s'en occupe
      pieces.current[i].dataset.thrown = '1' // ce geste n'est pas un clic
      setTimeout(() => delete pieces.current[i]?.dataset.thrown, 60)
      if (Math.hypot(body.x - world.hole.x, body.y - world.hole.y) < world.hole.r) return fly(i)
      const [first, end] = [trace[0], trace.at(-1)]
      const time = Math.max(0.016, (end[0] - first[0]) / 1000)
      const fresh = performance.now() - end[0] < 90
      toss(body, fresh ? (end[1] - first[1]) / time : 0, fresh ? (end[2] - first[2]) / time : 0)
      stir(world)
      if (still) settle()
      return wake()
    }

    const resize = () => {
      const [w, h] = box()
      if (w === width && Math.abs(h - height) < 2) return
      const next = layout(w, h)
      world.bodies.forEach((b, i) => {
        b.x *= w / width
        b.y += h - height
        b.r = next.size * (1 + ((i * 7) % 5) * 0.03)
      })
      ;[width, height, hole, size] = [w, h, next.hole, next.size]
      Object.assign(stir(world), { width, height, hole })
      draw()
      if (still) settle()
      wake()
    }
    const sizes = new ResizeObserver(resize)
    sizes.observe(el)

    let hops = 0
    const hop = setInterval(() => {
      if (played || still || over || document.visibilityState === 'hidden') return
      if ((hops += 1) > HOPS) return clearInterval(hop)
      const top = world.bodies.reduce((best, b) => (b.y < best.y ? b : best))
      Object.assign(top, { vy: -900, vx: (world.hole.x - top.x) * 0.15, w: 7 })
      needle(top.x, top.y, false)
      stir(world)
      wake()
    }, HOP_MS)

    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)
    game.current = { fly }
    draw()
    if (still) settle()
    wake()
    return () => {
      cancelAnimationFrame(frame)
      cancelAnimationFrame(game.current.fly)
      clearTimeout(game.current.done)
      clearInterval(hop)
      sizes.disconnect()
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- une partie dure autant que la scène

  return (
    <div ref={stage} className={gulp ? 'stage is-gulping' : 'stage'}>
      {children}
      <div className="stage__compass"><Emblem label={label || 'Lance un plat'} /></div>
      {dishes.map(([key, name], i) => (
        <button
          key={key}
          ref={(node) => { pieces.current[i] = node }}
          type="button"
          className="dish"
          aria-label={name}
          onPointerEnter={() => setLabel(name)}
          onPointerLeave={() => setLabel(null)}
          onFocus={() => setLabel(name)}
          onBlur={() => setLabel(null)}
          onClick={(e) => !e.currentTarget.dataset.thrown && game.current.fly(i)}
        >
          <Medal dish={key} />
        </button>
      ))}
    </div>
  )
}
