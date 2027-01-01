import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client.js'
import Avatar from '../components/Avatar.jsx'
import { ChevronRightIcon, FriendsIcon, PlusIcon, SearchIcon } from '../components/Icons.jsx'
import Loader from '../components/Loader.jsx'
import MemberLink from '../components/MemberLink.jsx'
import { Thumb } from '../components/RestoRow.jsx'
import VoteCard from '../components/VoteCard.jsx'
import { dishOf } from '../utils/dish.js'
import { memberPath } from '../utils/members.js'
import { ago } from '../utils/posts.js'

const PAGE = 20
const did = (a) => (a.rating >= 4 ? 'a adoré' : a.type === 'visit' ? 'a testé' : 'a donné son avis sur')

// Ce que font les amis : leurs votes en cours, les groupes, et où ils ont mangé
export default function Friends() {
  const [q, setQ] = useState('')
  const [found, setFound] = useState(null)
  const [feed, setFeed] = useState({ status: 'loading', items: [], more: false })
  const [groups, setGroups] = useState([])
  const [votes, setVotes] = useState([])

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
    api.get('/groups').then((res) => setGroups(res.data.items)).catch(() => {})
    api.get('/groups/outings/votes').then((res) => setVotes(res.data.items)).catch(() => {})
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
    <section className="wrap fade-in social">
      <h1>Amis</h1>
      <div className="sbar">
        <SearchIcon />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Trouver quelqu’un par son pseudo" aria-label="Trouver quelqu’un par son pseudo" autoComplete="off" autoCapitalize="none" spellCheck={false} />
      </div>
      {found && (
        <ul className="people">
          {found.length === 0 && <li>Personne avec ce pseudo.</li>}
          {found.map((m) => <li key={m.username}><MemberLink member={m} /></li>)}
        </ul>
      )}

      {votes.map((o) => <VoteCard key={o._id} outing={o} />)}

      <h2>Mes groupes</h2>
      <ul className="menu-list">
        {groups.map((g) => (
          <li key={g._id}>
            <Link to={`/groupes/${g._id}`}>
              <FriendsIcon />
              <span>{g.name}<small>{g.members} membre{g.members > 1 ? 's' : ''}{g.open > 0 && `, ${g.open} sortie${g.open > 1 ? 's' : ''} en cours`}</small></span>
              {g.unread > 0 ? <b className="count" aria-label={`${g.unread} message${g.unread > 1 ? 's' : ''} non lu${g.unread > 1 ? 's' : ''}`}>{g.unread}</b> : <ChevronRightIcon />}
            </Link>
          </li>
        ))}
        <li><Link to="/groupes"><PlusIcon /><span>Nouveau groupe</span><ChevronRightIcon /></Link></li>
      </ul>

      <h2>Ça bouge</h2>
      {feed.status === 'loading' && <Loader kind="rows" />}
      {feed.status === 'error' && <p className="alert">Impossible de charger l’activité.</p>}
      {feed.status === 'ok' && feed.items.length === 0 && <p className="social__empty">Suis des membres pour voir où ils mangent. Quand vous vous suivez tous les deux, vous êtes amis.</p>}
      <ol className="moves">
        {feed.items.map((a) => (
          <li key={a._id}>
            <Link to={memberPath(a.member.username)} aria-label={`Profil de ${a.member.username}`}><Avatar member={a.member} size={44} /></Link>
            <Link to={`/restos/${a.resto._id}`}>
              <span>
                <span><b>{a.member.username}</b> {did(a)} {a.resto.name}</span>
                {a.note && <q>{a.note}</q>}
                <small>{[ago(a.at), a.again && 'veut y retourner'].filter(Boolean).join(', ')}</small>
              </span>
              <Thumb src={a.resto.thumb} kind={dishOf(a.resto)} />
            </Link>
          </li>
        ))}
      </ol>
      {feed.more && <button type="button" className="btn btn--secondary" onClick={() => load(feed.items.at(-1).at)}>Voir plus</button>}
    </section>
  )
}
