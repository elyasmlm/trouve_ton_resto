// Les écrans déjà ouverts restent en place, cachés, comme dans une appli : revenir en arrière ou changer d'onglet
// retrouve la page telle qu'on l'a laissée (défilement, filtres, texte commencé). Fonctions pures : rien ne touche à la page ici.
export const TABS = ['/', '/recherche', '/amis', '/compte']
const LIVE = ['/', '/recherche'] // le fil et la carte gardent leur place même si autre chose a changé entre-temps
const KEEP = 6 // écrans gardés en plus des onglets
const OLD_MS = 30 * 60_000 // au-delà, on recharge : horaires et nouveautés ont pu changer

const isTab = (path) => TABS.includes(path)
// moved : on y est venu en naviguant (faux pour la page sur laquelle l'appli s'est ouverte)
const entry = (id, location) => ({ id, location, version: 0, left: null, back: false, moved: true })

export function start(location, who, now = { changes: 0, time: 0 }) {
  const id = isTab(location.pathname) ? location.pathname : location.key
  return { location, who, now, id, index: 0, trail: [{ key: location.key, id, path: location.pathname }], screens: [{ ...entry(id, location), moved: false }] }
}

/**
 * Nouvel état après une navigation (`how` : PUSH, REPLACE ou POP) ou un changement de personne (`who`).
 * `now` : { changes, time }, le nombre de modifications envoyées au serveur et l'heure, pour savoir quoi recharger au retour.
 */
export function advance(state, location, how, who, now) {
  let { trail, index, id, screens } = state
  if (who !== state.who) {
    // autre personne : plus rien de ce qui était ouvert n'est à elle
    screens = screens.filter((s) => s.id === id)
    trail = [trail[index]]
    index = 0
  }
  if (location === state.location) return { ...state, who, trail, index, screens }

  const path = location.pathname
  const same = path === trail[index].path
  const known = how === 'POP' ? trail.findIndex((e) => e.key === location.key) : -1
  const next = { key: location.key, id: same ? id : isTab(path) ? path : location.key, path }
  if (known >= 0) index = known
  else if (how === 'REPLACE') trail = [...trail.slice(0, index), next, ...trail.slice(index + 1)]
  else if (how === 'PUSH' || same) {
    trail = [...trail.slice(0, index + 1), next]
    index += 1
  } else {
    // page inconnue de cette visite (après un rechargement) : on repart d'elle
    trail = [next]
    index = 0
  }

  const from = id
  id = trail[index].id
  const target = screens.find((s) => s.id === id)
  if (id !== from) {
    screens = screens.map((s) => (s.id === from ? { ...s, left: now } : s))
    // une page remplacée (redirection, formulaire terminé) ne sert plus
    if (how === 'REPLACE') screens = screens.filter((s) => s.id !== from)
  }
  if (!target) screens = isTab(path) ? [...screens, entry(id, location)] : [entry(id, location), ...screens]
  else {
    const stale = id !== from && (now.time - target.left.time > OLD_MS || (target.left.changes !== now.changes && !LIVE.includes(path)))
    screens = screens.map((s) => (s.id === id ? { ...s, location, left: null, back: s.back || id !== from, moved: s.moved || id !== from, version: s.version + (stale ? 1 : 0) } : s))
  }

  // on garde les onglets, et les derniers écrans vers lesquels on peut revenir (le plus récent est toujours en premier)
  const behind = new Set(trail.slice(0, index + 1).map((e) => e.id))
  let room = KEEP
  screens = screens.filter((s) => s.id === id || isTab(s.id) || (behind.has(s.id) && room-- > 0))
  return { location, who, now, id, index, trail, screens }
}

/** L'onglet où l'on se trouve : le dernier traversé avant la page affichée. */
export const tabOf = ({ trail, index }) => trail.slice(0, index + 1).findLast((e) => isTab(e.path))?.path ?? null

const isFiche = (path) => /^\/restos\/[^/]+$/.test(path)
/**
 * Une fiche ouverte depuis une autre page se pose dessus, sans la cacher.
 * under : la page à laisser visible dessous ; steps : combien de pas pour la refermer ; inside : pas déjà faits dans la page affichée.
 */
export function overlay({ trail, index, id, screens }) {
  let i = index
  while (i > 0 && trail[i - 1].id === id) i -= 1
  const below = isFiche(trail[index].path) ? trail.slice(0, i).findLast((e) => !isFiche(e.path)) : null
  return { under: screens.some((s) => s.id === below?.id) ? below.id : null, steps: index - i + 1, inside: index - i }
}

const PARENTS = [
  [/^\/compte\/|^\/(preferences|admin)$/, '/reglages'],
  [/^\/(reglages|badges|bilan|notifications|mes-restos|listes)$/, '/compte'],
  [/^\/listes\//, '/listes'],
  [/^\/mes-restos\//, '/mes-restos'],
  [/^\/groupes\//, '/groupes'],
  [/^\/(groupes|communaute)$|^\/membres\//, '/amis'],
]
/** Où mène « Retour » quand la page a été ouverte directement (lien reçu, rechargement). */
export function parentOf(path) {
  const sub = path.match(/^(\/restos\/[^/]+)\/./)
  return sub ? sub[1] : (PARENTS.find(([p]) => p.test(path))?.[1] ?? '/')
}
