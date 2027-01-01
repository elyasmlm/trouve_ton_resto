import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import SearchList from '../src/components/SearchList.jsx'
import { readFilters, writeFilters } from '../src/utils/searchParams.js'

afterEach(cleanup)
const resto = { _id: 'r', name: 'Chez Sam', is_open: false, open_change: { at: '19:00', days: 0 }, rating_avg: 4.4, price_range: '€€', vegan: true, cuisines: ['c'], location: { city: 'Lyon' } }
const show = (results, props) => render(<MemoryRouter><SearchList results={{ items: [], total: 0, page: 1, pages: 1, ...results }} cuisineNames={{ c: 'Libanaise' }} {...props} /></MemoryRouter>)

it('montre chaque resto en une ligne, avec son état et sa ville tant qu’on ne sait pas où l’on est', () => {
  show({ status: 'ok', items: [resto], total: 1 }, { zoned: true })
  expect(screen.getByText('1 resto dans cette zone')).toBeTruthy()
  const row = screen.getByRole('link')
  expect(row.getAttribute('href')).toBe('/restos/r')
  for (const text of ['Chez Sam', 'Fermé, ouvre à 19:00', 'Libanaise · €€ · Option végé', 'Lyon']) expect(row.textContent).toContain(text)
})

it('propose de chercher partout ou de tout remettre quand il n’y a rien', async () => {
  const [onEverywhere, onClear] = [vi.fn(), vi.fn()]
  show({ status: 'ok' }, { zoned: true, filtered: true, onEverywhere, onClear })
  await userEvent.click(screen.getByText('Chercher partout'))
  await userEvent.click(screen.getByText('Tout remettre'))
  expect([onEverywhere.mock.calls.length, onClear.mock.calls.length]).toEqual([1, 1])
})

it('garde les filtres dans l’adresse, et accepte les anciens liens', () => {
  const filters = readFilters(new URLSearchParams('q=pizza&view=map&price=1&halal=1'))
  expect(filters).toMatchObject({ q: 'pizza', price: ['1'], halal: true })
  expect(String(writeFilters(filters))).toBe('q=pizza&price=1&halal=1')
})
