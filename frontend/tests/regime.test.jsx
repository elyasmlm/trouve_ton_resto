import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it } from 'vitest'
import SourceNote from '../src/components/SourceNote.jsx'
import { diet, dietText } from '../src/utils/resto.js'
import { activeCount, apiParams, readFilters, writeFilters } from '../src/utils/searchParams.js'

afterEach(cleanup)
const note = (resto) => render(<MemoryRouter><SourceNote resto={{ _id: 'r', source: { name: 'osm' }, ...resto }} /></MemoryRouter>).container.textContent

it('une option végé supposée est toujours dite « probable », jamais affirmée', () => {
  expect(dietText({ vegan: true, vegan_likely: true })).toBe('Option végé probable')
  expect(dietText({ vegan: true })).toBe('Option végé, à confirmer')
  expect(dietText({ vegan: true, vegan_likely: true, halal_certificate: true })).toBe('Halal, Option végé probable, à confirmer')
  expect(diet({ vegan: true, vegan_likely: true, verified: true })).toEqual(['Option végé']) // vérifiée par l'équipe
})

it('la fiche explique d’où vient la supposition', () => {
  expect(note({ vegan: true, vegan_likely: true })).toMatch(/Option végé probable : presque tous les restos de ce type.*ne l’a pas confirmé/)
  cleanup()
  expect(note({ halal_certificate: true, vegan: true, vegan_likely: true })).toMatch(/^Halal à confirmer/)
  expect(screen.getByRole('link', { name: 'corrige-la' }).getAttribute('href')).toBe('/restos/r/corriger')
})

it('l’option pescétarienne suit la même règle, et se filtre', () => {
  expect(dietText({ pescetarian: true, pescetarian_likely: true })).toBe('Option pescétarienne probable')
  expect(dietText({ pescetarian: true })).toBe('Option pescétarienne, à confirmer')
  expect(dietText({ vegan: true, pescetarian: true, pescetarian_likely: true })).toBe('Option végé, Option pescétarienne probable, à confirmer')
  expect(note({ pescetarian: true, pescetarian_likely: true })).toMatch(/^Option pescétarienne probable : ce resto sert du poisson/)
  expect(note({ pescetarian: true })).toMatch(/^Option pescétarienne à confirmer/)
  const filters = readFilters(new URLSearchParams('pescetarian=1'))
  expect(filters.pescetarian).toBe(true)
  expect(String(writeFilters(filters))).toBe('pescetarian=1')
  expect(apiParams(filters)).toMatchObject({ pescetarian: 'true' })
  expect(activeCount(filters)).toBe(1)
})

it('un halal partiel n’est jamais affiché comme entier, et le compte qui l’a repéré est cité', () => {
  const spotted = { by: 'bonnes.adresses', url: 'https://www.tiktok.com/@bonnes.adresses/video/1' }
  expect(diet({ halal_certificate: true, halal_note: 'sauf le wagyu' })).toEqual(['Halal en partie'])
  const text = note({ halal_certificate: true, halal_note: 'sauf le wagyu', spotted })
  expect(text).toMatch(/^Halal en partie : sauf le wagyu\. Repéré par @bonnes\.adresses sur TikTok/)
  expect(note({ halal_certificate: true, spotted: { ...spotted, on: '2023-03-10T12:00:00Z' } })).toMatch(/^Halal à confirmer\. Repéré par @bonnes\.adresses sur TikTok en mars 2023/)
})
