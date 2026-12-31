import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import api from '../src/api/client.js'
import { AuthContext } from '../src/auth/AuthContext.js'
import Advice from '../src/components/Advice.jsx'
import PhotosSheet from '../src/components/PhotosSheet.jsx'

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function open() { this.open = true }
  HTMLDialogElement.prototype.close = function close() { this.open = false }
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})
const tip = (key, level) => ({ key, level, title: `Conseil ${key}`, text: 'Pourquoi', action: { label: `Agir ${key}`, to: `/${key}` } })

it('montre quatre conseils, replie les autres et sépare ce qui marche', () => {
  render(<MemoryRouter><Advice items={[tip('a', 'high'), tip('b', 'medium'), tip('c', 'medium'), tip('d', 'low'), tip('e', 'low'), tip('f', 'low'), tip('g', 'good')]} /></MemoryRouter>)
  expect(screen.getByText('2 autres conseils')).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Ce qui marche' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Agir a' }).getAttribute('href')).toBe('/a')
  expect(screen.getAllByText('À faire vite')).toHaveLength(1)
})

it('dit quand il n’y a rien à corriger', () => {
  render(<MemoryRouter><Advice items={[]} /></MemoryRouter>)
  expect(screen.getByText(/Rien à corriger/)).toBeTruthy()
})

it('laisse un membre retirer ses photos seulement, et le restaurateur toutes', async () => {
  const photos = [{ _id: 'p1', url: '/uploads/1.webp', user: { _id: 'u' } }, { _id: 'p2', url: '/uploads/2.webp', user: { _id: 'x' } }]
  const show = (user, onChange = vi.fn()) => render(<AuthContext.Provider value={{ user }}><PhotosSheet resto={{ _id: 'r', name: 'Chez Sam' }} photos={photos} onChange={onChange} onClose={vi.fn()} /></AuthContext.Provider>)
  const { unmount } = show({ _id: 'u', restos: [] })
  expect(screen.getAllByRole('button', { name: /Supprimer la photo/, hidden: true })).toHaveLength(1)
  unmount()
  const del = vi.spyOn(api, 'delete').mockResolvedValue({})
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  const onChange = vi.fn()
  show({ _id: 'o', restos: ['r'] }, onChange)
  await userEvent.click(screen.getByRole('button', { name: 'Supprimer la photo 2', hidden: true }))
  expect(del).toHaveBeenCalledWith('/restos/r/photos/p2')
  expect(onChange).toHaveBeenCalledWith([photos[0]])
})
