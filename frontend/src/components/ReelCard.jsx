import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useGeolocation } from '../hooks/useGeolocation.js'
import { useOnScreen } from '../hooks/useOnScreen.js'
import { useAd, useWatched } from '../hooks/useSeen.js'
import { adOpened } from '../utils/ads.js'
import { dishOf } from '../utils/dish.js'
import { openText } from '../utils/hours.js'
import { distance, isVideo, mapsUrl } from '../utils/resto.js'
import { track } from '../utils/track.js'
import { wayTo } from '../utils/way.js'
import { whyText } from '../utils/why.js'
import Dial from './Dial.jsx'
import DishArt from './DishArt.jsx'
import { BadgeCheckIcon, DotsIcon, ShareIcon } from './Icons.jsx'
import KeepButton from './KeepButton.jsx'
import ReelMenu from './ReelMenu.jsx'
import ShareButton from './ShareButton.jsx'
import { initialOf } from '../utils/members.js'

// Une teinte de fond stable par resto quand il n'a pas encore de photo
const hueOf = (name) => [...name].reduce((n, c) => (n + c.charCodeAt(0)) % 3, 0)

// Les photos, qu'on fait glisser sur le côté ; un toucher ouvre la fiche
export function ReelMedia({ resto: r, kind, photos, visible, slide, onSlide, onOpen }) {
  const gallery = useRef(null)
  useEffect(() => {
    gallery.current?.querySelectorAll('video').forEach((v) => (visible ? v.play().catch(() => {}) : v.pause()))
  }, [visible])

  if (!photos.length) {
    return (
      <div className="reel__art" data-hue={hueOf(r.name)} onClick={onOpen} aria-hidden="true">
        <DishArt kind={kind} />
      </div>
    )
  }
  return (
    <>
      <div className="reel__gallery" ref={gallery} onClick={onOpen} onScroll={(e) => onSlide(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {photos.map((p, i) =>
          isVideo(p.url) ? (
            <video key={`${p.url}-${i}`} src={p.url} muted loop playsInline preload="metadata" aria-label={p.caption || r.name} />
          ) : (
            <img key={`${p.url}-${i}`} src={p.url} alt={p.caption || r.name} loading="lazy" draggable="false" />
          ),
        )}
      </div>
      {photos.length > 1 && (
        <div className="reel__bars" role="img" aria-label={`Photo ${slide + 1} sur ${photos.length}`}>
          {photos.map((p, i) => <i key={`${p.url}-${i}`} className={i === slide ? 'is-on' : ''} />)}
        </div>
      )}
    </>
  )
}

/** « Y aller » : la boussole, dont l'aiguille pointe vers le resto. */
export function GoButton({ resto: r, way }) {
  return (
    <a className="reel__act reel__go" href={mapsUrl(r)} onClick={track(r._id, 'directions')} target="_blank" rel="noopener noreferrer" aria-label={`Y aller : ${r.name}`}>
      <Dial bearing={way?.bearing} />
      <span>Y aller</span>
    </a>
  )
}
export function ReelShare({ resto: r }) {
  return (
    <ShareButton className="reel__act" path={`/restos/${r._id}`} title={r.name} text={[r.name, r.location?.city || r.city].filter(Boolean).join(', ')}>
      {(copied) => <><ShareIcon /><span>{copied ? 'Copié !' : 'Partager'}</span></>}
    </ShareButton>
  )
}

// Un resto plein écran : la photo, l'essentiel en bas, et quatre actions sous le pouce
export default function ReelCard({ resto: r, cuisineNames = [], f, onSeen }) {
  const navigate = useNavigate()
  const root = useRef(null)
  const visible = useOnScreen(root)
  const { coords } = useGeolocation()
  const [slide, setSlide] = useState(0)
  const [menu, setMenu] = useState(false)
  const { onView, onClick } = useAd(r.ad)
  useWatched(root, r, onView || onSeen)
  const photos = r.photos || []
  const way = wayTo(coords, r)
  const status = openText(r)
  const why = whyText(r.why)
  const open = () => {
    if (r.ad) adOpened(r.ad.token) // un toucher sur la photo ouvre la fiche, comme le nom
    navigate(`/restos/${r._id}`)
  }

  return (
    <article ref={root} className={visible ? 'reel is-visible' : 'reel'} aria-label={r.name}>
      <ReelMedia resto={r} kind={dishOf(r, cuisineNames)} photos={photos} visible={visible} slide={slide} onSlide={setSlide} onOpen={open} />
      <div className="reel__scrim" />
      <div onClickCapture={onClick}>
        <Link to={`/restos/${r._id}`} className="reel__info">
          {(r.ad || why) && (
            <span className="reel__why">
              {r.ad ? <em>Sponsorisé</em> : r.why.type === 'friend' && <i aria-hidden="true">{initialOf(r.why.name)}</i>}
              {!r.ad && why}
            </span>
          )}
          <h2>{r.name} {r.verified && <BadgeCheckIcon className="badge" role="img" aria-label="Resto vérifié" />}</h2>
          {status && <span className={r.is_open ? 'reel__open' : 'reel__open is-closed'}>{status}</span>}
          <span>{[cuisineNames.slice(0, 2).join(', '), r.price_range, way ? distance(way.meters) : r.location.city].filter(Boolean).join(' · ')}</span>
          <span>{[r.halal_certificate && 'Halal', r.vegan && 'Option végé', !r.verified && 'à confirmer'].filter(Boolean).join(', ')}</span>
        </Link>
        <div className="reel__rail">
          <KeepButton resto={r} className="reel__act" />
          <ReelShare resto={r} />
          <button type="button" className="reel__act" onClick={() => setMenu(true)} aria-label={`Plus d’options pour ${r.name}`}><DotsIcon /><span>Plus</span></button>
          <GoButton resto={r} way={way} />
        </div>
      </div>
      {menu && <ReelMenu resto={r} photo={photos[slide]} f={f} onClose={() => setMenu(false)} />}
    </article>
  )
}
