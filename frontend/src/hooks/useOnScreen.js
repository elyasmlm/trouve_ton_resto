import { useEffect, useState } from 'react'

/** Vrai quand la carte occupe l'écran : les vidéos tournent, l'aiguille se place. */
export function useOnScreen(root) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const el = root.current
    if (!el || typeof IntersectionObserver === 'undefined') return undefined
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting && entry.intersectionRatio > 0.6), { threshold: [0, 0.6, 1] })
    io.observe(el)
    return () => io.disconnect()
  }, [root])
  return visible
}
