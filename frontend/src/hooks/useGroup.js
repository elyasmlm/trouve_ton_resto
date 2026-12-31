import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useActive } from '../screens/ScreenContext.js'

const merge = (messages, fresh) => (messages.some((m) => m._id === fresh._id) ? messages : [...messages, fresh])

/**
 * Un groupe et ses mises à jour en direct. `onGone` : on n'en fait plus partie, ou il a été supprimé.
 * Le navigateur rétablit seul une connexion perdue ; on recharge alors tout, pour rattraper ce qui a été manqué.
 */
export function useGroup(id, onGone) {
  const [state, setState] = useState({ status: 'loading', data: null, error: '' })
  const gone = useRef(onGone)
  gone.current = onGone

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/groups/${id}`)
      // garde les messages plus anciens déjà affichés
      setState((s) => {
        const older = (s.data?.messages || []).filter((m) => data.messages.length && m._id < data.messages[0]._id)
        return { status: 'ok', error: '', data: { ...data, messages: [...older, ...data.messages], more: older.length ? s.data.more : data.more } }
      })
    } catch (err) {
      setState((s) => (err.response?.status === 404 ? { status: 'missing', data: null, error: '' } : s.data ? s : { status: 'error', data: null, error: errorMessage(err) }))
    }
  }, [id])

  const patch = useCallback((change) => setState((s) => (s.data ? { ...s, data: change(s.data) } : s)), [])
  const addMessage = useCallback((m) => patch((d) => ({ ...d, messages: merge(d.messages, m) })), [patch])
  const setOuting = useCallback((o) => patch((d) => ({ ...d, outings: d.outings.some((x) => x._id === o._id) ? d.outings.map((x) => (x._id === o._id ? o : x)) : [o, ...d.outings] })), [patch])
  const loadOlder = useCallback(async (before) => {
    const { data } = await api.get(`/groups/${id}/messages`, { params: { before } })
    patch((d) => ({ ...d, messages: [...data.messages, ...d.messages], more: data.more }))
  }, [id, patch])

  useEffect(() => {
    setState({ status: 'loading', data: null, error: '' })
    load()
  }, [id, load])

  // en direct seulement quand le groupe est affiché ; au retour, on rattrape ce qui a été manqué
  const active = useActive()
  const away = useRef(false)
  useEffect(() => {
    if (!active) {
      away.current = true
      return undefined
    }
    if (away.current) load()
    away.current = false
    if (typeof EventSource === 'undefined') return undefined
    const live = new EventSource(`${api.defaults.baseURL}/groups/${id}/live`, { withCredentials: true })
    let opened = false
    let timer
    const soon = () => {
      clearTimeout(timer)
      timer = setTimeout(load, 150) // plusieurs changements d'affilée : un seul rechargement
    }
    live.onopen = () => {
      if (opened) soon()
      opened = true
    }
    live.addEventListener('message', (e) => addMessage(JSON.parse(e.data)))
    live.addEventListener('deleted', (e) => {
      const { _id } = JSON.parse(e.data)
      patch((d) => ({ ...d, messages: d.messages.filter((m) => m._id !== _id) }))
    })
    live.addEventListener('update', soon)
    live.addEventListener('gone', () => {
      live.close()
      gone.current?.()
    })
    return () => {
      clearTimeout(timer)
      live.close()
    }
  }, [id, active, load, addMessage, patch])

  return { ...state, reload: load, addMessage, setOuting, loadOlder }
}
