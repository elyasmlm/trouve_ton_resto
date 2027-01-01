import { useState } from 'react'

// Une photo qui peut avoir disparu : `fallback` prend sa place, au lieu de l'icône cassée du navigateur
export default function Picture({ src, fallback = null, alt = '', ...props }) {
  const [failed, setFailed] = useState(null)
  if (!src || failed === src) return fallback
  return <img src={src} alt={alt} loading="lazy" draggable="false" onError={() => setFailed(src)} {...props} />
}
