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
