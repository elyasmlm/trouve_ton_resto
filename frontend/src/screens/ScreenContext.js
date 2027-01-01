import { createContext, useContext, useLayoutEffect } from 'react'

// state : 'front' (affichée), 'behind' (visible derrière une fiche), 'hidden' (elle attend).
// close : referme la fiche posée sur une autre page ; null quand la page n'est pas une feuille. inside : pas faits dans cette même page.
// covered : la photo du resto est déjà visible au-dessus de la feuille.
// opened : le resto dont la fiche est posée sur cette page.
export const ScreenContext = createContext({ state: 'front', close: null, inside: 0, opened: null, covered: false })
export const useScreen = () => useContext(ScreenContext)
export const useActive = () => useScreen().state !== 'hidden'

/** Pose une classe sur <html> tant que cette page est visible (plein écran, défilement aimanté…). */
export function useRootClass(name) {
  const active = useActive()
  useLayoutEffect(() => {
    if (!active) return undefined
    document.documentElement.classList.add(name)
    return () => document.documentElement.classList.remove(name)
  }, [name, active])
}
