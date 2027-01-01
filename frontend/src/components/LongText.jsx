import { useState } from 'react'

const LONG = 280 // au-delà, on replie : une carte ne doit pas repousser toutes les autres

// Un texte écrit par quelqu'un, replié s'il est long
export default function LongText({ children: text, className = '' }) {
  const [open, setOpen] = useState(false)
  const long = text.length > LONG || text.split('\n').length > 6
  return (
    <div className={`long ${className}`}>
      <p className={long && !open ? 'long__text is-folded' : 'long__text'}>{text}</p>
      {long && <button type="button" className="long__more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? 'Réduire' : 'Lire la suite'}</button>}
    </div>
  )
}
