import { useEffect } from 'react'

// Après « Pas pour moi » : revenir en arrière, ou écarter toute la cuisine
export default function FeedToast({ hidden, cuisineNames, onUndo, onMute, onClose }) {
  useEffect(() => {
    if (!hidden) return undefined
    const t = setTimeout(onClose, 8000)
    return () => clearTimeout(t)
  }, [hidden, onClose])

  if (!hidden) return null
  const [cuisine] = hidden.resto.cuisines || []
  return (
    <div className="feedtoast" role="status">
      <p>{hidden.muted ? `Compris, moins de restos « ${cuisineNames[cuisine]} ».` : 'Tu ne le verras plus dans ton fil.'}</p>
      {!hidden.muted && cuisineNames[cuisine] && <button type="button" onClick={onMute}>Moins de « {cuisineNames[cuisine]} »</button>}
      {!hidden.muted && <button type="button" onClick={onUndo}>Annuler</button>}
    </div>
  )
}
