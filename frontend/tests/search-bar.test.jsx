import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { startTransition, useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import api from '../src/api/client.js'
import SearchBar from '../src/components/SearchBar.jsx'

// Comme la page de recherche : le texte et les filtres vivent ensemble, et changent en différé
function Page() {
  const [f, setF] = useState({ q: '', cuisines: [], halal: false })
  const set = (patch) => startTransition(() => setF({ ...f, ...patch }))
  return (
    <>
      <SearchBar value={f.q} onCommit={(q) => set({ q })} onPickCuisine={(c) => set({ q: '', cuisines: [c] })} onPickTag={() => {}} />
      <button type="button" onClick={() => set({ halal: true })}>Halal</button>
      <output>{JSON.stringify(f)}</output>
    </>
  )
}
const state = () => JSON.parse(document.querySelector('output').textContent)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

beforeEach(() => {
  window.matchMedia = () => ({ matches: true })
  vi.spyOn(api, 'get').mockResolvedValue({ data: { restos: [], cuisines: [{ name: 'Italienne' }], tags: [] } })
})
afterEach(cleanup)

it('garde la cuisine choisie dans les propositions', async () => {
  render(<Page />)
  const input = screen.getByRole('combobox')
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: 'itali' } })
  await wait(450) // le texte est déjà parti en recherche
  fireEvent.click(screen.getByText('Italienne'))
  await wait(500)
  expect(state()).toMatchObject({ q: '', cuisines: ['Italienne'] })
})

it('garde un filtre touché pendant la frappe', async () => {
  render(<Page />)
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'sushi' } })
  fireEvent.click(screen.getByText('Halal'))
  await wait(500)
  expect(state()).toMatchObject({ q: 'sushi', halal: true })
})
