import { Link, useSearchParams } from 'react-router-dom'
import FeedToast from '../components/FeedToast.jsx'
import { MapPinIcon } from '../components/Icons.jsx'
import Loader from '../components/Loader.jsx'
import PostCard from '../components/PostCard.jsx'
import RestoCard from '../components/RestoCard.jsx'
import TrendChips from '../components/TrendChips.jsx'
import { useCommunity } from '../hooks/useCommunity.js'
import { NEARBY_RADIUS_KM, useFeed } from '../hooks/useFeed.js'
import { GEO_TEXT } from '../hooks/useGeolocation.js'
import { useMediaQuery } from '../hooks/useMediaQuery.js'
import FeedReels from './FeedReels.jsx'
import { DIETS } from '../utils/resto.js'

// Sur ordinateur, les nouvelles des restos suivis
function News({ user }) {
  const { status, items, more, loadMore } = useCommunity({ followed: true, enabled: Boolean(user) })
  const empty = (title, text, action) => (
    <div className="void">
      <h2>{title}</h2>
      <p>{text}</p>
      {action}
    </div>
  )
  if (!user) return empty('Suis tes restos préférés', 'Leurs nouveaux plats, bons plans et soirées arrivent ici.', <Link to="/connexion" state={{ from: '/?fil=abonnements' }} className="btn btn--primary">Me connecter</Link>)
  if (status === 'loading') return <Loader kind="cards" />
  if (status === 'error') return <p className="alert">Les nouvelles n’ont pas pu charger. Réessaie dans un instant.</p>
  if (!items.length) return empty('Rien de neuf pour l’instant', 'Suis un resto depuis sa fiche : ses nouveaux plats et bons plans arrivent ici.', <Link to="/communaute" className="btn btn--primary">Découvrir ce qui se passe</Link>)
  return (
    <>
      <div className="posts posts--wide">{items.map((p) => <PostCard key={p._id} post={p} showResto />)}</div>
      {more && <button type="button" className="btn btn--secondary btn--block feed__more" onClick={loadMore}>Voir plus</button>}
    </>
  )
}

function FeedDesktop({ f }) {
  const { user, tag, cuisine, filterLabel, setFilter, geo, trends, cuisineNames, feed, load, loadMore, loadingMore } = f
  const [params, setParams] = useSearchParams()
  const news = params.get('fil') === 'abonnements'
  const show = (next) => setParams((p) => { if (next) p.set('fil', 'abonnements'); else p.delete('fil'); return p }, { replace: true })

  return (
    <div className="wrap wrap--feed fade-in">
      <h1 className="sr-only">{news ? 'Abonnements' : user ? 'Ton fil' : 'Les restos du moment'}</h1>
      <div className="bigtabs" role="tablist" aria-label="Type de fil">
        <button type="button" role="tab" aria-selected={!news} onClick={() => show(false)}>Pour toi</button>
        <button type="button" role="tab" aria-selected={news} onClick={() => show(true)}>Abonnements</button>
      </div>
      {news && <News user={user} />}
      <div hidden={news}>
        <div className="toolbar">
          <button type="button" className="pill" aria-pressed={geo.status === 'granted'} onClick={geo.status === 'granted' ? geo.clear : geo.request} disabled={geo.status === 'asking'}>
            <MapPinIcon /> {geo.status === 'asking' ? 'Localisation…' : 'Autour de moi'}
          </button>
          {DIETS.map(([key, label]) => (
            <button key={key} type="button" className="pill" aria-pressed={f.diet === key} onClick={() => f.setDiet(key)}>{label}</button>
          ))}
          <TrendChips trends={trends} tag={tag} cuisine={cuisine} trending={f.trending} setFilter={setFilter} />
        </div>
        {GEO_TEXT[geo.status] && geo.status !== 'asking' && <p className="notice notice--soft">{GEO_TEXT[geo.status]}</p>}
        {feed.widened && <p className="notice notice--soft">Rien à moins de {NEARBY_RADIUS_KM} km : voici les restos les plus proches.</p>}

        {feed.status === 'loading' && !feed.items.length && <Loader kind="cards" />}
        {feed.status === 'error' && (
          <div className="void">
            <h2>Les restos n’ont pas pu charger</h2>
            <p>Vérifie ta connexion, puis réessaie.</p>
            <button type="button" className="btn btn--primary" onClick={load}>Réessayer</button>
          </div>
        )}
        {feed.status === 'ok' && feed.items.length === 0 && (
          <div className="void">
            <h2>{filterLabel || f.diet ? 'Aucun resto pour ce filtre' : 'Aucun resto pour l’instant'}</h2>
            <p>{filterLabel || f.diet ? 'Essaie avec moins de filtres.' : 'Sois le premier à ajouter une bonne adresse !'}</p>
            {filterLabel ? (
              <button type="button" className="btn btn--secondary" onClick={() => setFilter('tag', null)}>Retirer le filtre</button>
            ) : (
              !f.diet && <Link to="/ajouter" className="btn btn--primary">Ajouter un resto</Link>
            )}
          </div>
        )}
        {feed.items.length > 0 && feed.status !== 'error' && (
          <>
            <div className={feed.status === 'loading' ? 'cards is-stale' : 'cards'}>
              {feed.items.map((r) => (
                <RestoCard key={r._id} resto={r} cuisineNames={(r.cuisines || []).map((id) => cuisineNames[id]).filter(Boolean)} f={f} onSeen={f.onSeen} onAdHidden={f.removeAd} />
              ))}
            </div>
            {feed.page < feed.pages && (
              <button type="button" className="btn btn--secondary btn--block feed__more" onClick={loadMore} disabled={loadingMore}>
                {loadingMore ? 'Chargement…' : 'Voir plus de restos'}
              </button>
            )}
          </>
        )}
      </div>
      <FeedToast hidden={f.hidden} cuisineNames={cuisineNames} onUndo={f.undoHide} onMute={f.muteCuisine} onClose={f.closeHidden} />
    </div>
  )
}

// Téléphone : fil vertical plein écran ; ordinateur : cartes photo en colonnes
export default function Feed() {
  const feed = useFeed()
  const mobile = useMediaQuery('(max-width: 879px)')
  return mobile ? <FeedReels f={feed} /> : <FeedDesktop f={feed} />
}
