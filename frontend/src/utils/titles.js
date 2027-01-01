import { matchPath } from 'react-router-dom'

const TITLES = [
  ['/', ''],
  ['/recherche', 'Carte et recherche'],
  ['/ajouter', 'Ajouter un resto'],
  ['/listes', 'Mes listes'],
  ['/mes-restos', 'Mes restaurants'],
  ['/mes-restos/:id/statistiques', 'Statistiques et conseils'],
  ['/mes-restos/:id/mise-en-avant', 'Mise en avant'],
  ['/restos/:id/modifier', 'Modifier une fiche'],
  ['/restos/:id/corriger', 'Corriger une fiche'],
  ['/restos/:id/usurpation', 'Contester un rattachement'],
  ['/compte', 'Moi'],
  ['/reglages', 'Réglages'],
  ['/compte/profil', 'Mon profil'],
  ['/compte/algorithme', 'Mon algorithme'],
  ['/compte/securite', 'Connexion et sécurité'],
  ['/compte/supprimer', 'Mes données'],
  ['/preferences', 'Mes préférences'],
  ['/notifications', 'Notifications'],
  ['/badges', 'Mes badges'],
  ['/amis', 'Amis'],
  ['/communaute', 'La vie des restos'],
  ['/groupes', 'Groupes de graille'],
  ['/groupes/rejoindre/:code', 'Rejoindre un groupe'],
  ['/bilan', 'Mon année'],
  ['/admin', 'Modération'],
  ['/connexion', 'Connexion'],
  ['/inscription', 'Inscription'],
  ['/mot-de-passe-oublie', 'Mot de passe oublié'],
  ['/mentions-legales', 'Mentions légales'],
  ['/confidentialite', 'Confidentialité'],
  ['/conditions', 'Conditions d’utilisation'],
]
// Le titre de ces pages dépend de leur contenu : elles le donnent elles-mêmes
const OWN = ['/restos/:id', '/listes/:id', '/membres/:username', '/groupes/:id']

/** Titre d'une page d'après son adresse ; undefined si la page s'en occupe. */
export function titleFor(pathname) {
  if (OWN.some((p) => matchPath(p, pathname))) return undefined
  return TITLES.find(([p]) => matchPath(p, pathname))?.[1] ?? 'Page introuvable'
}
