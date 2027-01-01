import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api, { storage } from '../api/client.js'
import { adParams } from '../utils/ads.js'
import { useAuth } from '../auth/useAuth.js'
import { remember } from '../utils/known.js'
import { useGeolocation } from './useGeolocation.js'
import { useSeenQueue } from './useSeen.js'

const PAGE_SIZE = 8
export const NEARBY_RADIUS_KM = 25
const DIET_KEY = 'ttr_feed_diet' // gardé sur l'appareil seulement : ce choix en dit beaucoup sur une personne

const insert = (list, index, item) => [...list.slice(0, index), item, ...list.slice(index)]

// Toute la logique du fil « For You » (données, filtres, position, pagination), indépendante de l'affichage
export function useFeed() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const tag = params.get('tag')
  const cuisine = params.get('cuisine')
  const trending = params.get('tendance')
  const [diet, setDietState] = useState(() => storage.get(DIET_KEY) || '')
  const geo = useGeolocation()
  const lat = geo.coords?.lat
  const lng = geo.coords?.lng
  const prefsKey = JSON.stringify(user?.preferences || null)

  const [trends, setTrends] = useState({ tags: [], cuisines: [], restos: [] })
  const [cuisineNames, setCuisineNames] = useState({})
  const [feed, setFeed] = useState({ status: 'loading', items: [], page: 1, pages: 1, widened: false })
  const [loadingMore, setLoadingMore] = useState(false)
  const [hidden, setHidden] = useState(null) // dernier « Pas pour moi » : { resto, index, muted }
  const request = useRef(0)

  useEffect(() => {
    api
      .get('/cuisines')
      .then((c) => setCuisineNames(Object.fromEntries(c.data.items.map((x) => [x._id, x.cuisine_name]))))
      .catch(() => {})
  }, [])

  useEffect(() => {
    api
      .get('/trends', { params: { lat, lng } })
      .then((t) => setTrends(t.data))
      .catch(() => {})
  }, [lat, lng])

  const fetchPage = useCallback(
    async (page, token) => {
      const base = { limit: PAGE_SIZE, page, feed: token, ...adParams(), ...(tag && { tags: tag }), ...(cuisine && { cuisine }), ...(trending && { trending: 1 }), ...(diet && { [diet]: true }) }
      if (lat === undefined) return { ...(await api.get('/feed', { params: base })).data, widened: false }
      const res = (await api.get('/feed', { params: { ...base, lat, lng, radius: NEARBY_RADIUS_KM } })).data
      if (res.total > 0 || page > 1) return { ...res, widened: false }
      // rien à côté : on élargit plutôt que d'afficher un fil vide
      return { ...(await api.get('/feed', { params: { ...base, lat, lng } })).data, widened: true }
    },
    [tag, cuisine, trending, diet, lat, lng],
  )

  // (re)charge la première page ; les réponses d'une requête périmée sont ignorées
  const load = useCallback(() => {
    const id = ++request.current
    setFeed((f) => ({ ...f, status: 'loading' }))
    fetchPage(1)
      .then((res) => remember(res.items) || (id === request.current && setFeed({ status: 'ok', batch: id, items: res.items, page: 1, pages: res.pages, widened: res.widened, token: res.feed })))
      .catch(() => id === request.current && setFeed((f) => ({ ...f, status: 'error' })))
  }, [fetchPage])

  useEffect(() => {
    load()
  }, [load, prefsKey])

  const loadMore = useCallback(async () => {
    const id = request.current
    setLoadingMore(true)
    try {
      const res = await fetchPage(feed.page + 1, feed.token)
      remember(res.items)
      if (id === request.current) setFeed((f) => ({ ...f, items: [...f.items, ...res.items.filter((r) => !f.items.some((x) => x._id === r._id))], page: f.page + 1, pages: res.pages, token: res.feed }))
    } catch {
      /* on pourra réessayer au prochain défilement */
    } finally {
      setLoadingMore(false)
    }
  }, [fetchPage, feed.page, feed.token])

  const setFilter = (key, value) => {
    const next = new URLSearchParams(params)
    next.delete('tag')
    next.delete('cuisine')
    next.delete('tendance')
    if (value) next.set(key === 'trending' ? 'tendance' : key, value)
    setParams(next, { replace: true })
  }

  const setDiet = (value) => {
    const next = value === diet ? '' : value
    if (next) storage.set(DIET_KEY, next)
    else storage.remove(DIET_KEY)
    setDietState(next)
  }

  const onSeen = useSeenQueue(Boolean(user) && user.learning !== false)

  // « Pas pour moi » : le resto sort du fil tout de suite, et peut y revenir
  const hide = useCallback(async (resto) => {
    const index = feed.items.findIndex((r) => r._id === resto._id)
    setFeed((f) => ({ ...f, items: f.items.filter((r) => r._id !== resto._id) }))
    setHidden({ resto, index })
    const back = () => setFeed((f) => (f.items.some((r) => r._id === resto._id) ? f : { ...f, items: insert(f.items, index, resto) }))
    await api.put(`/feed/hidden/restos/${resto._id}`).catch(() => {
      back()
      setHidden(null)
    })
  }, [feed.items])
  const undoHide = async () => {
    const { resto, index } = hidden
    setHidden(null)
    setFeed((f) => ({ ...f, items: insert(f.items, index, resto) }))
    await api.delete(`/feed/hidden/restos/${resto._id}`).catch(() => {})
  }
  const muteCuisine = async () => {
    const id = hidden.resto.cuisines[0]
    await api.put(`/feed/hidden/cuisines/${id}`).then(() => setHidden((h) => h && { ...h, muted: true })).catch(() => {})
  }
  const removeAd = useCallback((ad) => setFeed((f) => ({ ...f, items: f.items.filter((r) => r._id !== ad._id) })), [])
  const closeHidden = useCallback(() => setHidden(null), [])

  const filterLabel = tag ? `#${tag}` : cuisine || (trending ? 'Ça cartonne' : null)
  return { user, tag, cuisine, trending, diet, setDiet, hidden, hide, undoHide, muteCuisine, closeHidden, removeAd, onSeen, filterLabel, setFilter, geo, trends, cuisineNames, feed, load, loadMore, loadingMore }
}