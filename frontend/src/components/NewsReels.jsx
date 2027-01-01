import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api from '../api/client.js'
import { useAuth } from '../auth/useAuth.js'
import { useCommunity } from '../hooks/useCommunity.js'
import { useGeolocation } from '../hooks/useGeolocation.js'
import { useOnScreen } from '../hooks/useOnScreen.js'
import { dishOf } from '../utils/dish.js'
import { ago, POST_LABEL, postDay } from '../utils/posts.js'
import { wayTo } from '../utils/way.js'
import { HeartIcon } from './Icons.jsx'
import KeepButton from './KeepButton.jsx'
import Loader from './Loader.jsx'
import { GoButton, ReelMedia, ReelShare } from './ReelCard.jsx'

function NewsReel({ post }) {
  const navigate = useNavigate()
  const root = useRef(null)
  const visible = useOnScreen(root)
  const { coords } = useGeolocation()
  const [like, setLike] = useState({ likes: post.likes, liked: post.liked })
  const r = post.resto
  const to = `/restos/${r._id}?onglet=actus`
  const day = postDay(post)
  const photos = post.photo ? [post.photo] : r.cover ? [{ url: r.cover }] : []
  const toggle = async () => {
    const before = like
    setLike({ liked: !like.liked, likes: like.likes + (like.liked ? -1 : 1) })
    await api[like.liked ? 'delete' : 'put'](`/restos/${r._id}/posts/${post._id}/like`).then((res) => setLike(res.data)).catch(() => setLike(before))
  }
  return (
    <article ref={root} className={visible ? 'reel is-visible' : 'reel'} aria-label={`${r.name} : ${POST_LABEL[post.type]}`}>
      <ReelMedia resto={r} kind={dishOf(r)} photos={photos} visible={visible} slide={0} onSlide={() => {}} onOpen={() => navigate(to)} />
      <div className="reel__scrim" />
      <Link to={to} className="reel__info">
        <span className="reel__why"><b>{POST_LABEL[post.type]}</b>, {ago(post.created_at)}</span>
        <h2>{r.name}</h2>
        <span className="reel__text">{post.text}</span>
        {day && <span className="reel__day">{day}</span>}
      </Link>
      <div className="reel__rail">
        <button type="button" className={`reel__act ${like.liked ? 'is-liked' : ''}`} aria-pressed={like.liked} onClick={toggle} aria-label={`J’aime la nouvelle de ${r.name}`}><HeartIcon /><span>{like.likes || 'J’aime'}</span></button>
        <KeepButton resto={r} className="reel__act" />
        <ReelShare resto={r} />
        <GoButton resto={r} way={wayTo(coords, r)} />
      </div>
    </article>
  )
}

// « Abonnements » : les nouvelles des restos suivis, dans le même fil plein écran
export default function NewsReels() {
  const { user } = useAuth()
  const { status, items, more, load, loadMore } = useCommunity({ followed: true, enabled: Boolean(user) })
  const scroller = useRef(null)
  const sentinel = useRef(null)
  useEffect(() => {
    if (!sentinel.current || typeof IntersectionObserver === 'undefined') return undefined
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && loadMore(), { root: scroller.current, rootMargin: '0px 0px 120% 0px' })
    io.observe(sentinel.current)
    return () => io.disconnect()
  }, [more, loadMore, items.length])

  const end = (title, text, action) => (
    <div className="reel reel--status">
      <h2>{title}</h2>
      <p>{text}</p>
      {action}
    </div>
  )
  return (
    <div className="reels" ref={scroller} tabIndex={0} role="feed" aria-busy={status === 'loading'} aria-label="Nouvelles des restos suivis">
      {!user ? (
        end('Suis tes restos préférés', 'Leurs nouveaux plats, bons plans et soirées arrivent ici.', <Link to="/connexion" state={{ from: '/?fil=abonnements' }} className="btn btn--primary">Me connecter</Link>)
      ) : status === 'loading' ? (
        <div className="reel"><Loader kind="reel" /></div>
      ) : status === 'error' ? (
        end('Les nouvelles n’ont pas pu charger', 'Vérifie ta connexion, puis réessaie.', <button type="button" className="btn btn--primary" onClick={load}>Réessayer</button>)
      ) : (
        <>
          {items.map((p) => <NewsReel key={p._id} post={p} />)}
          {more ? <div ref={sentinel} className="reel"><Loader kind="reel" /></div> : end(
            items.length ? 'Tu es à jour' : 'Rien de neuf pour l’instant',
            items.length ? 'Suis d’autres restos depuis leur fiche pour en voir plus.' : 'Suis un resto depuis sa fiche : ses nouveaux plats et bons plans arrivent ici.',
            <Link to="/communaute" className="btn btn--primary">Découvrir ce qui se passe</Link>,
          )}
        </>
      )}
    </div>
  )
}
