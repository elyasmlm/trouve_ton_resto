// Pourquoi un resto est dans le fil, en une phrase courte (voir backend/src/services/feed.js)
const TEXTS = {
  friend: (n) => `${n} a adoré`,
  similar: () => 'Aimé par des gens qui ont tes goûts',
  liked: (n) => `Dans le style de ${n}`,
  taste: (n) => `Dans tes goûts : ${n}`,
  searched: (n) => `Tu cherches souvent : ${n}`,
  trending: () => 'Ça cartonne en ce moment',
  near: () => 'À deux pas',
  rated: () => 'Très bien noté',
  discover: () => 'Pour changer un peu',
}
export const whyText = (why) => (why && TEXTS[why.type] ? TEXTS[why.type](why.name) : '')

// Les mêmes raisons, pour le tableau de l'équipe
export const WHY_LABELS = {
  friend: 'Aimé par un membre suivi', similar: 'Mêmes goûts que d’autres', liked: 'Ressemble à un resto aimé', taste: 'Goûts connus', searched: 'Recherches',
  trending: 'En vogue', near: 'Tout proche', rated: 'Bien noté', discover: 'Découverte', none: 'Sans raison affichée',
}
