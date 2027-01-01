// Une petite physique de mots : chaque mot est une barre lourde qui tombe, pivote, s'empile et se lance. Pur calcul, sans rien de la page.
const GRAVITY = 3000 // px/s²
const MAX_SPEED = 3400
const PASSES = 8
const AIR = 0.999
const RUB = 0.94 // freine un mot qui en touche un autre : du lourd, pas du rebond
const THUD = 0.22 // petit rebond contre le sol
const LEVEL = 1800 // les mots cherchent l'horizontale, pour rester lisibles
const PULL = 9000 // la boussole attire un mot lancé qui passe près d'elle
const HOT_S = 1.4 // après un lancer, le mot peut entrer dans la boussole pendant ce temps-là
const LAST_S = 9 // au-delà, ce qui glisse encore ne se voit plus : on arrête tout
const STILL_PX = 3 // un mot qui reste dans ce rayon est posé, même s'il frémit
const TIRE = 0.035 // la pile se fatigue : elle est de plus en plus freinée, jusqu'à se poser

/**
 * bodies : { r (demi-épaisseur), len (longueur entre les deux bouts), a: {x, y, px, py}, b: {…} }, `px, py` étant la position d'avant.
 * hole : { x, y, r }, la boussole.
 */
export const createWorld = ({ width, height, hole, bodies }) => ({ width, height, hole, bodies, calm: 0, age: 0 })

/** Quelque chose vient de bouger : la scène se réveille. */
export const stir = (world) => Object.assign(world, { calm: 0, age: 0 })

export const center = ({ a, b }) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, angle: Math.atan2(b.y - a.y, b.x - a.x) })

/** Pose un mot à un endroit, à l'arrêt. */
export function place(body, x, y, angle) {
  const [dx, dy] = [(Math.cos(angle) * body.len) / 2, (Math.sin(angle) * body.len) / 2]
  body.a = { x: x - dx, y: y - dy, px: x - dx, py: y - dy }
  body.b = { x: x + dx, y: y + dy, px: x + dx, py: y + dy }
  return body
}

// Pousse le mot au point `t` (0 = premier bout, 1 = second)
function push({ a, b }, t, dx, dy) {
  const k = 1 / ((1 - t) ** 2 + t ** 2)
  a.x += dx * (1 - t) * k
  a.y += dy * (1 - t) * k
  b.x += dx * t * k
  b.y += dy * t * k
}

const nearest = ({ a, b }, p) => {
  const [dx, dy] = [b.x - a.x, b.y - a.y]
  return Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
}
const at = ({ a, b }, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

const side = (p, q, o) => (q.x - p.x) * (o.y - p.y) - (q.y - p.y) * (o.x - p.x)
const cross = (m, n) => side(m.a, m.b, n.a) * side(m.a, m.b, n.b) < 0 && side(n.a, n.b, m.a) * side(n.a, n.b, m.b) < 0

function pair(m, n) {
  if (m.hot || n.hot) return // un mot lancé passe devant les autres
  const [c, d] = [center(m), center(n)]
  const room = m.r + n.r
  if (Math.hypot(c.x - d.x, c.y - d.y) > (m.len + n.len) / 2 + room) return
  const [mine, yours] = m.held ? [0, 1] : n.held ? [1, 0] : [0.5, 0.5] // un mot tenu pousse les autres sans reculer
  if (cross(m, n)) {
    const gap = Math.hypot(d.x - c.x, d.y - c.y) || 0.01
    const [nx, ny] = [(d.x - c.x) / gap || 0, (d.y - c.y) / gap || 1]
    push(m, 0.5, -nx * 3 * mine, -ny * 3 * mine)
    push(n, 0.5, nx * 3 * yours, ny * 3 * yours)
    m.rub = n.rub = true
    return
  }
  for (const [x, tx, y, ofX, ofY] of [[m, 0, n, mine, yours], [m, 1, n, mine, yours], [n, 0, m, yours, mine], [n, 1, m, yours, mine]]) {
    const p = tx ? x.b : x.a
    const ty = nearest(y, p)
    const q = at(y, ty)
    const gap = Math.hypot(p.x - q.x, p.y - q.y) || 0.01
    const depth = room - gap
    if (depth <= 0) continue
    const [nx, ny] = [(p.x - q.x) / gap, (p.y - q.y) / gap]
    push(x, tx, nx * depth * ofX, ny * depth * ofX)
    push(y, ty, -nx * depth * ofY, -ny * depth * ofY)
    m.rub = n.rub = true
  }
}

function walls(body, { width, height, hole }) {
  const { r } = body
  for (const p of [body.a, body.b]) {
    if (p.x < r) p.x = r
    if (p.x > width - r) p.x = width - r
    if (p.y > height - r) {
      const fall = p.y - p.py
      p.y = height - r
      p.py = p.y + (fall > 3 ? fall * THUD : 0)
      body.rub = true
    }
  }
  if (body.hot) return
  const t = nearest(body, hole)
  const q = at(body, t)
  const gap = Math.hypot(q.x - hole.x, q.y - hole.y) || 0.01
  const depth = hole.r + r - gap
  if (depth > 0) {
    push(body, t, ((q.x - hole.x) / gap) * depth, ((q.y - hole.y) / gap) * depth)
    body.rub = true
  }
}

const stiff = (body) => {
  const { a, b, len } = body
  const now = Math.hypot(b.x - a.x, b.y - a.y) || 0.01
  const k = (now - len) / now / 2
  const [dx, dy] = [(b.x - a.x) * k, (b.y - a.y) * k]
  a.x += dx
  a.y += dy
  b.x -= dx
  b.y -= dy
}

/** Avance de `dt` secondes (toujours le même pas). Rend le mot avalé par la boussole, s'il y en a un. */
export function step(world, dt) {
  const { hole, bodies } = world
  world.age += dt
  const tired = 1 - Math.min(0.3, Math.max(0, world.age - 2.5) * TIRE)
  const top = MAX_SPEED * dt
  for (const body of bodies) {
    if (body.held) continue
    const keep = body.hot ? 1 : AIR * tired * (body.rub ? RUB : 1)
    body.rub = false
    body.hot = Math.max(0, (body.hot || 0) - dt)
    const c = center(body)
    const gap = Math.hypot(hole.x - c.x, hole.y - c.y) || 0.01
    const nearing = (body.a.x - body.a.px) * (hole.x - c.x) + (body.a.y - body.a.py) * (hole.y - c.y) > 0
    const pull = body.hot && nearing && gap < hole.r * 1.6 ? PULL / gap : 0
    const upright = body.hot ? 0 : Math.sin(c.angle / 2) * LEVEL * dt * dt
    for (const p of [body.a, body.b]) {
      const way = p === body.a ? upright : -upright
      let vx = (p.x - p.px) * keep + (hole.x - c.x) * pull * dt * dt - way * Math.sin(c.angle)
      let vy = (p.y - p.py) * keep + (GRAVITY + (hole.y - c.y) * pull) * dt * dt + way * Math.cos(c.angle)
      const speed = Math.hypot(vx, vy)
      if (speed > top) [vx, vy] = [(vx * top) / speed, (vy * top) / speed]
      ;[p.px, p.py] = [p.x, p.y]
      p.x += vx
      p.y += vy
    }
  }
  for (let pass = 0; pass < PASSES; pass += 1) {
    for (let i = 0; i < bodies.length; i += 1) for (let j = i + 1; j < bodies.length; j += 1) pair(bodies[i], bodies[j])
    for (const body of bodies) {
      if (body.held) continue
      stiff(body)
      walls(body, world)
    }
  }
  let eaten = null
  let moving = false
  for (const body of bodies) {
    const c = center(body)
    if (body.hot && Math.hypot(c.x - hole.x, c.y - hole.y) < hole.r * 0.75) eaten ||= body
    const quiet = !body.held && !body.hot && (world.age > LAST_S || (body.rest && Math.hypot(c.x - body.rest.x, c.y - body.rest.y) < STILL_PX))
    if (quiet) continue
    body.rest = c
    moving = true
  }
  world.calm = moving ? 0 : world.calm + dt
  return eaten
}

/** Lance un mot (vitesse en px/s) : il pourra entrer dans la boussole. */
export function toss(body, vx, vy, dt) {
  body.held = false
  body.hot = HOT_S
  for (const p of [body.a, body.b]) Object.assign(p, { px: p.x - vx * dt, py: p.y - vy * dt })
}

/** Mots rangés au-dessus de l'écran, presque à plat, prêts à tomber les uns après les autres. */
export function rain({ width, words, random = Math.random }) {
  let y = -40
  return words.map(({ r, len }, i) => {
    const room = Math.max(0, width / 2 - len - 2 * r) // un mot à gauche, un mot à droite
    const x = len / 2 + r + random() * room
    y -= r * 3
    return place({ r, len }, i % 2 ? width - x : x, y, (random() - 0.5) * 0.9)
  })
}
