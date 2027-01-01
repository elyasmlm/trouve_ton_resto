// Une petite physique de ronds : des plats qui tombent, rebondissent, s'empilent et se lancent. Pur calcul, sans rien de la page.
const GRAVITY = 2600 // px/s²
const BOUNCE = 0.38
const STILL_PX = 4 // un plat qui reste dans ce rayon est posé, même s'il frémit
const TIRE = 1.5 // la pile se fatigue : elle est de plus en plus freinée, jusqu'à se poser
const MAX_TIRED = 9
const LAST_S = 9 // au-delà, ce qui glisse encore ne se voit plus : on arrête tout
const GRIP = 0.12 // part de la glisse perdue à chaque contact
const MAX_SPEED = 3200
const PULL = 7000 // la boussole attire un plat lancé qui passe près d'elle
const HOT_S = 1.4 // après un lancer, le plat peut entrer dans la boussole pendant ce temps-là

/** bodies : { x, y, r, vx, vy, a (angle), w (rotation) }. hole : { x, y, r }, la boussole. */
export const createWorld = ({ width, height, hole, bodies }) => ({ width, height, hole, bodies, calm: 0, age: 0 })

/** Quelque chose vient de bouger : la scène se réveille. */
export const stir = (world) => Object.assign(world, { calm: 0, age: 0 })

const touch = (b, nx, ny, depth) => {
  b.x += nx * depth
  b.y += ny * depth
  const into = b.vx * nx + b.vy * ny
  if (into >= 0) return
  b.vx -= (1 + BOUNCE) * into * nx
  b.vy -= (1 + BOUNCE) * into * ny
  const slide = -b.vx * ny + b.vy * nx
  b.vx += GRIP * slide * ny
  b.vy -= GRIP * slide * nx
  b.w = b.w * 0.8 + (slide / b.r) * 0.2
}

function pair(a, b) {
  if (a.hot || b.hot) return // un plat lancé passe devant les autres
  const dx = b.x - a.x
  const dy = b.y - a.y
  const gap = Math.hypot(dx, dy) || 0.01
  const depth = a.r + b.r - gap
  if (depth <= 0) return
  const [nx, ny] = [dx / gap, dy / gap]
  const share = a.held ? 0 : b.held ? 1 : 0.5 // un plat tenu pousse les autres sans reculer
  a.x -= nx * depth * share
  a.y -= ny * depth * share
  b.x += nx * depth * (1 - share)
  b.y += ny * depth * (1 - share)
  const into = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
  if (into >= 0) return
  const push = -(1 + BOUNCE) * into
  a.vx -= push * share * nx
  a.vy -= push * share * ny
  b.vx += push * (1 - share) * nx
  b.vy += push * (1 - share) * ny
}

/** Avance de `dt` secondes. Rend le plat avalé par la boussole, s'il y en a un. */
export function step(world, dt) {
  const { width, height, hole, bodies } = world
  let eaten = null
  world.age += dt
  const slow = Math.exp(-Math.min(MAX_TIRED, Math.max(0, world.age - 2) * TIRE) * dt)
  for (const b of bodies) {
    if (b.held) continue
    b.hot = Math.max(0, (b.hot || 0) - dt)
    b.vy += GRAVITY * dt
    const gap = Math.hypot(hole.x - b.x, hole.y - b.y) || 0.01
    if (b.hot && gap < hole.r * 2) {
      b.vx += ((hole.x - b.x) / gap) * PULL * dt
      b.vy += ((hole.y - b.y) / gap) * PULL * dt
    }
    if (!b.hot) {
      b.vx *= slow
      b.vy *= slow
      b.w *= slow
    }
    const speed = Math.hypot(b.vx, b.vy)
    if (speed > MAX_SPEED) {
      b.vx *= MAX_SPEED / speed
      b.vy *= MAX_SPEED / speed
    }
    b.x += b.vx * dt
    b.y += b.vy * dt
    b.a += b.w * dt
  }
  for (let pass = 0; pass < 3; pass += 1) {
    for (let i = 0; i < bodies.length; i += 1) for (let j = i + 1; j < bodies.length; j += 1) pair(bodies[i], bodies[j])
    for (const b of bodies) {
      if (b.held) continue
      const dx = b.x - hole.x
      const dy = b.y - hole.y
      const gap = Math.hypot(dx, dy) || 0.01
      if (b.hot) {
        if (gap < hole.r * 0.7) eaten ||= b
      } else if (gap < hole.r + b.r) touch(b, dx / gap, dy / gap, hole.r + b.r - gap)
      if (b.x < b.r) touch(b, 1, 0, b.r - b.x)
      if (b.x > width - b.r) touch(b, -1, 0, b.x - width + b.r)
      if (b.y > height - b.r) touch(b, 0, -1, b.y - height + b.r)
    }
  }
  let moving = false
  for (const b of bodies) {
    if (!b.held && !b.hot && (world.age > LAST_S || Math.hypot(b.x - b.restX, b.y - b.restY) < STILL_PX)) continue
    b.restX = b.x
    b.restY = b.y
    moving = true
  }
  world.calm = moving ? 0 : world.calm + dt
  return eaten
}

/** Lance un plat : il pourra entrer dans la boussole. */
export function toss(body, vx, vy) {
  Object.assign(body, { held: false, vx, vy, w: vx / body.r / 2, hot: HOT_S })
}

/** Plats rangés au-dessus de l'écran, prêts à tomber les uns après les autres. */
export function rain({ width, sizes, random = Math.random }) {
  return sizes.map((r, i) => ({ x: r + random() * (width - 2 * r), y: -r - i * r * 1.5, r, vx: (random() - 0.5) * 300, vy: 0, a: (random() - 0.5) * 60, w: (random() - 0.5) * 6 }))
}
