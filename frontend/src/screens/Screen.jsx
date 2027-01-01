import { memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useRoutes } from 'react-router-dom'
import Loader from '../components/Loader.jsx'
import SnapSheet from '../components/SnapSheet.jsx'
import { useMediaQuery } from '../hooks/useMediaQuery.js'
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

// Sur ordinateur : un panneau sur le côté. Il laisse la page en place, et la carte utilisable.
function Drawer({ close, beside, children }) {
  const [open, setOpen] = useState(false)
  const timer = useRef(null)
  useEffect(() => {
    setOpen(true)
    return () => clearTimeout(timer.current)
  }, [])
  const leave = useCallback(() => {
    setOpen(false)
    clearTimeout(timer.current)
    timer.current = setTimeout(close, CLOSE_MS)
  }, [close])
  useEscape(leave)
  return (
    <>
      {!beside && <div className={`over__shade ${open ? 'is-on' : ''}`} onClick={leave} />}
      <section className={`drawer over__body ${open ? 'is-open' : ''} ${beside ? 'drawer--beside' : ''}`} aria-label="Fiche du resto">{children(leave)}</section>
    </>
  )
}

function useEscape(run) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !document.querySelector('dialog[open]') && run()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [run])
}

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
  // la page du dessous s'efface à mesure que la fiche monte (--p va de 0 à 1)
  const onMove = useCallback((top, height) => {
    const p = Math.min(1, Math.max(0, (height - top) / (height * 0.58)))
    document.querySelector('.screen[data-state="behind"]')?.style.setProperty('--p', p.toFixed(3))
  }, [])
  const leave = useCallback(() => onSnap('closed'), [onSnap])
  useEscape(leave)
  return (
    <>
      <div className={`over__shade ${at === 'full' ? 'is-on' : ''}`} onClick={leave} />
      <SnapSheet snaps={SNAPS} at={at} onSnap={onSnap} onMove={onMove} className="snap--fiche" label="Fiche du resto">
        {children(leave)}
      </SnapSheet>
    </>
  )
}

function Provider({ state, close, inside, opened, covered, children }) {
  const value = useMemo(() => ({ state, close, inside, opened, covered }), [state, close, inside, opened, covered])
  return <ScreenContext.Provider value={value}>{children}</ScreenContext.Provider>
}

/** Une page ouverte. Cachée, elle garde son adresse, son contenu et sa place. */
export default memo(function Screen({ id, routes, location, state, back, moved, onIdle, onClose, inside, opened, beside, covered }) {
  const phone = useMediaQuery('(max-width: 879px)')
  const Panel = phone ? Over : Drawer
  const root = useRef(null)
  const focused = useRef(null) // dernier élément utilisé au clavier ou à la souris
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
    const onFocus = (e) => {
      focused.current = e.target
    }
    el.addEventListener('focusin', onFocus)
    return () => {
      stop()
      el.removeEventListener('focusin', onFocus)
      document.removeEventListener('scroll', onScroll, { capture: true })
    }
  }, [id, active, over])

  // le clavier et les lecteurs d'écran arrivent sur la page affichée ; au retour, sur l'élément qu'on avait utilisé
  useLayoutEffect(() => {
    // à l'ouverture de l'appli, le clavier part du haut (lien « Aller au contenu »)
    if (state !== 'front' || !moved) return
    const last = focused.current
    // pas dans un champ : sur téléphone, le clavier s'ouvrirait tout seul
    const back = last?.isConnected && !last.matches('input, textarea, select')
    ;(back ? last : root.current).focus({ preventScroll: true })
  }, [state, moved])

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
    <Provider state={state} close={close} inside={inside} opened={opened} covered={over && covered}>
      <Suspense fallback={<Loader kind={over ? 'fiche' : 'page'} />}>{page}</Suspense>
    </Provider>
  )
  return (
    <div ref={root} tabIndex={-1} className="screen" hidden={!active} inert={state === 'behind' && !beside} data-state={state} data-kind={over ? 'over' : TABS.includes(id) ? 'tab' : 'page'} data-back={back || undefined}>
      {over ? <Panel close={sheet.current} beside={beside}>{content}</Panel> : content(null)}
    </div>
  )
})
