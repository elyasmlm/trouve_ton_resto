import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import api from '../src/api/client.js'
import { AuthContext } from '../src/auth/AuthContext.js'
import { ListsContext } from '../src/lists/ListsContext.js'
import RestoDetail from '../src/pages/RestoDetail.jsx'
import { dishOf } from '../src/utils/dish.js'
import { openText } from '../src/utils/hours.js'
import { walkText, wayTo } from '../src/utils/way.js'

afterEach(cleanup)

it('dit jusqu’à quand c’est ouvert, ou quand ça rouvre', () => {
  const thursday = new Date('2027-01-07T12:00:00')
  expect(openText({ is_open: true, open_change: { at: '23:00', days: 0 } })).toBe('Ouvert jusqu’à 23:00')
  expect(openText({ is_open: false, open_change: { at: '19:00', days: 0 } })).toBe('Fermé, ouvre à 19:00')
  expect(openText({ is_open: false, open_change: { at: '12:00', days: 1 } })).toBe('Fermé, ouvre demain à 12:00')
  expect(openText({ is_open: false, open_change: { at: '12:00', days: 3 } }, thursday)).toBe('Fermé, ouvre dimanche à 12:00')
  expect([openText({ is_open: true }), openText({ is_open: null })]).toEqual(['Ouvert', ''])
})

it('pointe vers le resto et donne le temps de marche', () => {
  const at = (lng, lat) => ({ geo: { coordinates: [lng, lat] } })
  const here = { lat: 48.86, lng: 2.35 }
  expect(wayTo(here, at(2.35, 48.87)).bearing).toBe(0)
  expect(wayTo(here, at(2.36, 48.86)).bearing).toBe(90)
  expect([walkText(wayTo(here, at(2.35, 48.87)).meters), walkText(9000), wayTo(null, at(2, 48))]).toEqual(['17 min à pied', null, null])
})

it('choisit le dessin d’après le nom, la cuisine, puis les mots-clés', () => {
  expect([dishOf({ name: 'Pizza Momo' }, ['Italienne']), dishOf({ tags: ['pizza'] }, ['Française', 'Italienne']), dishOf({ name: 'X', tags: ['pizza'] }), dishOf({}, ['Algérienne']), dishOf({ name: 'Café de la Gare' }, ['Française'])]).toEqual(['pizza', 'pasta', 'pizza', 'tajine', 'plate'])
})

it('ouvre les avis dans la fiche, garde le resto en un toucher et montre l’avis d’un ami', async () => {
  const keep = vi.fn()
  const resto = { _id: 'r', name: 'Chez Sam', verified: true, is_open: true, open_change: { at: '23:00', days: 0 }, cuisines: [{ cuisine_name: 'Libanaise' }], location: { street: '1 rue A', zip: '75001', city: 'Paris' }, phone_numbers: ['0102030405'], community: {}, friend_review: { user: { username: 'Inès', badges: [] }, comment: 'Le fatteh !' } }
  vi.spyOn(api, 'get').mockImplementation(async (url) => ({ data: url === '/restos/r' ? { resto } : url.endsWith('/mine') ? { review: null } : { items: [], total: 0, pages: 1 } }))
  vi.spyOn(api, 'post').mockResolvedValue({ data: {} })
  window.HTMLElement.prototype.scrollTo = vi.fn()
  render(
    <MemoryRouter initialEntries={['/restos/r']}>
      <AuthContext.Provider value={{ user: { _id: 'u', username: 'lea', role: 'user' } }}>
        <ListsContext.Provider value={{ isSaved: () => false, keep, openSheet: vi.fn() }}>
          <Routes><Route path="/restos/:id" element={<RestoDetail />} /></Routes>
        </ListsContext.Provider>
      </AuthContext.Provider>
    </MemoryRouter>,
  )
  expect(await screen.findByText('Ouvert jusqu’à 23:00')).toBeTruthy()
  expect(screen.getByText(/Le fatteh/)).toBeTruthy()
  await userEvent.click(screen.getByLabelText('Garder Chez Sam'))
  expect(keep).toHaveBeenCalledWith(resto)
  await userEvent.click(screen.getByText('Donner le premier avis'))
  expect(screen.getByText('Ton commentaire (facultatif)')).toBeTruthy()
  expect(screen.getByText('Y aller').closest('[hidden]')).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: 'Chez Sam' }))
  expect(screen.getByText('Y aller').closest('[hidden]')).toBeNull()
})
