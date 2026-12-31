import { afterEach, beforeEach, expect, it } from 'vitest'
import { accentOf, avatarUrl, frameOf, readableAccent, showcaseLimit } from '../src/utils/style.js'
import { applyTheme, currentTheme } from '../src/utils/theme.js'

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (hex) => (luminance(hex) + 0.05) / (luminance('#432d25') + 0.05)

beforeEach(() => localStorage.clear())
afterEach(() => delete document.documentElement.dataset.theme)

it('garde le texte lisible, quelle que soit la couleur choisie', () => {
  for (const color of ['#000000', '#0000ff', '#7a0000', '#c98a08', '#ffffff']) expect(contrast(readableAccent(color))).toBeGreaterThanOrEqual(4.5)
  expect(readableAccent('#ffee88')).toBe('#ffee88') // déjà lisible : inchangée
  for (const theme of ['bistrot', 'menthe', 'brique', 'ocean', 'lavande', 'grenadine', 'cafe']) expect(contrast(accentOf({ theme }))).toBeGreaterThanOrEqual(4.5)
  expect(accentOf({})).toBeUndefined()
})

it('ne montre au membre que ce que les autres verront', () => {
  const style = { avatar: { url: '/a.webp', thumb: '/a-sm.webp', animated: true }, frame: 'or' }
  expect(avatarUrl({ role: 'user', profile: { style } })).toBe('/a-sm.webp')
  expect(avatarUrl({ role: 'premium', profile: { style } })).toBe('/a.webp')
  expect(avatarUrl({ profile: { style: { avatar: '/b.webp' } } })).toBe('/b.webp')
  expect(frameOf({ role: 'user', profile: { style } })).toBeUndefined()
  expect(showcaseLimit({ role: 'premium' })).toBe(6)
})

it('retient le thème sur l’appareil', () => {
  expect(currentTheme()).toBe('clair')
  applyTheme('sombre')
  expect(document.documentElement.dataset.theme).toBe('sombre')
  expect(currentTheme()).toBe('sombre')
})
