import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useGeolocation } from '../hooks/useGeolocation.js'
import { useAd, useWatched } from '../hooks/useSeen.js'
import { dishOf } from '../utils/dish.js'
import { openText } from '../utils/hours.js'
import { distance, fmt, isVideo, mapsUrl } from '../utils/resto.js'
import { track } from '../utils/track.js'
import { wayTo } from '../utils/way.js'
import { whyText } from '../utils/why.js'
import AdNote from './AdNote.jsx'
import Dial from './Dial.jsx'
import DishArt from './DishArt.jsx'
import { BadgeCheckIcon, DotsIcon, StarIcon } from './Icons.jsx'
import KeepButton from './KeepButton.jsx'
import ReelMenu from './ReelMenu.jsx'
import Picture from './Picture.jsx'

// Un resto en carte photo (fil sur ordinateur, listes). Toute la carte ouvre la fiche. `f` : le fil, pour le menu « Plus ».
export default function RestoCard({ resto: r, cuisineNames = [], f, extra = null, onSeen, onAdHidden }) {
  const root = useRef(null)
  const { coords } = useGeolocation()
  const [menu, setMenu] = useState(false)
  const { onView, onClick } = useAd(r.ad)
  useWatched(root, r, onView || onSeen)
  const cover = r.photos?.[0]
  const way = wayTo(coords, r)
  const status = openText(r)
  const why = whyText(r.why)
  return (
    <article ref={root} onClickCapture={onClick} className="rcard">
      <div className="rcard__photo">
        {!cover ? (
          <DishArt kind={dishOf(r, cuisineNames)} />
        ) : isVideo(cover.url) ? (
          <video src={cover.url} muted loop playsInline autoPlay preload="metadata" aria-label={cover.caption || r.name} />
        ) : (
          <Picture src={cover.thumb || cover.url} alt={cover.caption || r.name} fallback={<DishArt kind={dishOf(r, cuisineNames)} />} />
        )}
        {(r.ad || why) && <span className="rcard__why">{r.ad ? 'Sponsorisé' : why}</span>}
      </div>
      <div className="rcard__body">
        <h2>
          <Link to={`/restos/${r._id}`} title={r.name}>{r.name}</Link>
          {r.verified && <BadgeCheckIcon className="badge" role="img" aria-label="Resto vérifié" />}
          {r.rating_avg != null && <span className="rcard__rate"><StarIcon /> {fmt(r.rating_avg)}</span>}
        </h2>
        {status && <p className={r.is_open ? 'fiche__open' : 'fiche__open is-closed'}>{status}</p>}
        <p className="rcard__sub">{[cuisineNames.slice(0, 2).join(', '), r.price_range, way ? distance(way.meters) : r.location.city].filter(Boolean).join(' · ')}</p>
        <p className="rcard__sub">{[r.halal_certificate && 'Halal', r.vegan && 'Option végé', !r.verified && 'à confirmer'].filter(Boolean).join(', ')}</p>
      </div>
      <div className="rcard__acts">
        <a href={mapsUrl(r)} onClick={track(r._id, 'directions')} target="_blank" rel="noopener noreferrer"><Dial bearing={way?.bearing} /> Y aller</a>
        <KeepButton resto={r} className="rcard__act" />
        {f && !r.ad && <button type="button" className="rcard__act" onClick={() => setMenu(true)} aria-label={`Plus d’options pour ${r.name}`}><DotsIcon /></button>}
      </div>
      {r.ad && onAdHidden && <AdNote resto={r} onHidden={onAdHidden} />}
      {extra}
      {menu && <ReelMenu resto={r} photo={cover} f={f} onClose={() => setMenu(false)} />}
    </article>
  )
}
