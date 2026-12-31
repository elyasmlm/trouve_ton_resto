import axios from 'axios'

// La session est dans un cookie que JavaScript ne peut pas lire (posé par le serveur). Ici, on retient seulement
// qu'une session existe, pour ne pas interroger le serveur à chaque visite d'un invité.
export const SESSION_KEY = 'ttr_session'
export const OLD_TOKEN_KEY = 'ttr_token' // ancien fonctionnement : le jeton était gardé ici

export const storage = {
  get: (key) => {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },
  set: (key, value) => {
    try {
      localStorage.setItem(key, value)
    } catch {
      /* stockage indisponible (navigation privée...) : on continue sans */
    }
  },
  remove: (key) => {
    try {
      localStorage.removeItem(key)
    } catch {
      /* idem */
    }
  },
}

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true,
  headers: { 'X-Requested-With': 'web' }, // exigé par le serveur avec le cookie : un autre site ne peut pas l'envoyer
})

// Compte ce qui a été modifié sur le serveur : une page gardée ouverte sait ainsi, au retour, si elle doit se recharger.
// Les simples mesures (vues, clics, messages lus) ne comptent pas.
export const changes = { count: 0 }
const SILENT = /^\/(feed\/(seen|search)|ads\/(view|open))$|\/(events|read|read-all)$/
api.interceptors.response.use((response) => {
  const { method, url = '' } = response.config
  if (method !== 'get' && !SILENT.test(url)) changes.count += 1
  return response
})

// Session expirée ou invalide : on déconnecte (sauf pendant la connexion elle-même)
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const isAuthCall = error.config?.url?.startsWith('/auth/')
    if (error.response?.status === 401 && !isAuthCall && storage.get(SESSION_KEY)) {
      storage.remove(SESSION_KEY)
      window.dispatchEvent(new Event('ttr:unauthorized'))
    }
    return Promise.reject(error)
  },
)

export default api