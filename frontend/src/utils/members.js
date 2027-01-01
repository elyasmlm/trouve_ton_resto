/** Première lettre d'un pseudo, entière même si c'est un emoji ou une lettre accentuée composée. */
export function initialOf(name = '') {
  const text = name.trim()
  const first = typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter('fr').segment(text)][0]?.segment : [...text][0]
  return (first || '?').toUpperCase()
}

export const memberPath = (username) => `/membres/${encodeURIComponent(username)}`

export const VISIBILITY = [
  ['friends', 'Mes amis', 'Les membres que tu suis et qui te suivent.'],
  ['public', 'Tout le monde', 'Même sans compte.'],
  ['private', 'Moi seulement', ''],
]

const long = new Intl.DateTimeFormat('fr', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
export const dayLabel = (day) => long.format(new Date(`${day}T12:00:00Z`))

// Aujourd'hui dans le fuseau de l'appareil, au format d'un champ date
export const today = () => new Intl.DateTimeFormat('en-CA').format(new Date())
