import { memo, Suspense, useEffect, useLayoutEffect, useRef } from 'react'
import { useRoutes } from 'react-router-dom'
import Loader from '../components/Loader.jsx'
import { TABS } from './stack.js'
import { ScreenContext } from './ScreenContext.js'

const places = new Map() // écran -> hauteur de défilement de la page
const WAIT_MS = 3000

const jump = (el, options) => el.scrollTo({ behavior: 'instant', ...options })

// Remet la page à sa hauteur. Si son contenu se recharge, on attend qu'il soit assez long (sauf si la personne défile).
function restore(root, top) {
  jump(window, { left: 0, top })
  if (Math.abs(window.scrollY - top) < 2 || typeof ResizeObserver === 'undefined') return () => {}
  const observer = new ResizeObserver(() => {
    jump(window, { left: 0, top })
    if (Math.abs(window.scrollY - top) < 2) stop()
  })
  const stop = () => {
    observer.disconnect()
    clearTimeout(timer)
    for (const type of ['wheel', 'touchstart', 'keydown']) window.removeEventListener(type, stop)
  }
  const timer = setTimeout(stop, WAIT_MS)
  for (const type of ['wheel', 'touchstart', 'keydown']) window.addEventListener(type, stop, { passive: true })
  observer.observe(root)
  return stop
}

/** Une page ouverte. Cachée, elle garde son adresse, son contenu et sa place. */
export default memo(function Screen({ id, routes, location, active, back, onIdle }) {
  const root = useRef(null)
  const inner = useRef(new Map()) // zones qui défilent dans la page (fil, liste de résultats, photos)
  const page = useRoutes(routes, location)

  useLayoutEffect(() => {
    const el = root.current
    if (!active) {
      // une fenêtre restée ouverte bloquerait la page suivante, une vidéo continuerait derrière
      el.querySelectorAll('dialog[open]').forEach((d) => d.close())
      el.querySelectorAll('video').forEach((v) => v.pause())
      return undefined
    }
    for (const [zone, [left, top]] of inner.current) {
      if (zone.isConnected) jump(zone, { left, top })
      else inner.current.delete(zone)
    }
    const stop = restore(el, places.get(id) || 0)
    const onScroll = (e) => {
      if (e.target === document) places.set(id, window.scrollY)
      else if (el.contains(e.target)) inner.current.set(e.target, [e.target.scrollLeft, e.target.scrollTop])
    }
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      stop()
      document.removeEventListener('scroll', onScroll, { capture: true })
    }
  }, [id, active])

  // toucher l'onglet où l'on est déjà : retour en haut ; déjà en haut : on recharge
  useEffect(() => {
    if (!active) return undefined
    const onTop = () => {
      const zones = [...inner.current.keys()].filter((z) => z.isConnected && z.scrollTop > 0)
      if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'smooth' })
      else if (!zones.length) onIdle(id)
      zones.forEach((z) => z.scrollTo({ top: 0, behavior: 'smooth' }))
    }
    window.addEventListener('ttr:top', onTop)
    return () => window.removeEventListener('ttr:top', onTop)
  }, [id, active, onIdle])

  return (
    <div ref={root} className="screen" hidden={!active} data-kind={TABS.includes(id) ? 'tab' : 'page'} data-back={back || undefined}>
      <ScreenContext.Provider value={active}>
        <Suspense fallback={<Loader />}>{page}</Suspense>
      </ScreenContext.Provider>
    </div>
  )
})
