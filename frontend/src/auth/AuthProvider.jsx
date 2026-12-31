import { useCallback, useEffect, useMemo, useState } from 'react'
import api, { OLD_TOKEN_KEY, SESSION_KEY, storage } from '../api/client.js'
import { applyTheme } from '../utils/theme.js'
import { AuthContext } from './AuthContext.js'

const GUEST_KEY = 'ttr_guest'

// Profil de la session en cours. Un ancien jeton gardé par le navigateur est échangé contre un cookie, puis effacé.
async function loadSession() {
  const old = storage.get(OLD_TOKEN_KEY)
  if (!old) return (await api.get('/users/me')).data.user
  const { data } = await api.post('/auth/session', null, { headers: { Authorization: `Bearer ${old}` } })
  storage.set(SESSION_KEY, '1')
  storage.remove(OLD_TOKEN_KEY)
  return data.user
}

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(() => Boolean(storage.get(SESSION_KEY) || storage.get(OLD_TOKEN_KEY)))
  const [guest, setGuest] = useState(() => storage.get(GUEST_KEY) === '1')
  // vrai juste après une déconnexion volontaire (pour renvoyer vers l'accueil, pas vers la connexion)
  const [justLoggedOut, setJustLoggedOut] = useState(false)

  // Au chargement : si une session existe, on récupère le profil (le serveur la prolonge à chaque ouverture)
  useEffect(() => {
    if (!storage.get(SESSION_KEY) && !storage.get(OLD_TOKEN_KEY)) return
    let cancelled = false
    loadSession()
      .then((me) => !cancelled && setUser(me))
      .catch((err) => {
        if (err.response?.status !== 401) return // serveur injoignable : la session reste valable pour la prochaine fois
        storage.remove(SESSION_KEY)
        storage.remove(OLD_TOKEN_KEY)
      })
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [])

  // Les couleurs choisies suivent le compte d'un appareil à l'autre
  const appTheme = user?.app_theme
  useEffect(() => {
    if (appTheme) applyTheme(appTheme)
  }, [appTheme])

  useEffect(() => {
    const onUnauthorized = () => setUser(null)
    window.addEventListener('ttr:unauthorized', onUnauthorized)
    return () => window.removeEventListener('ttr:unauthorized', onUnauthorized)
  }, [])

  const startSession = useCallback((data) => {
    storage.set(SESSION_KEY, '1')
    storage.remove(GUEST_KEY)
    setGuest(false)
    setUser(data.user)
  }, [])

  const login = useCallback(
    async (mail, password) => startSession((await api.post('/auth/login', { mail, password })).data),
    [startSession],
  )

  const register = useCallback(
    async (username, mail, password, role = 'user') => {
      startSession((await api.post('/auth/register', { username, mail, password, role })).data)
      api.post('/users/me/mail/code').catch(() => {}) // le code peut être redemandé depuis « Connexion et sécurité »
    },
    [startSession],
  )

  const logout = useCallback(() => {
    api.post('/auth/logout').catch(() => {}) // le serveur efface le cookie
    storage.remove(SESSION_KEY)
    setUser(null)
    setJustLoggedOut(true)
    setTimeout(() => setJustLoggedOut(false), 1000)
  }, [])

  // Invalide tous les jetons du compte (téléphone perdu, appareil partagé), puis déconnecte cet appareil
  const logoutEverywhere = useCallback(async () => {
    await api.post('/auth/logout-all')
    logout()
  }, [logout])

  const updateUser = useCallback((next) => setUser(next), [])

  // Recharge le profil (par exemple après un rattachement de resto, qui change user.restos)
  const refreshUser = useCallback(async () => {
    try {
      setUser((await api.get('/users/me')).data.user)
    } catch {
      /* on garde le profil déjà chargé */
    }
  }, [])

  const continueAsGuest = useCallback(() => {
    storage.set(GUEST_KEY, '1')
    setGuest(true)
  }, [])

  const value = useMemo(
    () => ({ user, loading, guest, justLoggedOut, login, register, logout, logoutEverywhere, updateUser, refreshUser, continueAsGuest }),
    [user, loading, guest, justLoggedOut, login, register, logout, logoutEverywhere, updateUser, refreshUser, continueAsGuest],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}