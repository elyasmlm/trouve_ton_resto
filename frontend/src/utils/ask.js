// Demander confirmation dans le style du site. Une seule question à la fois ; ConfirmSheet (dans Layout) l'affiche.
let show = null
export const setAsker = (fn) => {
  show = fn
}

/**
 * ask('Supprimer ton avis ?', { action: 'Supprimer', text, danger }) -> Promise<boolean>.
 * `danger` : ce qu'on ne peut pas annuler ; le bouton passe en rouge.
 */
export const ask = (title, { action = 'Confirmer', text, danger = false } = {}) =>
  show ? new Promise((resolve) => show({ title, text, action, danger, resolve })) : Promise.resolve(window.confirm([title, text].filter(Boolean).join(' ')))
