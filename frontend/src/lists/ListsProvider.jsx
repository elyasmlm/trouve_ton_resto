import { useCallback, useEffect, useMemo, useState } from 'react'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import Toast from '../components/Toast.jsx'
import ListSheet from '../components/ListSheet.jsx'
import { ListsContext } from './ListsContext.js'

const ORDER = { wishlist: 0, eatenlist: 1, custom: 2 }
const sortLists = (lists) => [...lists].sort((a, b) => ORDER[a.type] - ORDER[b.type])

// Les listes de l'utilisateur connecté, partagées par toute l'appli (cartes, panneau, pages)
export default function ListsProvider({ children }) {
  const { user } = useAuth()
  const userId = user?._id
  const [state, setState] = useState({ status: 'idle', lists: [] })
  const [sheetResto, setSheetResto] = useState(null)

  useEffect(() => {
    if (!userId) {
      setState({ status: 'idle', lists: [] })
      return
    }
    let cancelled = false
    setState((s) => ({ ...s, status: 'loading' }))
    api
      .get('/lists')
      .then((res) => !cancelled && setState({ status: 'ok', lists: res.data.items }))
      .catch(() => !cancelled && setState((s) => ({ ...s, status: 'error' })))
    return () => {
      cancelled = true
    }
  }, [userId])

  // Recharge les listes après une action qui les modifie côté serveur (ajout au journal)
  const reload = useCallback(() => {
    api.get('/lists').then((res) => setState({ status: 'ok', lists: res.data.items })).catch(() => {})
  }, [])

  const replace = useCallback((list) => {
    setState((s) => {
      const exists = s.lists.some((l) => l._id === list._id)
      return { ...s, lists: sortLists(exists ? s.lists.map((l) => (l._id === list._id ? { thumbs: l.thumbs, ...list } : l)) : [...s.lists, list]) }
    })
  }, [])

  const create = useCallback(
    async (name) => {
      const list = (await api.post('/lists', { name })).data.list
      replace(list)
      return list
    },
    [replace],
  )

  // Crée une liste et y met directement un resto (une seule opération, sans dépendre de l'état affiché)
  const createWithResto = useCallback(
    async (name, restoId) => {
      const created = (await api.post('/lists', { name })).data.list
      replace(created)
      const filled = (await api.post(`/lists/${created._id}/restos`, { resto: restoId })).data.list
      replace(filled)
      return filled
    },
    [replace],
  )

  // Ajoute ou retire un resto ; l'interface réagit tout de suite, puis se cale sur la réponse du serveur
  const toggleResto = useCallback(
    async (listId, restoId) => {
      const before = state.lists.find((l) => l._id === listId)
      if (!before) return
      const has = before.restos.includes(restoId)
      const restos = has ? before.restos.filter((id) => id !== restoId) : [...before.restos, restoId]
      replace({ ...before, restos, count: restos.length })
      try {
        const res = has ? await api.delete(`/lists/${listId}/restos/${restoId}`) : await api.post(`/lists/${listId}/restos`, { resto: restoId })
        replace(res.data.list)
        return res.data.list
      } catch (err) {
        replace(before)
        throw err
      }
    },
    [state.lists, replace],
  )

  const update = useCallback(async (listId, data) => {
    const list = (await api.patch(`/lists/${listId}`, data)).data.list
    replace(list)
    return list
  }, [replace])

  const remove = useCallback(async (listId) => {
    await api.delete(`/lists/${listId}`)
    setState((s) => ({ ...s, lists: s.lists.filter((l) => l._id !== listId) }))
  }, [])

  const forget = useCallback((listId) => setState((s) => ({ ...s, lists: s.lists.filter((l) => l._id !== listId) })), [])

  const [toast, setToast] = useState(null)
  const hideToast = useCallback(() => setToast(null), [])
  // Un toucher : dans la wishlist. Les autres listes restent à un toucher de plus.
  const keep = useCallback(
    async (resto) => {
      const wish = state.lists.find((l) => l.type === 'wishlist')
      if (!wish) return setSheetResto(resto)
      try {
        await toggleResto(wish._id, resto._id)
        setToast({ text: `Gardé dans « ${wish.name} »`, action: { label: 'Changer', run: () => setSheetResto(resto) } })
      } catch (err) {
        setToast({ text: errorMessage(err) })
      }
    },
    [state.lists, toggleResto],
  )

  const isSaved = useCallback((restoId) => state.lists.some((l) => l.restos.includes(restoId)), [state.lists])
  const openSheet = useCallback((resto) => setSheetResto(resto), [])

  const value = useMemo(
    () => ({ lists: state.lists, status: state.status, create, createWithResto, toggleResto, update, remove, forget, replace, reload, isSaved, keep, openSheet }),
    [state, create, createWithResto, toggleResto, update, remove, forget, replace, reload, isSaved, keep, openSheet],
  )

  return (
    <ListsContext.Provider value={value}>
      {children}
      {toast && <Toast {...toast} onClose={hideToast} />}
      {sheetResto && <ListSheet resto={sheetResto} onClose={() => setSheetResto(null)} />}
    </ListsContext.Provider>
  )
}