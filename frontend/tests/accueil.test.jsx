import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import api from '../src/api/client.js'
import { AuthContext } from '../src/auth/AuthContext.js'
import Landing from '../src/pages/Landing.jsx'
import Register from '../src/pages/Register.jsx'
import { createWorld, rain, step, toss } from '../src/utils/toss.js'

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
  const dishes = screen.getAllByRole('button').filter((b) => b.classList.contains('dish')).map((b) => b.getAttribute('aria-label'))
  expect(dishes).toContain('Couscous')
  expect(new Set(dishes).size).toBe(dishes.length)
  expect(dishes.length).toBeGreaterThan(9)
})

it('le ruban de la boussole annonce le plat visé', async () => {
  show()
  const texts = () => [...document.querySelectorAll('.stage__compass text')].map((t) => t.textContent)
  expect(texts().slice(0, 4).join('')).toBe('TTR!')
  const ribbon = () => texts().at(-1)
  expect(ribbon()).toBe('Lance un plat')
  await userEvent.hover(screen.getByRole('button', { name: 'Tajine' }))
  expect(ribbon()).toBe('Tajine')
  await userEvent.unhover(screen.getByRole('button', { name: 'Tajine' }))
  expect(ribbon()).toBe('Lance un plat')
  await userEvent.tab()
  await userEvent.tab()
  expect(ribbon()).not.toBe('Lance un plat')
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

it('les plats tombent, s’empilent dans l’écran et finissent par se poser', () => {
  const [width, height] = [1200, 650]
  const world = createWorld({ width, height, hole: { x: 600, y: 440, r: 190 }, bodies: rain({ width, sizes: Array(20).fill(52) }) })
  expect(run(world, 12)).toBeNull() // un plat qui tombe tout seul n'est jamais avalé
  expect(world.calm).toBeGreaterThan(0.5)
  for (const b of world.bodies) {
    expect(b.x).toBeGreaterThan(50)
    expect(b.x).toBeLessThan(width - 50)
    expect(b.y).toBeLessThan(height - 48)
    expect(Math.hypot(b.x - 600, b.y - 440)).toBeGreaterThan(235)
  }
})

it('un plat lancé vers la boussole est avalé, un plat lancé ailleurs retombe', () => {
  const start = () => createWorld({ width: 1200, height: 650, hole: { x: 600, y: 440, r: 190 }, bodies: [{ x: 200, y: 590, r: 50, vx: 0, vy: 0, a: 0, w: 0 }] })
  const good = start()
  toss(good.bodies[0], 1100, -900)
  expect(run(good, 3)).toBe(good.bodies[0])
  const bad = start()
  toss(bad.bodies[0], -600, -300)
  expect(run(bad, 3)).toBeNull()
})
