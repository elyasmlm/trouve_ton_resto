import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it } from 'vitest'
import SourceNote from '../src/components/SourceNote.jsx'
import { diet, dietText } from '../src/utils/resto.js'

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
