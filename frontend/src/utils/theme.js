import { storage } from '../api/client.js'

const KEY = 'ttr_theme'
const dark = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches

export const currentTheme = () => storage.get(KEY) || 'clair'

/** Change les couleurs de toute l'appli et retient le choix sur cet appareil. */
export function applyTheme(name = 'clair') {
  storage.set(KEY, name)
  const shown = name === 'auto' ? (dark() ? 'sombre' : 'clair') : name
  document.documentElement.dataset.theme = shown
  // sur téléphone, la barre du haut est de la couleur de la page
  const phone = typeof matchMedia === 'function' && matchMedia('(max-width: 879px)').matches
  const bar = getComputedStyle(document.documentElement).getPropertyValue(phone ? '--page' : '--bar').trim()
  if (bar) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bar)
}

if (typeof matchMedia === 'function') {
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => currentTheme() === 'auto' && applyTheme('auto'))
}
