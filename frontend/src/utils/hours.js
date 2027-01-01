const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const NAMES = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']

/** « Ouvert jusqu’à 23:00 », « Fermé, ouvre demain à 12:00 »… Vide si on n'a pas d'horaires. */
export function openText({ is_open, open_change: change }, now = new Date()) {
  if (is_open == null) return ''
  if (!change) return is_open ? 'Ouvert' : 'Fermé'
  if (is_open) return `Ouvert jusqu’à ${change.at}`
  const day = change.days === 0 ? '' : change.days === 1 ? 'demain ' : `${NAMES[(now.getDay() + change.days) % 7]} `
  return `Fermé, ouvre ${day}à ${change.at}`
}

const slot = (s) => (s.open === s.close ? '24 h/24' : `${s.open} à ${s.close}`)
/** Les horaires d'aujourd'hui en une ligne. */
export function todayText(hours, now = new Date()) {
  const slots = hours?.weekly?.[DAYS[now.getDay()]]
  return slots?.length ? slots.map(slot).join(', ') : 'Fermé aujourd’hui'
}
export const hasHours = (hours) => DAYS.some((d) => hours?.weekly?.[d]?.length)
