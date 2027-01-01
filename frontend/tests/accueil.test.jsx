import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import api from '../src/api/client.js'
import { AuthContext } from '../src/auth/AuthContext.js'
import Landing from '../src/pages/Landing.jsx'
import Register from '../src/pages/Register.jsx'

afterEach(cleanup)
const resto = (id, name) => ({ _id: id, name, is_open: true, open_change: { at: '23:00', days: 0 }, location: { city: 'Lyon' } })
const show = (ui = <Landing />, value = {}, entry = '/') => render(<MemoryRouter initialEntries={[entry]}><AuthContext.Provider value={{ user: null, ...value }}>{ui}</AuthContext.Provider></MemoryRouter>)

it('montre de vrais restos ouverts pour le plat choisi, sans répéter une enseigne', async () => {
  const get = vi.spyOn(api, 'get').mockImplementation(async (url, { params }) => ({
    data: params.q === 'sushi' ? { items: [resto('s', 'Sakura')], total: 486, open: 1 } : { items: [resto('a', 'Roma'), resto('b', 'Roma'), resto('c', 'Napoli'), resto('d', 'Bella')], total: params.open ? 851 : 1570 },
  }))
  show()
  expect(await screen.findByText(/Pizza : 851 restos ouverts/)).toBeTruthy()
  expect([...document.querySelectorAll('.hero__list b')].map((b) => b.textContent)).toEqual(['Roma', 'Napoli', 'Bella'])
  expect(screen.getByText(/Voir les 1\s570 restos de pizzas/).getAttribute('href')).toBe('/recherche?q=pizza')
  await userEvent.click(screen.getByRole('button', { name: 'Sushi' }))
  expect((await screen.findByText('Sakura')).closest('a').getAttribute('href')).toBe('/restos/s')
  const before = get.mock.calls.length
  await userEvent.click(screen.getByRole('button', { name: 'Pizza' })) // déjà vu : pas de nouvelle demande
  expect(screen.getByText('Napoli')).toBeTruthy()
  expect(get.mock.calls.length).toBe(before)
})

it('la boussole tourne toujours du côté le plus court', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: { items: [], total: 0 } })
  show()
  const needle = () => document.querySelector('.c3d').style.getPropertyValue('--needle')
  expect(needle()).toBe('0deg')
  await userEvent.click(screen.getByRole('button', { name: 'Brunch' }))
  expect(needle()).toBe('-45deg')
  await userEvent.click(screen.getByRole('button', { name: 'Ramen' }))
  expect(needle()).toBe('45deg')
})

it('reste utile si les restos ne chargent pas, et passe en invité en ouvrant la recherche', async () => {
  vi.spyOn(api, 'get').mockRejectedValue(new Error('hors ligne'))
  const continueAsGuest = vi.fn()
  show(<Landing />, { continueAsGuest })
  expect(await screen.findByText('Les restos n’ont pas pu charger.')).toBeTruthy()
  await userEvent.click(screen.getByText('Voir la carte'))
  expect(continueAsGuest).toHaveBeenCalled()
})

it('« Inscrire mon resto » ouvre l’inscription côté restaurateur', () => {
  show(<Register />, {}, { pathname: '/inscription', state: { role: 'restaurateur' } })
  expect(screen.getByRole('tab', { name: 'Restaurateur' }).getAttribute('aria-selected')).toBe('true')
})
