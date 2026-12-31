import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import api from '../src/api/client.js'
import { AuthContext } from '../src/auth/AuthContext.js'
import RestoCard from '../src/components/RestoCard.jsx'
import { ListsContext } from '../src/lists/ListsContext.js'
import Sponsor from '../src/pages/Sponsor.jsx'
import { adParams, withAd } from '../src/utils/ads.js'

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})
const resto = (id) => ({ _id: id, name: `Resto ${id}`, location: { street: '1 rue A', zip: '75001', city: 'Paris' }, verified: true })
const ad = { ...resto('x'), ad: { token: 'jeton', at: 3, why: 'search' } }
const card = (r, props) =>
  render(
    <MemoryRouter>
      <AuthContext.Provider value={{ user: null }}>
        <ListsContext.Provider value={{ isSaved: () => false, openSheet: vi.fn() }}><RestoCard resto={r} {...props} /></ListsContext.Provider>
      </AuthContext.Provider>
    </MemoryRouter>,
  )

it('place le resto sponsorisé en quatrième, sans doublon', () => {
  const items = ['a', 'b', 'x', 'c', 'd'].map(resto)
  expect(withAd(items, ad).map((r) => r._id)).toEqual(['a', 'b', 'c', 'x', 'd'])
  expect(withAd(items, undefined)).toBe(items)
})

it('dit toujours qu’il est sponsorisé et pourquoi, et se masque sans compte', async () => {
  const onAdHidden = vi.fn()
  card(ad, { onAdHidden })
  expect(screen.getByText('Sponsorisé')).toBeTruthy()
  expect(screen.getByText(/Le restaurant paie pour cette place/)).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: 'Masquer ce resto sponsorisé', hidden: true }))
  expect(onAdHidden).toHaveBeenCalledWith(ad)
  expect(adParams()).toEqual({ ads_hidden: 'x' })
})

it('compte une ouverture depuis la mise en avant, jamais depuis un resto normal', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({})
  const { unmount } = card(ad)
  await userEvent.click(screen.getByRole('link', { name: 'Resto x' }))
  expect(post).toHaveBeenCalledWith('/ads/open', { token: 'jeton' }, expect.anything())
  unmount()
  post.mockClear()
  card(resto('a'))
  expect(screen.queryByText('Sponsorisé')).toBeNull()
  await userEvent.click(screen.getByRole('link', { name: 'Resto a' }))
  expect(post).not.toHaveBeenCalled()
})

it('demande une mise en avant sans rien faire payer', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: { resto: { _id: 'r', name: 'Chez Sam' }, items: [], packs: [500, 1500, 5000], ready: { verified: true, cuisines: true, rated: false } } })
  const post = vi.spyOn(api, 'post').mockResolvedValue({})
  render(<MemoryRouter initialEntries={['/mes-restos/r/mise-en-avant']}><Routes><Route path="/mes-restos/:id/mise-en-avant" element={<Sponsor />} /></Routes></MemoryRouter>)
  expect(await screen.findByText(/tu ne paies rien ici/)).toBeTruthy()
  expect(screen.getByText(/seulement dans les recherches/)).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: '500 vues utiles' }))
  await userEvent.click(screen.getByRole('button', { name: 'Envoyer ma demande' }))
  expect(post).toHaveBeenCalledWith('/campaigns', { resto: 'r', views: 500 })
})
