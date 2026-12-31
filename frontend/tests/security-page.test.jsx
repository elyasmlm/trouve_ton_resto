import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import api from '../src/api/client.js'
import { AuthContext } from '../src/auth/AuthContext.js'
import Security from '../src/pages/Security.jsx'

afterEach(cleanup)
const show = (user, updateUser = vi.fn()) =>
  render(
    <MemoryRouter>
      <AuthContext.Provider value={{ user, updateUser, logoutEverywhere: vi.fn() }}>
        <Security />
      </AuthContext.Provider>
    </MemoryRouter>,
  )

it('confirme l’adresse mail avec le code reçu', async () => {
  const updateUser = vi.fn()
  const post = vi.spyOn(api, 'post').mockResolvedValueOnce({}).mockResolvedValueOnce({ data: { user: { mail_verified: true } } })
  show({ mail: 'lea@test.local', mail_verified: false }, updateUser)
  await userEvent.click(screen.getByRole('button', { name: 'Confirmer mon adresse' }))
  await userEvent.type(await screen.findByLabelText('Code reçu'), '123456')
  await userEvent.click(screen.getByRole('button', { name: 'Confirmer' }))
  expect(post).toHaveBeenLastCalledWith('/users/me/mail/confirm', { code: '123456' })
  expect(updateUser).toHaveBeenCalledWith({ mail_verified: true })
})

it('explique un mauvais mot de passe', async () => {
  vi.spyOn(api, 'put').mockRejectedValue({ response: { status: 403, data: { error: 'Wrong password' } } })
  show({ mail: 'lea@test.local', mail_verified: true })
  await userEvent.type(screen.getByLabelText('Mot de passe actuel'), 'faux')
  await userEvent.type(screen.getByLabelText('Nouveau mot de passe'), 'nouveau-mot-1')
  await userEvent.click(screen.getByRole('button', { name: 'Changer mon mot de passe' }))
  expect((await screen.findByRole('alert')).textContent).toBe('Ce mot de passe n’est pas le bon.')
})
