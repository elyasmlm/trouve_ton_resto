import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { storage } from '../api/client.js'
import FeedToast from '../components/FeedToast.jsx'
import { CloseIcon } from '../components/Icons.jsx'
import Loader from '../components/Loader.jsx'
import NewsReels from '../components/NewsReels.jsx'
import ReelCard from '../components/ReelCard.jsx'
import { GEO_TEXT } from '../hooks/useGeolocation.js'
import { useRootClass } from '../screens/ScreenContext.js'
import { DIETS } from '../utils/resto.js'

const NO_GEO = 'ttr_no_geo' // la personne a dit non à « près de moi » : on ne lui redemande pas

// Fil vertical plein écran (téléphone) : un resto par écran. « Abonnements » garde les nouvelles des restos suivis.
export default function FeedReels({ f }) {
  const { user, filterLabel, setFilter, geo, cuisineNames, feed, load, loadMore, loadingMore } = f
  const [params, setParams] = useSearchParams()
  const news = params.get('fil') === 'abonnements'
  const [newsOpened, setNewsOpened] = useState(news)
  const [note, setNote] = useState(storage.get(NO_GEO) !== '1')
  const scroller = useRef(null)
  const sentinel = useRef(null)

  useRootClass('reels-mode') // la page elle-même ne défile pas : seul le fil le fait

  // nouvelle sélection (filtre, rechargement) : on repart du premier resto
  const batch = useRef(feed.batch)
  useEffect(() => {
    if (batch.current !== feed.batch) scroller.current.scrollTo({ top: 0, behavior: 'instant' })
    batch.current = feed.batch
  }, [feed.batch])

  // charge la suite quand on approche de la fin
  const hasMore = feed.page < feed.pages
  useEffect(() => {
    const el = sentinel.current
    if (!el || !hasMore || loadingMore || news) return
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && loadMore(), { root: scroller.current, rootMargin: '0px 0px 120% 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [hasMore, loadingMore, loadMore, feed.items.length, news])

  const show = (next) => {
    if (next === news) return window.dispatchEvent(new Event('ttr:top'))
    setNewsOpened(true)
    setParams((p) => { if (next) p.set('fil', 'abonnements'); else p.delete('fil'); return p }, { replace: true })
  }
  const filters = [f.diet && { label: Object.fromEntries(DIETS)[f.diet], off: () => f.setDiet(f.diet) }, filterLabel && { label: filterLabel, off: () => setFilter('tag', null) }].filter(Boolean)
  const askGeo = note && geo.status === 'idle'
  const geoNote = note && ['denied', 'error'].includes(geo.status)

  const status = feed.status
  return (
    <>
      <h1 className="sr-only">{news ? 'Abonnements' : user ? 'Ton fil' : 'Les restos du moment'}</h1>
      <header className="reels__top">
        <div className={news ? 'reels__tabs is-first' : 'reels__tabs'} role="tablist" aria-label="Type de fil">
          <button type="button" role="tab" aria-selected={news} onClick={() => show(true)}>Abonnements</button>
          <button type="button" role="tab" aria-selected={!news} onClick={() => show(false)}>Pour toi</button>
        </div>
        {!news && (
          <div className="reels__notes">
            {filters.map(({ label, off }) => (
              <button key={label} type="button" className="reels__pill" onClick={off} aria-label={`Retirer le filtre ${label}`}>{label} <CloseIcon /></button>
            ))}
            {(askGeo || geoNote) && (
              <span className="reels__pill">
                {askGeo ? <button type="button" onClick={geo.request}>Voir ce qui est près de moi</button> : GEO_TEXT[geo.status]}
                <button type="button" aria-label="Fermer" onClick={() => { storage.set(NO_GEO, '1'); setNote(false) }}><CloseIcon /></button>
              </span>
            )}
            {feed.widened && <span className="reels__pill">Rien à côté : voici les plus proches</span>}
          </div>
        )}
      </header>

      {newsOpened && <div hidden={!news}><NewsReels /></div>}

      <div hidden={news}>
        <div className="reels" ref={scroller} tabIndex={0} role="feed" aria-busy={status === 'loading'} aria-label="Fil de restos">
          {status === 'loading' && feed.items.length === 0 && <div className="reel"><Loader kind="reel" /></div>}
          {status === 'error' && (
            <div className="reel reel--status">
              <h2>Les restos n’ont pas pu charger</h2>
              <p>Vérifie ta connexion, puis réessaie.</p>
              <button type="button" className="btn btn--primary" onClick={load}>Réessayer</button>
            </div>
          )}
          {status === 'ok' && feed.items.length === 0 && (
            <div className="reel reel--status">
              <h2>{filters.length ? 'Aucun resto pour ce filtre' : 'Aucun resto pour l’instant'}</h2>
              <p>{filters.length ? 'Retire-le en haut de l’écran pour retrouver ton fil.' : 'Sois le premier à ajouter une bonne adresse !'}</p>
              {!filters.length && <Link to="/ajouter" className="btn btn--primary">Ajouter un resto</Link>}
            </div>
          )}

          {feed.items.map((r) => (
            <ReelCard key={r._id} resto={r} cuisineNames={(r.cuisines || []).map((id) => cuisineNames[id]).filter(Boolean)} f={f} onSeen={f.onSeen} />
          ))}

          {status === 'ok' && feed.items.length > 0 && (hasMore ? <div ref={sentinel} className="reel" aria-hidden="true"><Loader kind="reel" /></div> : (
            <div className="reel reel--status">
              <h2>Tu as tout vu !</h2>
              <p>Reviens plus tard, ou ajoute une bonne adresse que tu connais.</p>
              <Link to="/ajouter" className="btn btn--primary">Ajouter un resto</Link>
            </div>
          ))}
        </div>
      </div>
      <FeedToast hidden={f.hidden} cuisineNames={cuisineNames} onUndo={f.undoHide} onMute={f.muteCuisine} onClose={f.closeHidden} />
    </>
  )
}
