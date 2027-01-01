import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import api from '../api/client.js'
import { useAuth } from '../auth/useAuth.js'
import Avatar from '../components/Avatar.jsx'
import CriteriaBars from '../components/CriteriaBars.jsx'
import Dial from '../components/Dial.jsx'
import DishArt from '../components/DishArt.jsx'
import FollowResto from '../components/FollowResto.jsx'
import { AskIcon, BadgeCheckIcon, CameraIcon, CheckCircleIcon, ChevronLeftIcon, ChevronRightIcon, ClockIcon, CloseIcon, ForkIcon, FriendsIcon, GlobeIcon, MapPinIcon, PhoneIcon, ShareIcon } from '../components/Icons.jsx'
import KeepButton from '../components/KeepButton.jsx'
import Loader from '../components/Loader.jsx'
import LogSheet from '../components/LogSheet.jsx'
import OpeningHours from '../components/OpeningHours.jsx'
import PhotosSheet from '../components/PhotosSheet.jsx'
import PostsTab from '../components/PostsTab.jsx'
import ProposeSheet from '../components/ProposeSheet.jsx'
import QuestionsTab from '../components/QuestionsTab.jsx'
import ReportButton from '../components/ReportButton.jsx'
import RestoDescription from '../components/RestoDescription.jsx'
import ReviewsSection from '../components/ReviewsSection.jsx'
import ShareButton from '../components/ShareButton.jsx'
import SourceNote from '../components/SourceNote.jsx'
import Stars from '../components/Stars.jsx'
import { useGeolocation } from '../hooks/useGeolocation.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { useScreen } from '../screens/ScreenContext.js'
import { dishOf } from '../utils/dish.js'
import { hasHours, openText, todayText } from '../utils/hours.js'
import { recall } from '../utils/known.js'
import { memberPath } from '../utils/members.js'
import { POST_LABEL } from '../utils/posts.js'
import { canEditResto, distance, fmt, number, isVideo, mapsUrl, safeWebsite } from '../utils/resto.js'
import { track } from '../utils/track.js'
import { walkText, wayTo } from '../utils/way.js'
import NotFound from './NotFound.jsx'
import Picture from '../components/Picture.jsx'

const VIEWS = ['avis', 'actus', 'faq']
const many = (n, one) => `${number(n)} ${one}${n > 1 ? 's' : ''}`
const host = (url) => new URL(url).hostname.replace(/^www\./, '')

// Nom, état, et de quoi refermer la feuille
function Head({ resto: r, cuisines, close, children }) {
  const status = openText(r)
  return (
    <header className="fiche__head">
      <div>
        <h1>
          {r.name} {r.verified && <BadgeCheckIcon className="badge" role="img" aria-label="Resto vérifié" />}
        </h1>
        {status && <p className={r.is_open ? 'fiche__open' : 'fiche__open is-closed'}>{status}</p>}
        <p className="fiche__sub">{cuisines ? [...cuisines, r.price_range].filter(Boolean).join(' · ') || r.location?.city : '\u00a0'}</p>
      </div>
      {children}
      {close && (
        <button type="button" className="round-btn" onClick={close} aria-label="Fermer la fiche">
          <CloseIcon />
        </button>
      )}
    </header>
  )
}

function Row({ icon: Icon, children, onClick, to, href, ...props }) {
  const content = (
    <>
      <Icon />
      <span>{children}</span>
      {(onClick || to || href) && <ChevronRightIcon />}
    </>
  )
  if (to) return <Link className="inforow" to={to} {...props}>{content}</Link>
  if (href) return <a className="inforow" href={href} target="_blank" rel="noopener noreferrer" onClick={onClick} {...props}>{content}</a>
  if (onClick) return <button type="button" className="inforow" onClick={onClick} {...props}>{content}</button>
  return <div className="inforow">{content}</div>
}

// La note du site, le détail par critère, et les deux avis les plus utiles
function ReviewsPeek({ resto: r, onOpen }) {
  const [items, setItems] = useState([])
  const rating = r.rating || {}
  const total = r.ratings?.find((x) => x.source === 'inside')?.total_reviews || 0
  useEffect(() => {
    if (!total) return
    api.get(`/restos/${r._id}/reviews`, { params: { sort: 'helpful', limit: 2 } }).then((res) => setItems(res.data.items.slice(0, 2))).catch(() => {})
  }, [r._id, total])
  const elsewhere = [['Google', rating.google_rating], ['Tripadvisor', rating.tripadvisor_rating]].filter(([, v]) => v != null)
  return (
    <section className="fiche__block" aria-labelledby="avis">
      <h2 id="avis">Les avis</h2>
      {total > 0 && (
        <div className="score">
          <div>
            <strong>{fmt(rating.inside_rating)}</strong>
            <span>{number(total)} avis</span>
          </div>
          <CriteriaBars criteria={r.criteria} short />
        </div>
      )}
      {elsewhere.length > 0 && <p className="fiche__sub">{elsewhere.map(([name, v]) => `${name} : ${fmt(v)} sur 5`).join(' · ')}</p>}
      {items.map((x) => (
        <blockquote key={x._id} className="peek">
          <p className="peek__who">{x.user ? <Avatar member={x.user} size={28} /> : null}<b>{x.user?.username || 'Ancien membre'}</b><Stars value={x.rating} /></p>
          {x.comment && <p className="peek__text">{x.comment}</p>}
        </blockquote>
      ))}
      <button type="button" className="btn btn--secondary btn--small" onClick={onOpen}>
        {total > 0 ? 'Lire et donner un avis' : 'Donner le premier avis'}
      </button>
    </section>
  )
}

// Ouverte depuis une autre page sur téléphone, c'est une feuille posée dessus ; sinon, une page entière
export default function RestoDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const { close, inside, covered } = useScreen()
  const { coords } = useGeolocation()
  const location = useLocation()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [state, setState] = useState({ status: 'loading', resto: null })
  const [photos, setPhotos] = useState([])
  const [proposing, setProposing] = useState(false)
  const [notice, setNotice] = useState('')
  const [log, setLog] = useState(null) // fenêtre « J'y ai mangé » : { canReview }
  const [logged, setLogged] = useState(0) // change après un avis publié depuis le journal, pour recharger les avis
  const [week, setWeek] = useState(false)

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

  // Avis, actus et questions s'ouvrent dans la fiche ; en revenant, on retrouve la fiche où on l'avait laissée
  const view = VIEWS.find((v) => v === params.get('onglet'))
  const root = useRef(null)
  const place = useRef(0)
  const shown = useRef(view)
  useLayoutEffect(() => {
    if (shown.current === view) return
    const scroller = root.current?.closest('.over__body') || document.scrollingElement || document.documentElement
    if (view) place.current = scroller.scrollTop
    scroller.scrollTo({ top: view ? 0 : place.current, behavior: 'instant' })
    shown.current = view
  }, [view])

  const { status, resto: r } = state
  usePageTitle(r ? `${r.name}, ${r.location.city}` : status === 'missing' ? 'Page introuvable' : undefined)
  const page = close ? 'fiche' : 'wrap fade-in fiche'
  if (status === 'loading') {
    const hint = recall(id)
    return hint ? (
      <article className={page} aria-busy="true">
        <Head resto={hint} cuisines={null} close={close} />
        <Loader kind="rows" />
      </article>
    ) : (
      <Loader kind="fiche" />
    )
  }
  if (status === 'missing') return <NotFound />
  if (status === 'error') {
    return (
      <div className={page}>
        <p className="alert">Impossible de charger ce resto. Vérifie ta connexion, puis réessaie.</p>
        <button type="button" className="btn btn--primary" onClick={loadResto}>Réessayer</button>
      </div>
    )
  }

  const website = safeWebsite(r.website)
  const phone = r.phone_numbers?.[0]
  const cuisines = (r.cuisines || []).map((c) => c.cuisine_name).filter(Boolean)
  const traits = [r.halal_certificate && 'Halal', r.vegan && 'Option végé'].filter(Boolean)
  const canEdit = canEditResto(user, r)
  const isOwner = Boolean(user && (user.restos || []).includes(r._id))
  const community = r.community || {}
  const way = wayTo(coords, r)
  const away = way && distance(way.meters)
  const gate = { from: location.pathname + location.search, notice: 'Connecte-toi pour noter tes repas et proposer des restos.' }

  const open = (key) => setParams({ onglet: key })
  const backToFiche = () => (inside > 0 ? navigate(-1) : setParams({}, { replace: true }))
  // ?photos=1 : lien direct depuis les conseils au restaurateur et le bouton « + »
  const showPhotos = (on) => setParams((p) => { if (on) p.set('photos', '1'); else p.delete('photos'); return p }, { replace: true })
  const setCommunity = (next) => setState((s) => ({ ...s, resto: { ...s.resto, community: next } }))

  // l'avis n'est proposé que s'il n'existe pas déjà, et jamais sur son propre resto
  const openLog = async () => {
    if (!user) return navigate('/connexion', { state: gate })
    const mine = await api.get(`/restos/${r._id}/reviews/mine`).catch(() => null)
    setLog({ canReview: Boolean(mine) && !mine.data.review && !isOwner })
  }

  // depuis le fil, la première photo est déjà visible au-dessus de la feuille : on ne montre que les autres
  const shots = covered ? photos.slice(1) : photos

  return (
    <article className={page} ref={root}>
      {view && (
        <div className="fiche__view">
          <div className="fiche__back">
            <button type="button" className="btn btn--link" onClick={backToFiche}><ChevronLeftIcon /> {r.name}</button>
            {close && <button type="button" className="round-btn" onClick={close} aria-label="Fermer la fiche"><CloseIcon /></button>}
          </div>
          {view === 'avis' && <ReviewsSection key={logged} resto={r} onChange={loadResto} />}
          {view === 'actus' && <PostsTab resto={r} isOwner={isOwner} onChange={loadResto} />}
          {view === 'faq' && <QuestionsTab resto={r} isOwner={isOwner} onChange={loadResto} />}
        </div>
      )}

      <div className="fiche__main" hidden={Boolean(view)}>
        <Head resto={r} cuisines={cuisines} close={close}>
          <ShareButton className="round-btn" path={`/restos/${r._id}`} title={r.name} text={`${r.name}, ${r.location.city}`}>
            {(copied) => (copied ? <CheckCircleIcon /> : <ShareIcon />)}
          </ShareButton>
        </Head>

        <div className="acts">
          <a className="acts__go" href={mapsUrl(r)} onClick={track(r._id, 'directions')} target="_blank" rel="noopener noreferrer">
            <Dial bearing={way?.bearing} />
            <span><b>Y aller</b>{way ? walkText(way.meters) || `à ${away}` : r.location.city}</span>
          </a>
          {phone && <a className="act" href={`tel:${phone.replace(/[^\d+]/g, '')}`} onClick={track(r._id, 'phone')}><PhoneIcon /><span>Appeler</span></a>}
          <KeepButton resto={r} className="act" />
          <button type="button" className="act" onClick={openLog}><ForkIcon /><span>J’y étais</span></button>
        </div>

        {notice && (
          <p className="notice" role="status">
            {notice} <Link to={`${memberPath(user.username)}?onglet=journal`}>Voir mon journal</Link>
          </p>
        )}

        {(shots.length > 0 || user || !covered) && (
        <div className={shots.length ? 'shots' : 'shots shots--none'} tabIndex={shots.length ? 0 : undefined} aria-label="Photos">
          {shots.map((p) => (
            <figure key={p._id}>
              {isVideo(p.url) ? <video src={p.url} muted loop playsInline controls preload="metadata" /> : <Picture src={p.url} alt={p.caption || r.name} fallback={<DishArt kind={dishOf(r, cuisines)} />} />}
              {p.caption && <figcaption>{p.caption}</figcaption>}
            </figure>
          ))}
          {!photos.length && !covered && <DishArt kind={dishOf(r, cuisines)} />}
          {user && (
            <button type="button" className="shots__add" onClick={() => showPhotos(true)}>
              <CameraIcon /> {shots.length ? 'Ajouter' : photos.length ? 'Ajouter une photo' : 'Ajouter la première photo'}
            </button>
          )}
        </div>
        )}

        {r.friend_review && (
          <blockquote className="fiche__friend">
            <Avatar member={r.friend_review.user} size={44} />
            <p><Link to={memberPath(r.friend_review.user.username)}>{r.friend_review.user.username}</Link> a adoré<br /><span className="fiche__quote">« {r.friend_review.comment} »</span></p>
          </blockquote>
        )}

        {(isOwner || community.posts > 0 || community.following || r.has_owner) && (
          <section className="fiche__block" aria-labelledby="actus">
            <h2 id="actus">Quoi de neuf</h2>
            {community.latest ? (
              <button type="button" className="teaser" onClick={() => open('actus')}>
                <span className="tag">{POST_LABEL[community.latest.type]}</span>
                <span>{community.latest.text}</span>
              </button>
            ) : (
              <p className="fiche__sub">{isOwner ? 'Raconte un nouveau plat, un bon plan, une soirée.' : 'Suis ce resto : ses nouvelles arrivent dans « Abonnements ».'}</p>
            )}
            <div className="manage">
              {!isOwner && <FollowResto restoId={r._id} community={community} onChange={setCommunity} />}
              {isOwner && <button type="button" className="btn btn--primary btn--small" onClick={() => open('actus')}>Publier</button>}
              {!isOwner && community.posts > 1 && <button type="button" className="btn btn--link" onClick={() => open('actus')}>Voir les {community.posts} actus</button>}
            </div>
          </section>
        )}

        <ReviewsPeek key={logged} resto={r} onOpen={() => open('avis')} />

        <section className="fiche__block fiche__infos" aria-labelledby="infos">
          <h2 id="infos">Bon à savoir</h2>
          <div className="inforows">
            {traits.length > 0 && <Row icon={CheckCircleIcon}>{traits.join(', ')}</Row>}
            {hasHours(r.open_hours) && <Row icon={ClockIcon} onClick={() => setWeek((w) => !w)} aria-expanded={week}>{todayText(r.open_hours)}</Row>}
            {week && <OpeningHours hours={r.open_hours} />}
            <Row icon={MapPinIcon}>{r.location.street}, {r.location.zip} {r.location.city}{away && <small>à {away}</small>}</Row>
            {website && <Row icon={GlobeIcon} href={website} onClick={track(r._id, 'website')}>{host(website)}</Row>}
            <Row icon={AskIcon} onClick={() => open('faq')}>{community.questions > 0 ? many(community.questions, 'question') : 'Poser une question'}</Row>
            {user && <Row icon={FriendsIcon} onClick={() => setProposing(true)}>Proposer à un groupe</Row>}
          </div>
          <SourceNote resto={r} />
        </section>

        <RestoDescription description={r.description} />

        <div className="fiche__more">
          {canEdit && <Link to={`/restos/${r._id}/modifier`}>Modifier la fiche</Link>}
          {!canEdit && (r.verified || !r.source?.name) && <Link to={`/restos/${r._id}/corriger`}>Corriger ou compléter</Link>}
          <ReportButton resto={r} photo={photos[0]} />
          {user?.role === 'restaurateur' && r.has_owner && !isOwner && <Link to={`/restos/${r._id}/usurpation`}>C’est mon resto : contester</Link>}
        </div>
      </div>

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
