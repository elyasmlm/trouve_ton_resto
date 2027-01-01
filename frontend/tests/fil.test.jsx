import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import api from '../src/api/client.js'
import { AuthContext } from '../src/auth/AuthContext.js'
import { ListsContext } from '../src/lists/ListsContext.js'
import FeedReels from '../src/pages/FeedReels.jsx'

const resto = (id, extra) => ({ _id: id, name: `Resto ${id}`, verified: true, vegan: true, location: { city: 'Lyon' }, cuisines: [], photos: [], ...extra })
const feed = (items, extra) => ({
  user: { _id: 'u' }, diet: '', setDiet: vi.fn(), setFilter: vi.fn(), filterLabel: null, trending: null, geo: { status: 'idle', request: vi.fn() }, cuisineNames: {}, hidden: null,
  feed: { status: 'ok', items, page: 1, pages: 1 }, load: vi.fn(), loadMore: vi.fn(), loadingMore: false, hide: vi.fn(), removeAd: vi.fn(), onSeen: vi.fn(), ...extra,
})
const Where = () => <output>{useLocation().pathname + useLocation().search}</output>
const show = (f) =>
  render(
    <MemoryRouter>
      <AuthContext.Provider value={{ user: f.user }}>
        <ListsContext.Provider value={{ isSaved: () => false, keep: vi.fn(), openSheet: vi.fn() }}><FeedReels f={f} /><Where /></ListsContext.Provider>
      </AuthContext.Provider>
    </MemoryRouter>,
  )

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')) }
  localStorage.clear()
})
afterEach(cleanup)

it('range les actions rares dans « Plus », et marque toujours un resto sponsorisé', async () => {
  const f = feed([resto('a', { why: { type: 'friend', name: 'Inès' } }), resto('b', { ad: { token: 't', why: 'feed' }, why: { type: 'rated' } })])
  show(f)
  expect(screen.getByText('Inès a adoré')).toBeTruthy()
  expect(screen.getByText('Sponsorisé')).toBeTruthy()
  await userEvent.click(screen.getByLabelText('Plus d’options pour Resto a'))
  await userEvent.click(screen.getByText('Pas pour moi'))
  expect(f.hide).toHaveBeenCalledWith(f.feed.items[0])
  await userEvent.click(screen.getByLabelText('Plus d’options pour Resto b'))
  expect(screen.queryByText('Pas pour moi')).toBeNull()
  expect(screen.getByText('Masquer ce resto sponsorisé')).toBeTruthy()
  await userEvent.click(screen.getByText('Halal'))
  expect(f.setDiet).toHaveBeenCalledWith('halal')
})

it('montre les filtres actifs, et ne redemande pas la position après un refus', async () => {
  const f = feed([resto('a')], { diet: 'halal' })
  const { unmount } = show(f)
  await userEvent.click(screen.getByLabelText('Retirer le filtre Halal'))
  expect(f.setDiet).toHaveBeenCalledWith('halal')
  await userEvent.click(screen.getByLabelText('Fermer'))
  unmount()
  show(f)
  expect(screen.queryByText('Voir ce qui est près de moi')).toBeNull()
})

it('« Abonnements » montre les nouvelles des restos suivis', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: { more: false, items: [{ _id: 'p', type: 'dish', text: 'Un ramen arrive', likes: 2, created_at: new Date().toISOString(), resto: { _id: 'r', name: 'Sakura', city: 'Lyon', location: { city: 'Lyon' } } }] } })
  const put = vi.spyOn(api, 'put').mockResolvedValue({ data: { likes: 3, liked: true } })
  show(feed([resto('a')]))
  await userEvent.click(screen.getByRole('tab', { name: 'Abonnements' }))
  expect(await screen.findByText('Un ramen arrive')).toBeTruthy()
  expect(screen.getByText('Resto a').closest('[hidden]')).toBeTruthy()
  expect(document.querySelector('output').textContent).toBe('/?fil=abonnements')
  await userEvent.click(screen.getByLabelText('J’aime la nouvelle de Sakura'))
  expect(put).toHaveBeenCalledWith('/restos/r/posts/p/like')
  expect(await screen.findByText('3')).toBeTruthy()
  expect(screen.getByText('Tu es à jour')).toBeTruthy()
})
