import { useEffect, useLayoutEffect, useRef } from 'react'
import { onDrag, scrolledIn } from '../utils/drag.js'

const GRAB_PX = 24
const THROW_MS = 200 // un geste vif emporte la feuille un peu plus loin
const WHEEL_MS = 500
const NONE = () => 0

/**
 * Feuille posée sur une page, qui s'arrête à plusieurs hauteurs (téléphone).
 * `snaps(hauteur)` : { nom: distance du haut }, « full » étant la plus haute. `at` : où elle doit être ; `onSnap(nom)` : où on l'a tirée.
 * `onMove(haut, hauteur)` suit chaque mouvement. `bottom()` : place laissée en bas (barre d'onglets).
 */
export default function SnapSheet({ snaps, at, onSnap, onMove, bottom = NONE, className = '', label, header, children }) {
  const root = useRef(null)
  const body = useRef(null)
  const now = useRef({})
  now.current = { snaps, at, onSnap, onMove, bottom }

  const place = useRef(null)
  place.current = (top) => {
    root.current.style.translate = `0 ${top}px`
    now.current.onMove?.(top, window.innerHeight)
  }
  const y = useRef(0)

  useLayoutEffect(() => {
    const put = () => {
      const stops = snaps(window.innerHeight)
      root.current.style.setProperty('--snap-h', `${window.innerHeight - bottom() - stops.full}px`)
      if (at !== 'full' && at !== 'gone') body.current.scrollTop = 0
      y.current = stops[at] ?? stops.half
      place.current(y.current)
    }
    put()
    root.current.getBoundingClientRect() // position de départ prise en compte : l'arrivée est animée
    window.addEventListener('resize', put)
    return () => window.removeEventListener('resize', put)
  }, [snaps, at, bottom])

  useEffect(() => {
    const el = root.current
    let from = 0
    let top = 0
    const stopsNow = () => now.current.snaps(window.innerHeight)
    const settle = (name) => {
      if (name === now.current.at) return place.current(stopsNow()[name])
      now.current.onSnap(name)
    }
    const stopDrag = onDrag(el, {
      skip: (target, mouse) => mouse && Boolean(target.closest('input, textarea, select')),
      take(dx, dy, { target, mouse }) {
        if (Math.abs(dx) > Math.abs(dy)) return false
        // ouverte en grand, son contenu défile ; tirer vers le bas depuis le haut la redescend
        if (now.current.at === 'full' && !target.closest('.snap__grab') && (mouse || dy < 0 || scrolledIn(target, el))) return false
        from = y.current
        el.classList.add('is-dragged')
        document.documentElement.classList.add('is-dragging')
        return true
      },
      move(dx, dy) {
        const min = Math.min(...Object.values(stopsNow()))
        top = from + dy
        if (top < min) top = min - (min - top) * 0.2
        y.current = top
        place.current(top)
      },
      end(vx, vy) {
        el.classList.remove('is-dragged')
        document.documentElement.classList.remove('is-dragging')
        const stops = stopsNow()
        const aim = top + vy * THROW_MS
        const name = Object.keys(stops).reduce((best, key) => (Math.abs(stops[key] - aim) < Math.abs(stops[best] - aim) ? key : best))
        y.current = stops[name]
        settle(name)
      },
    })
    let last = 0
    const onWheel = (e) => {
      const stops = stopsNow()
      const names = Object.keys(stops).sort((a, b) => stops[a] - stops[b])
      const i = names.indexOf(now.current.at)
      const up = e.deltaY > 0
      if (i > 0 ? !up && i === names.length - 1 : up || scrolledIn(e.target, el)) return
      e.preventDefault()
      if (Date.now() - last < WHEEL_MS || Math.abs(e.deltaY) < 8) return
      last = Date.now()
      settle(names[up ? i - 1 : i + 1])
    }
    // écrire dans un champ : la feuille s'ouvre en grand, le clavier prend de la place
    const onFocus = (e) => e.target.matches('input, textarea') && settle('full')
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('focusin', onFocus)
    return () => {
      stopDrag()
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('focusin', onFocus)
      document.documentElement.classList.remove('is-dragging')
    }
  }, [])

  return (
    <section ref={root} className={`snap ${at === 'full' ? 'is-full' : ''} ${className}`} aria-label={label} style={{ '--snap-grab': `${GRAB_PX}px` }}>
      <button type="button" className="snap__grab" aria-label={at === 'full' ? 'Réduire' : 'Agrandir'} onClick={() => onSnap(at === 'full' ? 'half' : 'full')} />
      {header}
      <div className="snap__body over__body" ref={body}>{children}</div>
    </section>
  )
}
