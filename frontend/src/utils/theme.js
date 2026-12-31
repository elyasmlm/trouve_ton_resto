import { storage } from '../api/client.js'

const KEY = 'ttr_theme'
const dark = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches

export const currentTheme = () => storage.get(KEY) || 'clair'

/** Change les couleurs de toute l'appli et retient le choix sur cet appareil. */
export function applyTheme(name = 'clair') {
  storage.set(KEY, name)
  const shown = name === 'auto' ? (dark() ? 'sombre' : 'clair') : name
  document.documentElement.dataset.theme = shown
  const bar = getComputedStyle(document.documentElement).getPropertyValue('--bar').trim()
  if (bar) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bar)
}

if (typeof matchMedia === 'function') {
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => currentTheme() === 'auto' && applyTheme('auto'))
}
