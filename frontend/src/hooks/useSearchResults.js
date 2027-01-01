import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../api/client.js'
import { adParams, withAd } from '../utils/ads.js'
import { remember } from '../utils/known.js'
import { apiParams } from '../utils/searchParams.js'

const PAGE_SIZE = 12

// Résultats en liste : se recharge à chaque changement de filtre (réponses périmées ignorées), « voir plus » pour la suite
// `zone` : la partie visible de la carte (ouest,sud,est,nord), ou null pour chercher partout ; undefined : la carte n'est pas encore prête
export function useSearchResults(filters, coords, zone) {
  const [state, setState] = useState({ status: 'loading', items: [], total: 0, page: 1, pages: 1, meta: null })
  const [loadingMore, setLoadingMore] = useState(false)
  const request = useRef(0)

  const fetchPage = useCallback((page) => api.get('/restos', { params: { ...apiParams(filters, coords), ...(zone && { bbox: zone }), ads: 1, ...adParams(), page, limit: PAGE_SIZE } }).then((r) => remember(r.data.items) || r.data), [filters, coords, zone])

  const load = useCallback(() => {
    const id = ++request.current
    setState((s) => ({ ...s, status: 'loading' }))
    fetchPage(1)
      .then((res) => id === request.current && setState({ status: 'ok', items: withAd(res.items, res.ad), total: res.total, page: 1, pages: res.pages, meta: res }))
      .catch(() => id === request.current && setState((s) => ({ ...s, status: 'error' })))
  }, [fetchPage])

  useEffect(() => {
    if (zone !== undefined) load()
  }, [load, zone])

  const loadMore = useCallback(async () => {
    const id = request.current
    setLoadingMore(true)
    try {
      const res = await fetchPage(state.page + 1)
      if (id === request.current) setState((s) => ({ ...s, items: [...s.items, ...res.items.filter((r) => !s.items.some((x) => x._id === r._id))], page: s.page + 1, pages: res.pages, total: res.total }))
    } catch {
      /* le bouton reste disponible pour réessayer */
    } finally {
      setLoadingMore(false)
    }
  }, [fetchPage, state.page])

  const removeAd = useCallback((ad) => setState((s) => ({ ...s, items: s.items.filter((r) => r._id !== ad._id) })), [])

  return { ...state, removeAd, loadingMore, loadMore, reload: load }
}