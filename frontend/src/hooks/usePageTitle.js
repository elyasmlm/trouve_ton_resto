import { useEffect } from 'react'

const SITE = 'Trouve Ton Resto'

// Titre de l'onglet et de l'historique : « Chez Sam, Paris | Trouve Ton Resto »
export function usePageTitle(title) {
  useEffect(() => {
    if (title !== undefined) document.title = title ? `${title} | ${SITE}` : SITE
  }, [title])
}
