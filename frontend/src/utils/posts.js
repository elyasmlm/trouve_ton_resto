import { dayLabel } from './members.js'

// Types de publication d'un resto : [clé, nom, exemple à écrire]
export const POST_TYPES = [
  ['news', 'Actu', 'On rouvre après travaux, venez voir la nouvelle salle !'],
  ['dish', 'Nouveau plat', 'Le tajine aux pruneaux arrive à la carte dès vendredi.'],
  ['offer', 'Bon plan', 'Le menu du midi à 12 € toute la semaine.'],
  ['event', 'Événement', 'Soirée concert en terrasse, réservation conseillée.'],
]
export const POST_LABEL = Object.fromEntries(POST_TYPES)

/** « jusqu'au lun. 5 janvier 2027 », « le ... », ou « Terminé ». */
export function postDay({ type, day, over }) {
  if (!day) return ''
  if (over) return 'Terminé'
  return `${type === 'event' ? 'Le' : 'Jusqu’au'} ${dayLabel(day)}`
}

const rtf = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' })
export function ago(date) {
  const seconds = Math.round((new Date(date) - Date.now()) / 1000)
  for (const [unit, size] of [['day', 86400], ['hour', 3600], ['minute', 60]]) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit)
  }
  return 'à l’instant'
}
