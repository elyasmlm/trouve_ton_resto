import { memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useRoutes } from 'react-router-dom'
import Loader from '../components/Loader.jsx'
import SnapSheet from '../components/SnapSheet.jsx'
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

const SNAPS = (h) => ({ full: 44, half: Math.round(h * 0.42), closed: h + 40 })
const CLOSE_MS = 320

// La fiche, posée sur la page d'où l'on vient : elle monte à mi-hauteur, puis on la tire en grand ou on la referme
function Over({ close, children }) {
  const [at, setAt] = useState('closed')
  useEffect(() => {
    setAt('half')
    return () => document.querySelectorAll('.screen').forEach((el) => el.style.removeProperty('--p'))
  }, [])
  const timer = useRef(null)
  const onSnap = useCallback((name) => {
    setAt(name)
    clearTimeout(timer.current)
    if (name === 'closed') timer.current = setTimeout(close, CLOSE_MS)
  }, [close])
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !document.querySelector('dialog[open]') && onSnap('closed')
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onSnap])
  // la page du dessous s'efface à mesure que la fiche monte (--p va de 0 à 1)
  const onMove = useCallback((top, height) => {
    const p = Math.min(1, Math.max(0, (height - top) / (height * 0.58)))
    document.querySelector('.screen[data-state="behind"]')?.style.setProperty('--p', p.toFixed(3))
  }, [])
  const context = useMemo(() => () => onSnap('closed'), [onSnap])
  return (
    <>
      <div className={`over__shade ${at === 'full' ? 'is-on' : ''}`} onClick={context} />
      <SnapSheet snaps={SNAPS} at={at} onSnap={onSnap} onMove={onMove} className="snap--fiche" label="Fiche du resto">
        {children(context)}
      </SnapSheet>
    </>
  )
}

function Provider({ state, close, inside, opened, children }) {
  const value = useMemo(() => ({ state, close, inside, opened }), [state, close, inside, opened])
  return <ScreenContext.Provider value={value}>{children}</ScreenContext.Provider>
}

/** Une page ouverte. Cachée, elle garde son adresse, son contenu et sa place. */
export default memo(function Screen({ id, routes, location, state, back, onIdle, onClose, inside, opened }) {
  const root = useRef(null)
  const inner = useRef(new Map()) // zones qui défilent dans la page (fil, liste de résultats, photos)
  const page = useRoutes(routes, location)
  const active = state !== 'hidden'
  // une fiche cachée le temps d'une autre page reste une feuille
  const sheet = useRef(null)
  if (active) sheet.current = onClose
  const over = Boolean(sheet.current)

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
    const stop = over ? () => {} : restore(el, places.get(id) || 0) // une fiche posée dessus ne bouge pas la page
    const onScroll = (e) => {
      if (e.target === document) !over && places.set(id, window.scrollY)
      else if (el.contains(e.target)) inner.current.set(e.target, [e.target.scrollLeft, e.target.scrollTop])
    }
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      stop()
      document.removeEventListener('scroll', onScroll, { capture: true })
    }
  }, [id, active, over])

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

  const content = (close) => (
    <Provider state={state} close={close} inside={inside} opened={opened}>
      <Suspense fallback={<Loader kind={over ? 'fiche' : 'page'} />}>{page}</Suspense>
    </Provider>
  )
  return (
    <div ref={root} className="screen" hidden={!active} inert={state === 'behind'} data-state={state} data-kind={over ? 'over' : TABS.includes(id) ? 'tab' : 'page'} data-back={back || undefined}>
      {over ? <Over close={sheet.current}>{content}</Over> : content(null)}
    </div>
  )
})
