import { expect, it } from 'vitest'
import { titleFor } from '../src/utils/titles.js'

it('donne un titre à chaque page', () => {
  expect(titleFor('/')).toBe('')
  expect(titleFor('/compte/securite')).toBe('Connexion et sécurité')
  expect(titleFor('/restos/abc/corriger')).toBe('Corriger une fiche')
  expect(titleFor('/restos/abc')).toBeUndefined() // la fiche donne le nom du resto
  expect(titleFor('/nimporte')).toBe('Page introuvable')
})
