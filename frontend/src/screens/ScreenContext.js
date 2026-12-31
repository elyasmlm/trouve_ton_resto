import { createContext, useContext, useLayoutEffect } from 'react'

// Vrai quand la page est affichée, faux quand elle attend derrière une autre
export const ScreenContext = createContext(true)
export const useActive = () => useContext(ScreenContext)

/** Pose une classe sur <html> tant que cette page est affichée (plein écran, défilement aimanté…). */
export function useRootClass(name) {
  const active = useActive()
  useLayoutEffect(() => {
    if (!active) return undefined
    document.documentElement.classList.add(name)
    return () => document.documentElement.classList.remove(name)
  }, [name, active])
}
