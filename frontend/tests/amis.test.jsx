import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import api from '../src/api/client.js'
import { AuthContext } from '../src/auth/AuthContext.js'
import { ListsContext } from '../src/lists/ListsContext.js'
import Account from '../src/pages/Account.jsx'
import Friends from '../src/pages/Friends.jsx'
import Settings from '../src/pages/Settings.jsx'

afterEach(cleanup)
const user = { _id: 'u', username: 'lea', role: 'user', mail_verified: true }
const lists = [{ _id: 'w', type: 'wishlist', name: 'Ma wishlist', count: 1, restos: ['r'] }, { _id: 'b', type: 'custom', name: 'Brunchs', count: 0, restos: [] }]
const wrap = (ui, value = {}) =>
  render(<MemoryRouter><AuthContext.Provider value={{ user, ...value }}><ListsContext.Provider value={{ lists, status: 'ok' }}>{ui}</ListsContext.Provider></AuthContext.Provider></MemoryRouter>)
const answers = (map) => vi.spyOn(api, 'get').mockImplementation(async (url) => ({ data: map[url] || { items: [] } }))

it('on vote d’un toucher depuis Amis, sans que les propositions changent de place', async () => {
  const choice = (id, name, yes, mine) => ({ _id: id, mine, resto: { _id: id, name, cuisines: [] }, votes: { yes, maybe: [], no: [] } })
  const outing = (a, b) => ({ _id: 'o', title: '', choices: [a, b], group: { _id: 'g', name: 'Les affamés' } })
  answers({ '/groups/outings/votes': { items: [outing(choice('a', 'Chez Nour', ['x']), choice('b', 'Sakura', []))] } })
  const put = vi.spyOn(api, 'put').mockResolvedValue({ data: { outing: outing(choice('b', 'Sakura', ['u', 'y'], 'yes'), choice('a', 'Chez Nour', ['x'])) } })
  wrap(<Friends />)
  await userEvent.click(await screen.findByText('Sakura'))
  expect(put).toHaveBeenCalledWith('/groups/g/outings/o/choices/b/vote', { vote: 'yes' })
  const options = [...document.querySelectorAll('.vote__option')]
  expect(options.map((o) => o.textContent)).toEqual(['Chez Nour1 voix', 'Sakura2 voix'])
  expect(options[1].getAttribute('aria-pressed')).toBe('true')
})

it('Amis ne parle que des amis : pas de nouvelles des restos', async () => {
  answers({ '/activity': { items: [{ _id: 'x', type: 'review', rating: 5, note: 'Le fatteh !', at: new Date().toISOString(), member: { username: 'Inès', badges: [] }, resto: { _id: 'r', name: 'Chez Nour' } }] } })
  wrap(<Friends />)
  expect((await screen.findByText(/a adoré Chez Nour/)).closest('a').getAttribute('href')).toBe('/restos/r')
  expect(screen.queryByText(/vie des restos/i)).toBeNull()
})

it('Moi montre les restos gardés, liste par liste', async () => {
  const get = answers({ '/lists/w': { restos: [{ _id: 'r', name: 'Chez Sam', location: { city: 'Lyon' } }] }, '/lists/b': { restos: [] } })
  wrap(<Account />)
  expect((await screen.findByText('Chez Sam')).closest('a').getAttribute('href')).toBe('/restos/r')
  await userEvent.click(screen.getByText('Brunchs'))
  expect(await screen.findByText('Rien ici pour l’instant')).toBeTruthy()
  expect(get.mock.calls.filter(([url]) => url.startsWith('/lists/')).map(([url]) => url)).toEqual(['/lists/w', '/lists/b'])
})

it('Réglages : chaque chose une seule fois, et l’espace admin pour l’équipe seulement', () => {
  const { unmount } = wrap(<Settings />)
  const links = screen.getAllByRole('link').map((a) => a.getAttribute('href'))
  expect(new Set(links).size).toBe(links.length)
  expect(links).not.toContain('/admin')
  unmount()
  wrap(<Settings />, { user: { ...user, role: 'admin' } })
  expect(screen.getByText('Espace admin')).toBeTruthy()
  expect(screen.queryByText('J’ai un restaurant')).toBeNull()
})
