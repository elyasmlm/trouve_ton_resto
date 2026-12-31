import { useCallback, useEffect, useState } from 'react'
import api from '../api/client.js'

// Liste paginée d'une adresse de l'API : { status, items, more, loadMore, setItems }
export function usePages(url) {
  const [state, setState] = useState({ status: 'loading', items: [], page: 1, pages: 1, total: 0 })

  const load = useCallback(
    async (page) => {
      try {
        const { data } = await api.get(url, { params: { page } })
        setState((s) => ({ status: 'ok', items: page === 1 ? data.items : [...s.items, ...data.items], page, pages: data.pages, total: data.total }))
      } catch (err) {
        setState((s) => ({ ...s, status: err.response?.status === 403 ? 'private' : 'error' }))
      }
    },
    [url],
  )

  useEffect(() => {
    setState({ status: 'loading', items: [], page: 1, pages: 1, total: 0 })
    load(1)
  }, [load])

  return { ...state, more: state.page < state.pages, loadMore: () => load(state.page + 1), reload: () => load(1) }
}
