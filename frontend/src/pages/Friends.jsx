import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client.js'
import { useAuth } from '../auth/useAuth.js'
import Loader from '../components/Loader.jsx'
import MemberLink from '../components/MemberLink.jsx'
import MiniResto from '../components/MiniResto.jsx'
import Stars from '../components/Stars.jsx'
import { dayLabel, memberPath } from '../utils/members.js'

const PAGE = 20

// Ce que font les membres suivis, et la recherche d'autres membres
export default function Friends() {
  const { user } = useAuth()
  const [q, setQ] = useState('')
  const [found, setFound] = useState(null)
  const [feed, setFeed] = useState({ status: 'loading', items: [], more: false })

  const load = useCallback(async (before) => {
    try {
      const { items } = (await api.get('/activity', { params: before ? { before } : {} })).data
      setFeed((f) => ({ status: 'ok', items: before ? [...f.items, ...items] : items, more: items.length === PAGE }))
    } catch {
      setFeed((f) => ({ ...f, status: 'error' }))
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (q.trim().length < 2) return setFound(null)
    let cancelled = false
    const show = (list) => !cancelled && setFound(list)
    const timer = setTimeout(() => api.get('/members', { params: { q: q.trim() } }).then((res) => show(res.data.items)).catch(() => show([])), 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [q])

  return (
    <section className="wrap fade-in" style={{ maxWidth: 720 }}>
      <div className="feed-head">
        <span className="eyebrow">La communauté</span>
        <h1>Amis</h1>
        <Link to="/groupes" className="btn btn--primary btn--small" style={{ justifySelf: 'start', margin: '10px 0' }}>Groupes de graille</Link>
        <p>Suis des membres pour voir où ils mangent. Quand vous vous suivez tous les deux, vous êtes amis. <Link to={memberPath(user.username)}>Voir mon profil</Link></p>
        <p><Link to="/communaute">La vie des restos</Link> : ce que publient les restaurateurs.</p>
      </div>
      <div className="field">
        <label htmlFor="find-member">Trouver quelqu’un</label>
        <input id="find-member" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Début de son pseudo" autoComplete="off" autoCapitalize="none" />
      </div>
      {found && (
        <ul className="people">
          {found.length === 0 && <li>Personne avec ce pseudo.</li>}
          {found.map((m) => <li key={m.username}><MemberLink member={m} /></li>)}
        </ul>
      )}

      <h2 style={{ marginTop: 24 }}>Activité</h2>
      {feed.status === 'loading' && <Loader kind="rows" />}
      {feed.status === 'error' && <p className="alert">Impossible de charger l’activité.</p>}
      {feed.status === 'ok' && feed.items.length === 0 && <p className="detail__muted">Rien pour l’instant : suis quelqu’un pour remplir ce fil.</p>}
      <ol className="journal">
        {feed.items.map((a) => (
          <li key={a._id}>
            <article className="entry">
              <MiniResto resto={a.resto} />
              <div>
                <MemberLink member={a.member} size={28} />
                <span>{a.type === 'visit' ? `y a mangé, ${dayLabel(a.day)}` : 'a donné son avis'}</span>
                {a.rating && <Stars value={a.rating} />}
                {a.again && <span className="trait">Y retourne</span>}
                {a.note && <p>{a.note}</p>}
              </div>
            </article>
          </li>
        ))}
      </ol>
      {feed.more && <button type="button" className="btn btn--secondary" onClick={() => load(feed.items.at(-1).at)}>Voir plus</button>}
    </section>
  )
}
