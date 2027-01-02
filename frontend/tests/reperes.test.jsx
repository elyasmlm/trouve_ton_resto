import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import api from '../src/api/client.js'
import FindQueue from '../src/components/FindQueue.jsx'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})
const find = (n, extra) => ({ _id: `f${n}`, name: `Resto ${n}`, street: `${n} rue des Lilas`, zip: '75011', city: 'Paris', doubts: ['peut-être fermé'], by: 'bonnes.adresses', url: 'https://www.tiktok.com/@bonnes.adresses/video/1', ...extra })
const reply = (items, extra) => ({ data: { items, total: items.length, reasons: { closed: items.length, address: 1 }, accounts: [{ by: 'bonnes.adresses', n: items.length }], ...extra } })
const show = (onChange = vi.fn()) => render(<MemoryRouter><FindQueue onChange={onChange} /></MemoryRouter>)

it('une adresse introuvable se corrige d’abord, et la ligne reste si elle est refusée', async () => {
  vi.spyOn(api, 'get').mockResolvedValue(reply([find(1, { street: 'Centre des Lilas', doubts: ['adresse introuvable ou sans numéro'] })]))
  const post = vi.spyOn(api, 'post').mockRejectedValueOnce({ response: { data: { error: 'This address was not found' } } }).mockResolvedValue({ data: { resto: { _id: 'r1', name: 'Resto 1' } } })
  const onChange = vi.fn()
  show(onChange)
  expect(await screen.findByText(/adresse introuvable/)).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Ajouter' })).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Corriger' }))
  await userEvent.click(screen.getByRole('button', { name: 'Ajouter' }))
  expect((await screen.findByRole('alert')).textContent).toMatch(/Adresse introuvable/)
  await userEvent.clear(screen.getByLabelText('Rue'))
  await userEvent.type(screen.getByLabelText('Rue'), '12 rue des Lilas')
  await userEvent.click(screen.getByRole('button', { name: 'Ajouter' }))
  expect(post).toHaveBeenLastCalledWith('/admin/finds/f1/add', { name: 'Resto 1', street: '12 rue des Lilas', zip: '75011', halal_note: '' })
  expect((await screen.findByRole('link', { name: 'Resto 1' })).getAttribute('href')).toBe('/restos/r1')
  expect(onChange).toHaveBeenCalledTimes(1)
})

it('écarte plusieurs restos d’un coup, et peut revenir en arrière', async () => {
  const items = [find(1), find(2), find(3)]
  const get = vi.spyOn(api, 'get').mockResolvedValueOnce(reply(items)).mockResolvedValue(reply([items[2]]))
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { moved: 2 } })
  show()
  await userEvent.click(await screen.findByLabelText('Resto 1'))
  await userEvent.click(screen.getByLabelText('Resto 2'))
  await userEvent.click(within(screen.getByRole('region', { name: 'Restos choisis' })).getByRole('button', { name: 'Écarter' }))
  expect(post).toHaveBeenCalledWith('/admin/finds/dismiss', { ids: ['f1', 'f2'] })
  await waitFor(() => expect(screen.queryByText('Resto 1')).toBeNull())
  expect(screen.getByText('Resto 3')).toBeTruthy()
  get.mockResolvedValue(reply(items))
  await userEvent.click(within(screen.getByRole('status')).getByRole('button', { name: 'Annuler' }))
  expect(post).toHaveBeenLastCalledWith('/admin/finds/restore', { ids: ['f1', 'f2'] })
  expect(await screen.findByText('Resto 1')).toBeTruthy()
})

it('filtre par raison et par compte, et cherche le resto sur Maps', async () => {
  const get = vi.spyOn(api, 'get').mockResolvedValue(reply([find(1)]))
  show()
  const maps = await screen.findByRole('link', { name: 'Chercher sur Maps' })
  expect(new URL(maps.href).searchParams.get('query')).toBe('Resto 1 1 rue des Lilas 75011 Paris')
  await userEvent.click(screen.getByLabelText('Resto 1'))
  await userEvent.click(screen.getByRole('button', { name: /Peut-être fermé/ }))
  expect(get.mock.calls.at(-1)[1].params).toMatchObject({ reason: 'closed' })
  expect(screen.queryByRole('region', { name: 'Restos choisis' })).toBeNull() // un choix invisible ne part pas avec le reste
  await userEvent.selectOptions(screen.getByLabelText('Compte'), 'bonnes.adresses')
  expect(get.mock.calls.at(-1)[1].params).toMatchObject({ reason: 'closed', by: 'bonnes.adresses' })
})
