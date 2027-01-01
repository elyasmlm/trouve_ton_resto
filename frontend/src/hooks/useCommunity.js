import { useCallback, useEffect, useState } from 'react'
import api from '../api/client.js'

/** Publications des restos : ceux qu'on suit (`followed`), ou tous, autour d'un point s'il y en a un. */
export function useCommunity({ followed = false, lat, lng, enabled = true }) {
  const [state, setState] = useState({ status: 'loading', items: [], more: false })
  const fetchFrom = useCallback(async (before) => {
    try {
      const { data } = await api.get('/community', { params: { followed: followed ? 1 : undefined, lat, lng, before } })
      setState((s) => ({ status: 'ok', items: before ? [...s.items, ...data.items.filter((p) => !s.items.some((x) => x._id === p._id))] : data.items, more: data.more, before: data.before }))
    } catch {
      setState((s) => (before ? { ...s, more: false } : { ...s, status: 'error' }))
    }
  }, [followed, lat, lng])
  const load = useCallback(() => fetchFrom(), [fetchFrom])
  useEffect(() => {
    if (enabled) load()
  }, [load, enabled])
  const loadMore = useCallback(() => state.before && fetchFrom(state.before), [fetchFrom, state.before])
  return { ...state, load, loadMore }
}
