import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import api from '../api/client.js'
import { useAuth } from '../auth/useAuth.js'
import { BadgeCheckIcon, GlobeIcon, CameraIcon, ListPlusIcon, MapIcon, MapPinIcon, PhoneIcon } from '../components/Icons.jsx'
import FollowResto from '../components/FollowResto.jsx'
import Loader from '../components/Loader.jsx'
import OpeningHours from '../components/OpeningHours.jsx'
import PlateArt from '../components/PlateArt.jsx'
import PhotosSheet from '../components/PhotosSheet.jsx'
import PostsTab from '../components/PostsTab.jsx'
import QuestionsTab from '../components/QuestionsTab.jsx'
import RestoDescription from '../components/RestoDescription.jsx'
import ReportButton from '../components/ReportButton.jsx'
import ReviewsSection from '../components/ReviewsSection.jsx'
import SourceNote from '../components/SourceNote.jsx'
import { useLists } from '../lists/useLists.js'
import { memberPath } from '../utils/members.js'
import { canEditResto, fmt, isVideo, mapsUrl, safeWebsite } from '../utils/resto.js'
import { track } from '../utils/track.js'
import { POST_LABEL } from '../utils/posts.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import LogSheet from '../components/LogSheet.jsx'
import ProposeSheet from '../components/ProposeSheet.jsx'
import ShareButton from '../components/ShareButton.jsx'
import NotFound from './NotFound.jsx'

const TABS = [['infos', 'Infos'], ['avis', 'Avis'], ['actus', 'Actus'], ['faq', 'FAQ']]

function Rate({ value, label, total }) {
  if (value == null) return null
  return (
    <span className="rate" role="img" aria-label={`${label} : ${fmt(value)} sur 5`}>
      <span className="rate__src">{label}</span>
      <span className="rate__line" aria-hidden="true">
        <span className="stars" style={{ '--pct': `${(value / 5) * 100}%` }}>
          ★★★★★
        </span>
        <b>{fmt(value)}</b>
        {total != null && <small>({total})</small>}
      </span>
    </span>
  )
}

export default function RestoDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const { isSaved, openSheet } = useLists()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const [state, setState] = useState({ status: 'loading', resto: null })
  const [photos, setPhotos] = useState([])
  const [proposing, setProposing] = useState(false)
  const [notice, setNotice] = useState('')
  const [log, setLog] = useState(null) // fenêtre « J'y ai mangé » : { canReview }
  const [logged, setLogged] = useState(0) // change après un avis publié depuis le journal, pour recharger les avis

  const loadResto = useCallback(async () => {
    try {
      const res = await api.get(`/restos/${id}`)
      setState({ status: 'ok', resto: res.data.resto })
    } catch (err) {
      setState({ status: err.response?.status === 404 ? 'missing' : 'error', resto: null })
    }
  }, [id])

  useEffect(() => {
    setState({ status: 'loading', resto: null })
    loadResto()
    api
      .get(`/restos/${id}/photos`, { params: { limit: 20 } })
      .then((res) => setPhotos(res.data.items))
      .catch(() => setPhotos([]))
  }, [id, loadResto])

  const loaded = state.status === 'ok' ? state.resto._id : null
  useEffect(() => {
    if (loaded) api.post(`/restos/${loaded}/events`, { type: 'view' }).catch(() => {}) // la fréquentation n'est jamais bloquante
  }, [loaded])

  // arrivé d'une notification ou d'un lien vers un onglet : on l'amène à l'écran
  const tabs = useRef(null)
  const direct = useRef(params.has('onglet'))
  useEffect(() => {
    if (!loaded) return
    if (direct.current) tabs.current?.scrollIntoView()
    direct.current = false
  }, [loaded])

  const { status, resto: r } = state
  usePageTitle(r ? `${r.name}, ${r.location.city}` : status === 'missing' ? 'Page introuvable' : undefined)
  if (status === 'loading') return <Loader kind="fiche" />
  if (status === 'missing') return <NotFound />
  if (status === 'error') return <p className="alert wrap">Impossible de charger ce resto. Réessaie dans un instant.</p>

  const rating = r.rating || {}
  const inside = r.ratings?.find((x) => x.source === 'inside')
  const noRating = rating.inside_rating == null && rating.google_rating == null && rating.tripadvisor_rating == null
  const website = safeWebsite(r.website)
  const phone = r.phone_numbers?.[0]
  const cuisines = (r.cuisines || []).map((c) => c.cuisine_name).filter(Boolean)
  const traits = [r.vegan && 'Végé', r.halal_certificate && 'Halal'].filter(Boolean)
  const saved = isSaved(r._id)
  const canEdit = canEditResto(user, r)

  const isOwner = Boolean(user && (user.restos || []).includes(r._id))
  const community = r.community || {}
  const counts = { avis: inside?.total_reviews, actus: community.posts, faq: community.questions }
  const tab = TABS.some(([key]) => key === params.get('onglet')) ? params.get('onglet') : 'infos'
  const open = (key) => setParams(key === 'infos' ? {} : { onglet: key }, { replace: true })

  // ?photos=1 : lien direct depuis les conseils au restaurateur
  const showPhotos = (on) => setParams((p) => { if (on) p.set('photos', '1'); else p.delete('photos'); return p }, { replace: true })

  // l'avis n'est proposé que s'il n'existe pas déjà, et jamais sur son propre resto
  const openLog = async () => {
    const mine = await api.get(`/restos/${r._id}/reviews/mine`).catch(() => null)
    setLog({ canReview: Boolean(mine) && !mine.data.review && !(user.restos || []).includes(r._id) })
  }

  return (
    <article className="wrap fade-in detail">
      <div className="detail__gallery">
      <div className="detail__photos" tabIndex={0} aria-label="Photos">
        {photos.length === 0 && (
          <div className="detail__photo detail__photo--empty">
            <PlateArt />
          </div>
        )}
        {photos.map((p) => (
          <figure key={p._id} className="detail__photo">
            {isVideo(p.url) ? <video src={p.url} muted loop playsInline controls preload="metadata" /> : <img src={p.url} alt={p.caption || r.name} loading="lazy" />}
            {p.caption && <figcaption>{p.caption}</figcaption>}
          </figure>
        ))}
      </div>
      {user && (
        <button type="button" className="btn btn--secondary btn--small detail__addphoto" onClick={() => showPhotos(true)}>
          <CameraIcon /> Ajouter des photos
        </button>
      )}
      </div>

      <div className="detail__head">
        <div>
          <div className="resto__title">
            <h1>{r.name}</h1>
            {r.verified && <BadgeCheckIcon className="badge" role="img" aria-label="Resto vérifié" />}
          </div>
          <div className="meta">
            {r.is_open === true && <span className="flag flag--open"><i /> Ouvert</span>}
            {r.is_open === false && <span className="flag flag--closed"><i /> Fermé</span>}
            {cuisines.map((c) => (
              <span className="chip" key={c}>{c}</span>
            ))}
            {!r.verified && <span className="chip chip--ghost">{r.source ? 'À confirmer' : 'Non vérifié'}</span>}
            {r.price_range && <span className="price"><b>{r.price_range}</b></span>}
          </div>
        </div>
        <div className="detail__tools">
        {user && (
          <button type="button" className="btn btn--primary btn--small" onClick={openLog}>
            J’y ai mangé
          </button>
        )}
        {user && (
          <button type="button" className="btn btn--secondary btn--small" onClick={() => setProposing(true)}>
            Proposer à un groupe
          </button>
        )}
        {!isOwner && <FollowResto restoId={r._id} community={community} onChange={(next) => setState((s) => ({ ...s, resto: { ...s.resto, community: next } }))} />}
        <ShareButton path={`/restos/${r._id}`} title={r.name} text={`${r.name}, ${r.location.city}`} />
        {canEdit && (
          <Link to={`/restos/${r._id}/modifier`} className="btn btn--secondary btn--small">
            Modifier la fiche
          </Link>
        )}
        {user ? (
          <button type="button" className={`btn btn--small ${saved ? 'btn--primary' : 'btn--secondary'}`} onClick={() => openSheet(r)}>
            <ListPlusIcon /> {saved ? 'Dans tes listes' : 'Garder'}
          </button>
        ) : (
          <Link to="/connexion" state={{ from: location.pathname + location.search, notice: 'Connecte-toi pour utiliser tes listes.' }} className="btn btn--secondary btn--small">
            <ListPlusIcon /> Garder
          </Link>
        )}
        </div>
      </div>

      {notice && (
        <p className="notice" role="status">
          {notice} <Link to={`${memberPath(user.username)}?onglet=journal`}>Voir mon journal</Link>
        </p>
      )}

      <div ref={tabs} className="authtabs member__tabs" role="tablist" aria-label={`Fiche de ${r.name}`}>
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => open(key)}>
            {label}{counts[key] > 0 && ` (${counts[key]})`}
          </button>
        ))}
      </div>

      {tab === 'avis' && <ReviewsSection key={logged} resto={r} onChange={loadResto} />}
      {tab === 'actus' && <PostsTab resto={r} isOwner={isOwner} onChange={loadResto} />}
      {tab === 'faq' && <QuestionsTab resto={r} isOwner={isOwner} onChange={loadResto} />}
      {tab === 'infos' && (
        <>
          {community.latest && (
            <button type="button" className="teaser" onClick={() => open('actus')}>
              <span className="tag">{POST_LABEL[community.latest.type]}</span>
              <span>{community.latest.text}</span>
            </button>
          )}
          {traits.length > 0 && (
            <div className="traits">
              {traits.map((t) => (
                <span className="trait" key={t}>{t}</span>
              ))}
            </div>
          )}

          <SourceNote resto={r} />

          <div className="ratings">
            {noRating && <span className="rate rate--none">Pas encore noté</span>}
            <Rate value={rating.inside_rating} label="Le site" total={inside?.total_reviews} />
            <Rate value={rating.google_rating} label="Google" />
            <Rate value={rating.tripadvisor_rating} label="Tripadvisor" />
          </div>

          <section className="detail__sec" aria-labelledby="infos">
            <h2 id="infos">Infos pratiques</h2>
            <p className="resto__address">
              <MapPinIcon />
              <span>
                {r.location.street}, {r.location.zip} {r.location.city}
              </span>
            </p>
            <div className="actions">
              <a href={mapsUrl(r)} onClick={track(r._id, 'directions')} target="_blank" rel="noopener noreferrer"><MapIcon /> Itinéraire</a>
              {phone && <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} onClick={track(r._id, 'phone')}><PhoneIcon /> {phone}</a>}
              {website && <a href={website} onClick={track(r._id, 'website')} target="_blank" rel="noopener noreferrer"><GlobeIcon /> Site web</a>}
              <ReportButton resto={r} photo={photos[0]} />
              {!canEdit && <Link to={`/restos/${r._id}/corriger`} className="report-link">Corriger ou compléter</Link>}
              {user?.role === 'restaurateur' && r.has_owner && !(user.restos || []).includes(r._id) && (
                <Link to={`/restos/${r._id}/usurpation`} className="report-link">C’est mon resto : contester</Link>
              )}
            </div>
          </section>

          <div className="detail__cols">
            <RestoDescription description={r.description} />
            <OpeningHours hours={r.open_hours} />
          </div>
        </>
      )}
      {user && params.has('photos') && <PhotosSheet resto={r} photos={photos} onChange={setPhotos} onClose={() => showPhotos(false)} />}
      {proposing && <ProposeSheet resto={r} onClose={() => setProposing(false)} />}
      {log && (
        <LogSheet
          resto={r}
          canReview={log.canReview}
          onClose={() => setLog(null)}
          onSaved={(visit, { reviewed }) => {
            setNotice('C’est dans ton journal.')
            if (!reviewed) return
            setLogged((n) => n + 1)
            loadResto()
          }}
        />
      )}
    </article>
  )
}
