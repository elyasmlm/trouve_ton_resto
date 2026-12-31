import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import FollowResto from '../components/FollowResto.jsx'
import { MapPinIcon } from '../components/Icons.jsx'
import Loader from '../components/Loader.jsx'
import PostCard from '../components/PostCard.jsx'
import { GEO_TEXT, useGeolocation } from '../hooks/useGeolocation.js'

const TABS = [['tous', 'Découvrir'], ['suivis', 'Suivis'], ['abonnements', 'Abonnements']]

function Posts({ followed }) {
  const geo = useGeolocation()
  const lat = followed ? undefined : geo.coords?.lat
  const lng = followed ? undefined : geo.coords?.lng
  const [state, setState] = useState({ status: 'loading', items: [], more: false })

  const load = useCallback(async (before) => {
    try {
      const { data } = await api.get('/community', { params: { followed: followed ? 1 : undefined, lat, lng, before } })
      setState((s) => ({ status: 'ok', items: before ? [...s.items, ...data.items] : data.items, more: data.more, before: data.before }))
    } catch {
      setState((s) => ({ ...s, status: 'error' }))
    }
  }, [followed, lat, lng])
  useEffect(() => {
    load()
  }, [load])

  const { status, items, more } = state
  return (
    <>
      {!followed && (
        <div className="toolbar">
          <button type="button" className="pill" aria-pressed={geo.status === 'granted'} disabled={geo.status === 'asking'} onClick={geo.status === 'granted' ? geo.clear : geo.request}>
            <MapPinIcon /> {geo.status === 'asking' ? 'Localisation…' : 'Autour de moi'}
          </button>
        </div>
      )}
      {!followed && GEO_TEXT[geo.status] && geo.status !== 'asking' && <p className="notice notice--soft">{GEO_TEXT[geo.status]}</p>}
      {status === 'loading' && <Loader kind="rows" />}
      {status === 'error' && <p className="alert">Impossible de charger les publications. Réessaie dans un instant.</p>}
      {status === 'ok' && items.length === 0 && (
        <div className="state">
          <h2>{followed ? 'Rien de nouveau chez tes restos' : lat === undefined ? 'Aucune publication pour l’instant' : 'Rien autour de toi pour l’instant'}</h2>
          <p>{followed ? 'Suis un resto depuis sa fiche pour voir ses nouveautés ici.' : 'Les restaurateurs publient ici leurs nouveaux plats, bons plans et événements.'}</p>
          <Link to="/recherche" className="btn btn--primary">Trouver un resto</Link>
        </div>
      )}
      <div className="posts">{items.map((p) => <PostCard key={p._id} post={p} showResto />)}</div>
      {more && <button type="button" className="btn btn--secondary btn--block" style={{ marginTop: 16 }} onClick={() => load(state.before)}>Voir plus</button>}
    </>
  )
}

function Following() {
  const [items, setItems] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    api.get('/community/following').then((res) => setItems(res.data.items)).catch((err) => setError(errorMessage(err)))
  }, [])
  if (error) return <p className="alert">{error}</p>
  if (!items) return <Loader kind="rows" />
  if (!items.length) return <p className="detail__muted">Tu ne suis aucun resto. Le bouton « Suivre » est en haut de chaque fiche.</p>
  return (
    <>
      <p className="detail__muted" style={{ marginBottom: 12 }}>« Me prévenir » t’envoie une notification dans l’appli à chaque publication du resto.</p>
      <ul className="mine">
        {items.map((r) => (
          <li key={r._id}>
            <div><Link to={`/restos/${r._id}`}><b>{r.name}</b></Link><small>{r.city}</small></div>
            <div className="mine__actions">
              <FollowResto restoId={r._id} community={{ following: r.following !== false, notify: r.notify }} onChange={(c) => setItems((list) => list.map((x) => (x._id === r._id ? { ...x, following: c.following, notify: c.notify } : x)))} />
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}

// La vie des restos : ce que publient les restaurateurs
export default function Community() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const wanted = params.get('onglet')
  const tab = user && TABS.some(([k]) => k === wanted) ? wanted : 'tous'
  return (
    <section className="wrap fade-in" style={{ maxWidth: 680 }}>
      <div className="feed-head">
        <span className="eyebrow">Communauté</span>
        <h1>La vie des restos</h1>
        <p>Nouveaux plats, bons plans et événements, racontés par les restos eux-mêmes.{user && <> Et tes amis ? <Link to="/amis">Voir leur activité</Link></>}</p>
      </div>
      {user && (
        <div className="authtabs authtabs--3" role="tablist" aria-label="Communauté">
          {TABS.map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setParams(key === 'tous' ? {} : { onglet: key }, { replace: true })}>{label}</button>
          ))}
        </div>
      )}
      {tab === 'abonnements' ? <Following /> : <Posts key={tab} followed={tab === 'suivis'} />}
    </section>
  )
}
