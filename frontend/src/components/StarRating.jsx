import { fmt } from '../utils/resto.js'

const HALVES = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]

const WHOLE = [1, 2, 3, 4, 5]

// Saisie d'une note de 0,5 à 5 : chaque étoile a deux zones cliquables (moitié gauche = demi-point).
// `small` : étoiles entières seulement, pour rester faciles à toucher du doigt.
export default function StarRating({ value, onChange, disabled, label = 'Ta note', small = false }) {
  return (
    <div className={`starinput ${small ? 'starinput--small' : ''}`} role="radiogroup" aria-label={label}>
      <span className="stars starinput__stars" style={{ '--pct': `${(value / 5) * 100}%` }} aria-hidden="true">
        ★★★★★
      </span>
      {(small ? WHOLE : HALVES).map((h) => (
        <button
          key={h}
          type="button"
          role="radio"
          aria-checked={value === h}
          aria-label={`${fmt(h)} sur 5`}
          disabled={disabled}
          className="starinput__hit"
          style={{ left: `${((h - (small ? 1 : 0.5)) / 5) * 100}%` }}
          onClick={() => onChange(h)}
        />
      ))}
    </div>
  )
}
