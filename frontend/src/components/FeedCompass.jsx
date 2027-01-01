import { useLayoutEffect, useRef, useState } from 'react'
import { center, createWorld, place, rain, step, stir, toss } from '../utils/toss.js'

const STEP_S = 1 / 120
const TAP_PX = 8
const FLY_MS = 420
const GULP_MS = 420 // le temps de voir l'aiguille s'affoler
const HOP_MS = 2800 // tant que personne n'a joué, un mot saute pour se faire remarquer
const HOPS = 5
const CAP = 0.7 // hauteur des capitales de Rubik, en em
const AIRY = 1.16 // le jour entre deux mots empilés

const calm = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches

// Où se lève la boussole, et la taille des mots, selon l'écran
function layout(width, height) {
  const phone = width < 700
  if (!phone && height > width) return { hole: { x: width / 2, y: height - width * 0.09, r: width * 0.3 }, font: width * 0.058 } // tablette debout
  const r = phone ? Math.min(width * 0.36, height * 0.25) : Math.min(height * 0.4, width * 0.22)
  return { hole: { x: width / 2, y: height - r * 0.28, r }, font: phone ? Math.min(width * 0.096, height * 0.062) : Math.min(width * 0.046, height * 0.084) }
}

// Le cadran d'une vraie boussole : une graduation tous les 5°, une longue tous les 30°
const TICKS = Array.from({ length: 72 }, (_, i) => i * 5)
const Face = () => (
  <svg viewBox="-100 -100 200 200" aria-hidden="true">
    <circle r="100" fill="#432d25" />
    <g stroke="#fffcf3">
      {TICKS.map((deg) => <path key={deg} d={deg % 30 ? 'M0 -94V-89' : 'M0 -94V-83'} strokeWidth={deg % 30 ? 0.7 : 1.6} transform={`rotate(${deg})`} />)}
    </g>
    <g fill="#fffcf3" fontSize="15" fontWeight="700" textAnchor="middle">
      <text y="-64">N</text><text x="70" y="5.4">E</text><text x="-70" y="5.4">O</text><text y="75">S</text>
    </g>
    <g className="needle">
      <path d="M0 -56L9 0H-9Z" fill="#f4c94a" />
      <path d="M0 56L9 0H-9Z" fill="#8a6a5c" />
      <circle r="2.6" fill="#432d25" />
    </g>
  </svg>
)

/**
 * Des noms de plats tombent et s'empilent ; on en lance un dans la boussole (ou on le touche), et elle l'avale.
 * `dishes` : [clé, mot]. `onPick(clé)` dès qu'un mot est saisi, `onEat(clé, { x, y, r })` une fois avalé.
 */
export default function FeedCompass({ dishes, onPick, onEat, children }) {
  const stage = useRef(null)
  const pieces = useRef([])
  const game = useRef(null)
  const [gulp, setGulp] = useState(false)
  const say = useRef({})
  say.current = { onPick, onEat }

  // avant l'affichage : une scène remplacée s'arrête en même temps que ses mots disparaissent
  useLayoutEffect(() => {
    const el = stage.current
    const dial = el.querySelector('.stage__dial')
    const needle = el.querySelector('.needle')
    const still = calm()
    let [width, height] = [el.clientWidth, el.clientHeight]
    let { hole, font } = layout(width, height)
    // la taille d'un mot à l'écran donne la barre qui le porte
    const measure = (i) => {
      const size = font * (1 + ((i * 5) % 4) * 0.13)
      const piece = pieces.current[i]
      const r = (size * CAP * AIRY) / 2
      piece.style.fontSize = `${size}px`
      piece.style.height = piece.style.lineHeight = `${r * 2}px`
      piece.half = piece.offsetWidth / 2
      return { r, len: Math.max(1, piece.offsetWidth - r * 1.3) }
    }
    const world = createWorld({ width, height, hole, bodies: rain({ width, words: dishes.map((_, i) => measure(i)) }) })
    let frame = 0
    let last = 0
    let played = false
    let over = false
    let turn = 0

    const aim = (x, y, quick) => {
      const to = (Math.atan2(x - world.hole.x, world.hole.y - y) * 180) / Math.PI
      turn += ((((to - turn) % 360) + 540) % 360) - 180
      needle.style.transform = `rotate(${turn}deg)`
      needle.classList.toggle('is-quick', quick)
    }
    const draw = () => {
      const { x, y, r } = world.hole
      Object.assign(dial.style, { width: `${r * 2}px`, transform: `translate(${x - r}px, ${y - r}px)` })
      world.bodies.forEach((body, i) => {
        const c = center(body)
        pieces.current[i].style.transform = `translate(${c.x - pieces.current[i].half}px, ${c.y - body.r}px) rotate(${c.angle}rad) scale(${body.shrink ?? 1})`
      })
    }

    const eat = (i) => {
      if (over) return
      over = true
      Object.assign(place(world.bodies[i], world.hole.x, world.hole.y, 0), { held: true, shrink: 0 })
      draw()
      turn += 1080
      needle.classList.remove('is-quick')
      needle.style.transform = `rotate(${turn}deg)`
      setGulp(true)
      game.current.done = setTimeout(() => say.current.onEat(dishes[i][0], world.hole), still ? 0 : GULP_MS)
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
    // sans animation : les mots sont déjà posés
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
      const from = center(body)
      const start = performance.now()
      body.held = true
      const move = () => {
        const t = Math.min(1, (performance.now() - start) / FLY_MS)
        const ease = t * t * (3 - 2 * t)
        place(body, from.x + (world.hole.x - from.x) * ease, from.y + (world.hole.y - from.y) * ease - Math.sin(Math.PI * t) * 110, from.angle * (1 - ease))
        body.shrink = 1 - 0.6 * ease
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
      const c = center(body)
      played = true
      drag = { i, body, x, y, dx: c.x - x, dy: c.y - y, angle: c.angle, trace: [[performance.now(), x, y]], moved: false }
      pieces.current[i].setPointerCapture(e.pointerId)
      pieces.current[i].classList.add('is-held')
      say.current.onPick(dishes[i][0])
    }
    const onMove = (e) => {
      const [x, y] = at(e)
      if (!drag) return e.pointerType === 'mouse' && !over && aim(x, y, true)
      if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < TAP_PX) return undefined
      drag.moved = true
      drag.body.held = true
      place(drag.body, x + drag.dx, y + drag.dy, drag.angle)
      drag.trace = [...drag.trace.slice(-5), [performance.now(), x, y]]
      aim(x, y, true)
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
      const c = center(body)
      if (Math.hypot(c.x - world.hole.x, c.y - world.hole.y) < world.hole.r) return fly(i)
      const [first, end] = [trace[0], trace.at(-1)]
      const time = Math.max(0.016, (end[0] - first[0]) / 1000)
      const fresh = performance.now() - end[0] < 90
      toss(body, fresh ? (end[1] - first[1]) / time : 0, fresh ? (end[2] - first[2]) / time : 0, STEP_S)
      stir(world)
      if (still) settle()
      return wake()
    }

    const resize = (force) => {
      const [w, h] = [el.clientWidth, el.clientHeight]
      if (force !== true && w === width && Math.abs(h - height) < 2) return
      ;({ hole, font } = layout(w, h))
      world.bodies.forEach((body, i) => {
        const c = center(body)
        Object.assign(body, measure(i))
        place(body, (c.x * w) / width, c.y + h - height, c.angle)
      })
      ;[width, height] = [w, h]
      Object.assign(stir(world), { width, height, hole })
      draw()
      if (still) settle()
      wake()
    }
    const sizes = new ResizeObserver(resize)
    sizes.observe(el)
    let gone = false
    document.fonts?.ready.then(() => !gone && !over && resize(true)) // la police arrivée, les mots n'ont plus la même largeur

    let hops = 0
    const hop = setInterval(() => {
      if (played || still || over || document.visibilityState === 'hidden') return
      if ((hops += 1) > HOPS) return clearInterval(hop)
      const top = world.bodies.reduce((best, body) => (center(body).y < center(best).y ? body : best))
      for (const [p, up] of [[top.a, 7], [top.b, 4.5]]) Object.assign(p, { px: p.x, py: p.y + up })
      const c = center(top)
      aim(c.x, c.y, false)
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
      gone = true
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
      <div className="stage__dial"><Face /></div>
      {dishes.map(([key, word], i) => (
        <button
          key={key}
          ref={(node) => { pieces.current[i] = node }}
          type="button"
          className="dish"
          onClick={(e) => !e.currentTarget.dataset.thrown && game.current.fly(i)}
        >
          {word}
        </button>
      ))}
    </div>
  )
}
