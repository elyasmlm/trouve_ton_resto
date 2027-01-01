// Petits formateurs partagés par les cartes de resto (liste) et les écrans du fil mobile
const french = new Intl.NumberFormat('fr')
/** 11737 -> « 11 737 ». */
export const number = (n) => french.format(n)
export const fmt = (n) => n.toFixed(1).replace('.', ',')

export const distance = (m) =>
  m == null ? null : m < 1000 ? `${Math.round(m / 10) * 10} m` : m < 10_000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m / 1000)} km`

/** Régime du resto : ['Halal', 'Option végé probable']. « Probable » = déduit de sa cuisine, personne ne l'a encore confirmé. */
const option = (r, key, label) => r[key] && (r[`${key}_likely`] && !r.verified ? `${label} probable` : label)
export const diet = (r) => [r.halal_certificate && (r.halal_note ? 'Halal en partie' : 'Halal'), option(r, 'vegan', 'Option végé'), option(r, 'pescetarian', 'Option pescétarienne')].filter(Boolean)
/** Rien n'est affirmé sur cette fiche : son régime est seulement déduit de sa cuisine. */
export const onlyGuessed = (r) => !r.halal_certificate && !(r.vegan && !r.vegan_likely) && !(r.pescetarian && !r.pescetarian_likely)
/** Filtres de régime, dans l'ordre où on les montre partout. */
export const DIETS = [['halal', 'Halal'], ['vegan', 'Option végé'], ['pescetarian', 'Option pescétarienne']]
/** Le même, avec « à confirmer » quand la fiche n'est pas vérifiée. */
export const dietText = (r) => [...diet(r), !r.verified && !onlyGuessed(r) && 'à confirmer'].filter(Boolean).join(', ')

export function mapsUrl(r) {
  const dest = r.geo ? `${r.geo.coordinates[1]},${r.geo.coordinates[0]}` : `${r.name} ${r.location.street} ${r.location.city}`
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`
}

export const isVideo = (url) => /\.(mp4|webm|mov)(\?|$)/i.test(url || '')

// Seuls les liens http(s) sont acceptés comme site web
export const safeWebsite = (url) => (typeof url === 'string' && /^https?:\/\//i.test(url) ? url : null)

// Mêmes règles que canEdit côté API : admin, propriétaire du resto, ou auteur tant que la fiche n'est pas vérifiée
export const canEditResto = (user, r) =>
  Boolean(user && (user.role === 'admin' || (user.restos || []).includes(r._id) || (!r.verified && r.added_by === user._id)))
