import { useEffect, useSyncExternalStore } from 'react'
import { storage } from '../api/client.js'

export const GEO_TEXT = {
  asking: 'Recherche de ta position…',
  denied: 'Position refusée. Tu peux l’autoriser dans les réglages de ton navigateur.',
  error: 'Impossible de te localiser pour l’instant.',
  unavailable: 'Ton navigateur ne gère pas la géolocalisation.',
}

const KEY = 'ttr_geo'
const supported = typeof navigator !== 'undefined' && 'geolocation' in navigator
const accepted = () => supported && storage.get(KEY) === '1'

// Une seule position pour toute l'appli : le fil, la carte et les fiches se la partagent.
// Rien n'est demandé tant que la personne n'a pas touché un bouton ; si elle a déjà accepté, on la redemande sans bruit à la visite suivante.
// Les coordonnées sont arrondies (~100 m) : inutile d'envoyer plus précis.
let state = { status: supported ? (accepted() ? 'asking' : 'idle') : 'unavailable', coords: null }
let waiting = false
const readers = new Set()
const set = (next) => {
  state = next
  readers.forEach((tell) => tell())
}

function request() {
  if (!supported || waiting) return
  waiting = true
  set({ ...state, status: 'asking' })
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      waiting = false
      storage.set(KEY, '1')
      set({ status: 'granted', coords: { lat: Math.round(pos.coords.latitude * 1000) / 1000, lng: Math.round(pos.coords.longitude * 1000) / 1000 } })
    },
    (err) => {
      waiting = false
      storage.remove(KEY)
      set({ status: err.code === 1 ? 'denied' : 'error', coords: null })
    },
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
  )
}
function clear() {
  storage.remove(KEY)
  set({ status: 'idle', coords: null })
}
const subscribe = (tell) => {
  readers.add(tell)
  return () => readers.delete(tell)
}

export function useGeolocation() {
  const now = useSyncExternalStore(subscribe, () => state)
  useEffect(() => {
    if (accepted() && !state.coords) request()
  }, [])
  return { ...now, request, clear }
}
