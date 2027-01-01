import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import api from '../src/api/client.js'
import FindQueue from '../src/components/FindQueue.jsx'

afterEach(cleanup)
const find = { _id: 'f1', name: 'Chez Sam', street: 'Centre des Lilas', zip: '75011', doubts: ['adresse introuvable ou sans numéro'], by: 'bonnes.adresses', url: 'https://www.tiktok.com/@bonnes.adresses/video/1' }

it('corrige l’adresse avant d’ajouter, et garde la ligne si elle est refusée', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: { items: [find], total: 1 } })
  const post = vi.spyOn(api, 'post').mockRejectedValueOnce({ response: { data: { error: 'This address was not found' } } }).mockResolvedValue({ data: { resto: { _id: 'r1', name: 'Chez Sam' } } })
  const onChange = vi.fn()
  render(<MemoryRouter><FindQueue onChange={onChange} /></MemoryRouter>)
  expect(await screen.findByText(/adresse introuvable/)).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: 'Ajouter au site' }))
  expect((await screen.findByRole('alert')).textContent).toMatch(/Adresse introuvable/)
  await userEvent.clear(screen.getByLabelText('Rue'))
  await userEvent.type(screen.getByLabelText('Rue'), '12 rue des Lilas')
  await userEvent.click(screen.getByRole('button', { name: 'Ajouter au site' }))
  expect(post).toHaveBeenLastCalledWith('/admin/finds/f1/add', { name: 'Chez Sam', street: '12 rue des Lilas', zip: '75011', halal_note: '' })
  expect((await screen.findByRole('link', { name: 'Chez Sam' })).getAttribute('href')).toBe('/restos/r1')
  expect(onChange).toHaveBeenCalledTimes(1)
})
