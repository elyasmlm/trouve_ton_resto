import api, { SESSION_KEY, storage } from '../api/client.js'

const HIDDEN_KEY = 'ttr_ads_hidden' // sans compte, les restos sponsorisés masqués restent sur l'appareil

// Part même si la page se ferme juste après
const send = (path, token) => api.post(path, { token }, { adapter: 'fetch', fetchOptions: { keepalive: true } }).catch(() => {})
export const adViewed = (token) => send('/ads/view', token)
export const adOpened = (token) => send('/ads/open', token)

const hidden = () => (storage.get(HIDDEN_KEY) || '').split(',').filter(Boolean)
/** À joindre aux demandes de restos : ce que cet appareil a masqué. */
export const adParams = () => (storage.get(SESSION_KEY) || !hidden().length ? {} : { ads_hidden: hidden().join(',') })

export async function hideAd(restoId) {
  if (storage.get(SESSION_KEY)) return api.put(`/ads/hidden/${restoId}`)
  storage.set(HIDDEN_KEY, [...new Set([...hidden(), restoId])].slice(-100).join(','))
  return undefined
}

/** Place le resto sponsorisé parmi les résultats, sans doublon. */
export function withAd(items, ad) {
  if (!ad) return items
  const rest = items.filter((r) => r._id !== ad._id)
  return [...rest.slice(0, ad.ad.at), ad, ...rest.slice(ad.ad.at)]
}
