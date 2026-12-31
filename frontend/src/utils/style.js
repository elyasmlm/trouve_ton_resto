// Personnalisation : mêmes noms que côté serveur (backend/src/utils/style.js)
export const isPremium = (user) => ['premium', 'admin'].includes(user?.role)
export const showcaseLimit = (user) => (isPremium(user) ? 6 : 3)

export const BANNERS = [['nappe', 'Nappe'], ['soleil', 'Soleil'], ['boussole', 'Boussole'], ['pois', 'Pois'], ['vagues', 'Vagues'], ['epices', 'Épices']]

// Couleur d'accent du profil. Toutes sont assez claires pour qu'un texte brun reste lisible dessus.
export const THEMES = [
  ['bistrot', 'Bistrot', '#f4c94a'],
  ['menthe', 'Menthe', '#8fd0a8'],
  ['brique', 'Brique', '#eda488'],
  ['ocean', 'Océan', '#8cc4e8', true],
  ['lavande', 'Lavande', '#c3a9ea', true],
  ['grenadine', 'Grenadine', '#f59aa9', true],
  ['cafe', 'Café', '#cfaa88', true],
]
export const FRAMES = [['or', 'Or'], ['nappe', 'Nappe'], ['soleil', 'Soleil'], ['pointille', 'Pointillé']]
export const APP_THEMES = [
  ['clair', 'Clair'],
  ['sombre', 'Sombre'],
  ['auto', 'Comme mon appareil'],
  ['minuit', 'Minuit', true],
  ['pistache', 'Pistache', true],
  ['peche', 'Pêche', true],
]

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const luminance = (channels) => {
  const [r, g, b] = channels.map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const INK = luminance(rgb('#432d25'))

/** Éclaircit une couleur libre jusqu'à ce que le texte brun soit lisible dessus (contraste d'au moins 4,5). */
export function readableAccent(hex) {
  let c = rgb(hex)
  while ((luminance(c) + 0.05) / (INK + 0.05) < 4.5) c = c.map((v) => Math.min(255, Math.ceil(v + (255 - v) * 0.12) + 1))
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

export const accentOf = (style) => (style?.theme === 'perso' && style.color ? readableAccent(style.color) : THEMES.find(([key]) => key === style?.theme)?.[2])

// Le style d'un membre tel que les autres le voient. Le profil de la personne connectée contient les images détaillées, celui des autres un simple lien.
export function avatarUrl(member) {
  const avatar = member?.profile?.style?.avatar
  if (!avatar || typeof avatar === 'string') return avatar || null
  return isPremium(member) && avatar.animated ? avatar.url : avatar.thumb
}
export const frameOf = (member) => (member?.role === undefined || isPremium(member) ? member?.profile?.style?.frame : undefined)
