import { useEffect } from 'react'
import { useActive } from '../screens/ScreenContext.js'

const SITE = 'Trouve Ton Resto'

// Titre de l'onglet et de l'historique : « Chez Sam, Paris | Trouve Ton Resto »
export function usePageTitle(title) {
  const active = useActive()
  useEffect(() => {
    if (active && title !== undefined) document.title = title ? `${title} | ${SITE}` : SITE
  }, [title, active])
}
