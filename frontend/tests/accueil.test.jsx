import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import api from '../src/api/client.js'
import { AuthContext } from '../src/auth/AuthContext.js'
import Landing from '../src/pages/Landing.jsx'
import Register from '../src/pages/Register.jsx'
import { center, createWorld, place, rain, step, toss } from '../src/utils/toss.js'

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('matchMedia', (query) => ({ matches: query.includes('reduced-motion'), addEventListener() {}, removeEventListener() {} })) // sans animation : pas d'attente
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
const resto = (id, name) => ({ _id: id, name, is_open: true, open_change: { at: '23:00', days: 0 }, location: { city: 'Lyon' } })
const show = (ui = <Landing />, value = {}, entry = '/') => render(<MemoryRouter initialEntries={[entry]}><AuthContext.Provider value={{ user: null, ...value }}>{ui}</AuthContext.Provider></MemoryRouter>)
const names = () => [...document.querySelectorAll('.served li b')].map((b) => b.textContent)

it('nourrir la boussole montre de vrais restos ouverts, sans répéter une enseigne', async () => {
  const get = vi.spyOn(api, 'get').mockImplementation(async (url, { params }) => ({
    data: params.q === 'sushi' ? { items: [resto('s', 'Sakura')], total: 486, open: 1 } : { items: [resto('a', 'Roma'), resto('b', 'Roma'), resto('c', 'Napoli'), resto('d', 'Bella')], total: params.open ? 851 : 1570 },
  }))
  show()
  expect(get).not.toHaveBeenCalled() // rien n'est demandé tant que personne n'a choisi
  await userEvent.click(screen.getByRole('button', { name: 'Pizza' }))
  expect(await screen.findByText(/^851 restos ouverts en ce moment/)).toBeTruthy()
  expect(names()).toEqual(['Roma', 'Napoli', 'Bella'])
  expect(screen.getByText(/Voir les 1\s570 restos de pizzas/).getAttribute('href')).toBe('/recherche?q=pizza')
  await userEvent.click(screen.getByText('J’ai encore faim'))
  await userEvent.click(screen.getByRole('button', { name: 'Sushi' }))
  expect((await screen.findByText('Sakura')).closest('a').getAttribute('href')).toBe('/restos/s')
  const before = get.mock.calls.length
  await userEvent.click(screen.getByText('J’ai encore faim'))
  await userEvent.click(screen.getByRole('button', { name: 'Pizza' })) // déjà vu : pas de nouvelle demande
  expect(await screen.findByText('Napoli')).toBeTruthy()
  expect(get.mock.calls.length).toBe(before)
})

it('chaque plat est un vrai bouton, atteignable au clavier, présent une seule fois', () => {
  show()
  const dishes = screen.getAllByRole('button').filter((b) => b.classList.contains('dish')).map((b) => b.textContent)
  expect(dishes).toContain('Couscous')
  expect(new Set(dishes).size).toBe(dishes.length)
  expect(dishes.length).toBeGreaterThan(10)
})

it('reste utile si les restos ne chargent pas, et passe en invité en ouvrant la recherche', async () => {
  vi.spyOn(api, 'get').mockRejectedValue(new Error('hors ligne'))
  const continueAsGuest = vi.fn()
  show(<Landing />, { continueAsGuest })
  await userEvent.click(screen.getByRole('button', { name: 'Kebab' }))
  expect(await screen.findByText('Les restos n’ont pas pu charger.')).toBeTruthy()
  await userEvent.click(screen.getByText('Voir la carte'))
  expect(continueAsGuest).toHaveBeenCalled()
})

it('« Inscrire mon resto » ouvre l’inscription côté restaurateur', () => {
  show(<Register />, {}, { pathname: '/inscription', state: { role: 'restaurateur' } })
  expect(screen.getByRole('tab', { name: 'Restaurateur' }).getAttribute('aria-selected')).toBe('true')
})

const run = (world, seconds) => {
  for (let t = 0; t < seconds; t += 1 / 120) {
    const eaten = step(world, 1 / 120)
    if (eaten) return eaten
  }
  return null
}

it('les mots tombent, s’empilent sans sortir de l’écran et finissent par se poser', () => {
  const [width, height, hole] = [1265, 645, { x: 632, y: 573, r: 258 }]
  const words = [5, 8, 5, 5, 6, 6, 5, 5, 7, 5, 6, 3, 9, 3, 4, 4].map((letters) => ({ r: 23, len: letters * 36 - 30 }))
  const world = createWorld({ width, height, hole, bodies: rain({ width, words }) })
  expect(run(world, 15)).toBeNull() // un mot qui tombe tout seul n'est jamais avalé
  expect(world.calm).toBeGreaterThan(0.5)
  for (const { a, b } of world.bodies) {
    for (const p of [a, b]) {
      expect(p.x).toBeGreaterThan(15)
      expect(p.x).toBeLessThan(width - 15)
      expect(p.y).toBeLessThan(height - 15)
      expect(Math.hypot(p.x - hole.x, p.y - hole.y)).toBeGreaterThan(hole.r)
    }
  }
})

it('un mot lancé vers la boussole est avalé, un mot lancé ailleurs retombe', () => {
  const start = () => createWorld({ width: 1265, height: 645, hole: { x: 632, y: 573, r: 258 }, bodies: [place({ r: 23, len: 150 }, 160, 600, 0)] })
  const good = start()
  toss(good.bodies[0], 1100, -900, 1 / 120)
  expect(run(good, 3)).toBe(good.bodies[0])
  const bad = start()
  toss(bad.bodies[0], -600, -300, 1 / 120)
  expect(run(bad, 3)).toBeNull()
  expect(center(bad.bodies[0]).y).toBeGreaterThan(560)
})
