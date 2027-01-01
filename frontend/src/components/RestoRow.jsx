import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { useGeolocation } from '../hooks/useGeolocation.js'
import { useAd, useWatched } from '../hooks/useSeen.js'
import { dishOf } from '../utils/dish.js'
import { openText } from '../utils/hours.js'
import { distance, fmt } from '../utils/resto.js'
import { wayTo } from '../utils/way.js'
import AdNote from './AdNote.jsx'
import DishArt from './DishArt.jsx'
import { BadgeCheckIcon, StarIcon } from './Icons.jsx'
import Picture from './Picture.jsx'

// Petite photo ronde ou carrée d'un resto, ou son dessin s'il n'en a pas
export function Thumb({ src, kind, className = 'thumb' }) {
  return <span className={className}><Picture src={src} fallback={<DishArt kind={kind} />} /></span>
}

// Un resto en une ligne : photo, nom, état, et une petite aiguille qui montre sa direction
export default function RestoRow({ resto: r, cuisineNames = [], onAdHidden }) {
  const root = useRef(null)
  const { coords } = useGeolocation()
  const { onView, onClick } = useAd(r.ad)
  useWatched(root, r, onView)
  const way = wayTo(coords, r)
  const status = openText(r)
  return (
    <li ref={root} className="rrow" onClickCapture={onClick}>
      <Link to={`/restos/${r._id}`} className="rrow__link">
        <Thumb src={r.photos?.[0]?.thumb} kind={dishOf(r, cuisineNames)} />
        <span className="rrow__text">
          {r.ad && <em className="rrow__ad">Sponsorisé</em>}
          <b title={r.name}>{r.name} {r.verified && <BadgeCheckIcon className="badge" role="img" aria-label="Resto vérifié" />}</b>
          {status && <span className={r.is_open ? 'fiche__open' : 'fiche__open is-closed'}>{status}</span>}
          <span className="rrow__sub">
            {r.rating_avg != null && <><StarIcon /> {fmt(r.rating_avg)} · </>}
            {[...cuisineNames.slice(0, 2), r.price_range, r.halal_certificate && 'Halal', r.vegan && 'Option végé'].filter(Boolean).join(' · ')}
          </span>
        </span>
        {way ? (
          <span className="rrow__way">
            <svg viewBox="0 0 24 24" style={{ rotate: `${way.bearing}deg` }} aria-hidden="true"><path d="M12 2 18 21l-6-4-6 4z" fill="currentColor" /></svg>
            {distance(way.meters)}
          </span>
        ) : (
          <span className="rrow__way" title={r.location?.city}><span>{r.location?.city}</span></span>
        )}
      </Link>
      {r.ad && onAdHidden && <AdNote resto={r} onHidden={onAdHidden} />}
    </li>
  )
}
