import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import api from '../src/api/client.js'
import AuthProvider from '../src/auth/AuthProvider.jsx'
import { useAuth } from '../src/auth/useAuth.js'

function Who() {
  const { user, loading } = useAuth()
  return <p>{loading ? 'chargement' : user ? user.username : 'invité'}</p>
}
const start = () => render(<AuthProvider><Who /></AuthProvider>)

beforeEach(() => localStorage.clear())
afterEach(cleanup)

it('n’interroge pas le serveur pour un invité', () => {
  const get = vi.spyOn(api, 'get')
  start()
  expect(screen.getByText('invité')).toBeTruthy()
  expect(get).not.toHaveBeenCalled()
})

it('échange l’ancien jeton contre un cookie, puis l’efface du navigateur', async () => {
  localStorage.setItem('ttr_token', 'ancien')
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { user: { username: 'lea' } } })
  start()
  await screen.findByText('lea')
  expect(post.mock.calls[0][0]).toBe('/auth/session')
  expect(post.mock.calls[0][2].headers.Authorization).toBe('Bearer ancien')
  expect(localStorage.getItem('ttr_token')).toBeNull()
})

it('oublie une session expirée, mais pas quand le serveur est injoignable', async () => {
  localStorage.setItem('ttr_session', '1')
  const get = vi.spyOn(api, 'get').mockRejectedValue(new Error('réseau'))
  start()
  await screen.findByText('invité')
  expect(localStorage.getItem('ttr_session')).toBe('1')
  cleanup()
  get.mockRejectedValue({ response: { status: 401 } })
  start()
  await waitFor(() => expect(localStorage.getItem('ttr_session')).toBeNull())
})
