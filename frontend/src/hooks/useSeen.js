import { useCallback, useEffect, useRef } from 'react'
import api from '../api/client.js'
import { adOpened, adViewed } from '../utils/ads.js'

const GLANCE_MS = 1200 // en dessous, on n'a fait que passer
const LINGER_MS = 8000
const AWAY_MS = 90_000 // au-delà, le téléphone est sans doute posé

// Regroupe les restos montrés dans le fil et les envoie de temps en temps (membres seulement)
export function useSeenQueue(enabled) {
  const queue = useRef([])
  const timer = useRef(null)

  const flush = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = null
    const items = queue.current.splice(0, 50)
    if (items.length) api.post('/feed/seen', { items }, { adapter: 'fetch', fetchOptions: { keepalive: true } }).catch(() => {}) // part même si la page se ferme
  }, [])

  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flush()
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      flush()
    }
  }, [flush])

  return useCallback(
    (item) => {
      if (!enabled) return
      queue.current.push(item)
      if (queue.current.length >= 20 || document.visibilityState === 'hidden') flush() // page quittée : c'est maintenant ou jamais
      else timer.current ??= setTimeout(flush, 5000)
    },
    [enabled, flush],
  )
}

/** Suivi d'une carte sponsorisée : la vue utile, et l'ouverture (fiche, itinéraire, téléphone ou site). Rien pour les autres cartes. */
export function useAd(ad) {
  const token = ad?.token
  const onView = useCallback(() => adViewed(token), [token])
  const onClick = useCallback((e) => e.target.closest('a:not([href^="/connexion"])') && adOpened(token), [token])
  return token ? { onView, onClick } : {}
}

/** Mesure combien de temps une carte du fil reste à l'écran, et le signale une fois quand elle en sort. */
export function useWatched(root, resto, onSeen) {
  const { _id: id, why } = resto
  const type = why?.type
  useEffect(() => {
    const el = root.current
    if (!el || !onSeen || typeof IntersectionObserver === 'undefined') return undefined
    let since = 0
    let done = false
    const leave = () => {
      const time = since ? Date.now() - since : 0
      since = 0
      if (done || time < GLANCE_MS) return
      done = true
      onSeen({ resto: id, why: type, lingered: time >= LINGER_MS && time <= AWAY_MS })
    }
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.6) since ||= Date.now()
      else leave()
    }, { threshold: [0, 0.6, 1] })
    const onHide = () => (document.visibilityState === 'hidden' ? leave() : undefined)
    io.observe(el)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      leave()
      io.disconnect()
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [root, id, type, onSeen])
}
