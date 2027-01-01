import { useEffect } from 'react'

const SHOWN_MS = 3200

// Petit message en haut de l'écran : il ne cache ni les boutons ni les feuilles. `action` : { label, run }
export default function Toast({ text, action, onClose }) {
  useEffect(() => {
    const timer = setTimeout(onClose, SHOWN_MS)
    return () => clearTimeout(timer)
  }, [text, onClose])
  return (
    <div className="toast" role="status">
      <span>{text}</span>
      {action && (
        <button type="button" onClick={() => { onClose(); action.run() }}>
          {action.label}
        </button>
      )}
    </div>
  )
}
