import { expect, it } from 'vitest'
import { errorMessage } from '../src/api/errors.js'

const say = (status, error) => errorMessage({ response: { status, data: { error } } })

it('distingue un code faux de trop de codes faux', () => {
  expect(say(400, 'Wrong code')).toBe('Code incorrect.')
  expect(say(429, 'Too many wrong codes, request a new one')).toMatch(/Trop de codes faux/)
})

it('ne montre jamais un message technique', () => {
  expect(say(404, 'User not found')).toBe('Personne avec ce pseudo.')
  expect(say(404, 'Choice not found')).toBe('Ce contenu n’existe plus.')
  expect(say(400, 'enabled must be a boolean')).toMatch(/^Ça n’a pas marché/)
})

it('ne parle d’adresse que pour une fiche de resto', () => {
  expect(say(400, 'User validation failed: profile.links.0: links must start with https://')).toMatch(/Trois liens/)
  expect(say(400, 'Resto validation failed: location.city: Path `location.city` is required.')).toMatch(/adresse complète/)
})
