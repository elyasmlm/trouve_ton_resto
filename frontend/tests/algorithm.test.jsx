import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import api from '../src/api/client.js'
import { AuthContext } from '../src/auth/AuthContext.js'
import { ListsContext } from '../src/lists/ListsContext.js'
import Feed from '../src/pages/Feed.jsx'
import Tastes from '../src/pages/Tastes.jsx'
import { whyText } from '../src/utils/why.js'

const user = { _id: 'u', username: 'lea', preferences: { cuisines: ['c1'] } }
const resto = (id, name, why) => ({ _id: id, name, why, cuisines: ['c1'], location: { street: '1 rue A', zip: '75001', city: 'Paris' }, verified: true })
const wrap = (page) =>
  render(
    <MemoryRouter>
      <AuthContext.Provider value={{ user, updateUser: vi.fn() }}>
        <ListsContext.Provider value={{ lists: [], status: 'ok', isSaved: () => false, openSheet: vi.fn() }}>{page}</ListsContext.Provider>
      </AuthContext.Provider>
    </MemoryRouter>,
  )

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  localStorage.clear()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('explique pourquoi un resto est là', () => {
  expect(whyText({ type: 'liked', name: 'Chez Aiko' })).toBe('Dans le style de Chez Aiko')
  expect(whyText({ type: 'inconnu' })).toBe('')
  expect(whyText(undefined)).toBe('')
})

it('« Pas pour moi » retire le resto du fil, et l’annulation le remet à sa place', async () => {
  const get = vi.spyOn(api, 'get').mockImplementation((url) =>
    Promise.resolve({
      data: {
        '/feed': { items: [resto('a', 'Roma', { type: 'taste', name: 'Italienne' }), resto('b', 'Napoli')], pages: 1, total: 2, feed: 't' },
        '/cuisines': { items: [{ _id: 'c1', cuisine_name: 'Italienne' }] },
        '/trends': { tags: [], cuisines: [{ _id: 'c1', name: 'Italienne', count: 2, rising: true }], restos: [] },
      }[url],
    }),
  )
  const put = vi.spyOn(api, 'put').mockResolvedValue({})
  const del = vi.spyOn(api, 'delete').mockResolvedValue({})
  wrap(<Feed />)
  expect(await screen.findByText('Dans tes goûts : Italienne')).toBeTruthy()
  expect(screen.getAllByRole('img', { name: 'en hausse' }).length).toBeGreaterThan(0)

  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')) }
  await userEvent.click(screen.getByLabelText('Plus d’options pour Roma'))
  await userEvent.click(screen.getByRole('button', { name: 'Pas pour moi' }))
  expect(put).toHaveBeenCalledWith('/feed/hidden/restos/a')
  expect(screen.queryByText('Roma')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Annuler' }))
  expect(del).toHaveBeenCalledWith('/feed/hidden/restos/a')
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent).filter((t) => ['Roma', 'Napoli'].includes(t))).toEqual(['Roma', 'Napoli'])

  // le filtre halal reste sur l'appareil et part avec la demande suivante
  await userEvent.click(screen.getByRole('button', { name: 'Halal' }))
  await waitFor(() => expect(get.mock.calls.at(-1)[1].params).toMatchObject({ halal: true }))
  expect(localStorage.getItem('ttr_feed_diet')).toBe('halal')
})

it('montre ce que le fil a compris, et permet de le corriger ou de le couper', async () => {
  const data = { learning: true, actions: 3, cuisines: [{ ref: 'c1', name: 'Italienne', level: 0.8, source: 'liked', from: 'Roma' }], tags: [], prices: [], avoided: [{ ref: 'c2', name: 'Turque', what: 'cuisines' }], hidden: [] }
  vi.spyOn(api, 'get').mockResolvedValue({ data })
  const put = vi.spyOn(api, 'put').mockResolvedValue({ data: { user } })
  const del = vi.spyOn(api, 'delete').mockResolvedValue({})
  wrap(<Tastes />)
  expect(await screen.findByText('Grâce à Roma')).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: 'Moins de Italienne' }))
  expect(put).toHaveBeenCalledWith('/feed/hidden/cuisines/c1')
  await userEvent.click(screen.getByRole('button', { name: 'Remettre Turque' }))
  expect(del).toHaveBeenCalledWith('/feed/hidden/cuisines/c2')
  await userEvent.click(screen.getByRole('checkbox', { name: /Apprendre/ }))
  expect(put).toHaveBeenCalledWith('/feed/learning', { enabled: false })
})
