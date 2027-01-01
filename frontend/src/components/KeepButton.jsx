import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'
import { useLists } from '../lists/useLists.js'
import { SaveIcon } from './Icons.jsx'

// « Garder » : un toucher met le resto dans la wishlist ; déjà gardé, on choisit ses listes
export default function KeepButton({ resto, className = '' }) {
  const { user } = useAuth()
  const { isSaved, keep, openSheet } = useLists()
  const location = useLocation()
  const [burst, setBurst] = useState(0)
  const saved = isSaved(resto._id)
  const content = (
    <>
      <span className="keep__icon">
        <SaveIcon />
        {burst > 0 && <span key={burst} className="burst" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <i key={i} style={{ '--i': i }} />)}</span>}
      </span>
      <span>{saved ? 'Gardé' : 'Garder'}</span>
    </>
  )
  if (!user) {
    return (
      <Link to="/connexion" state={{ from: location.pathname + location.search, notice: 'Connecte-toi pour garder tes restos.' }} className={`${className} keep`} aria-label={`Garder ${resto.name}`}>
        {content}
      </Link>
    )
  }
  return (
    <button
      type="button"
      className={`${className} keep ${saved ? 'is-saved' : ''}`}
      aria-label={saved ? `${resto.name} est dans tes listes, modifier` : `Garder ${resto.name}`}
      onClick={() => {
        if (saved) return openSheet(resto)
        setBurst((n) => n + 1)
        keep(resto)
      }}
    >
      {content}
    </button>
  )
}
