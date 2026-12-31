import { useCallback, useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import Avatar from '../components/Avatar.jsx'
import JournalList from '../components/JournalList.jsx'
import Loader from '../components/Loader.jsx'
import MemberLink from '../components/MemberLink.jsx'
import MiniResto from '../components/MiniResto.jsx'
import ReportButton from '../components/ReportButton.jsx'
import ShareButton from '../components/ShareButton.jsx'
import Showcase from '../components/Showcase.jsx'
import Stars from '../components/Stars.jsx'
import { Banner } from '../components/StyleForm.jsx'
import { accentOf } from '../utils/style.js'
import { usePages } from '../hooks/usePages.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { memberPath } from '../utils/members.js'
import NotFound from './NotFound.jsx'

const TABS = [['profil', 'Profil'], ['journal', 'Journal'], ['avis', 'Avis'], ['listes', 'Listes']]
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`

function Follow({ username, relation, onChange }) {
  const { user } = useAuth()
  const [busy, setBusy] = useState(false)
  if (relation.me) return <Link to="/compte/profil" className="btn btn--secondary btn--small">Modifier mon profil</Link>
  if (!user) return <Link to="/connexion" state={{ from: memberPath(username), notice: 'Connecte-toi pour suivre un membre.' }} className="btn btn--primary btn--small">Suivre</Link>
  const toggle = async () => {
    setBusy(true)
    await api[relation.following ? 'delete' : 'put'](`/members/${encodeURIComponent(username)}/follow`).then((res) => onChange(res.data.relation)).catch(() => {})
    setBusy(false)
  }
  return (
    <button type="button" className={`btn btn--small ${relation.following ? 'btn--secondary' : 'btn--primary'}`} aria-pressed={relation.following} disabled={busy} onClick={toggle}>
      {relation.friends ? 'Amis ✓' : relation.following ? 'Suivi ✓' : relation.follows_you ? 'Suivre en retour' : 'Suivre'}
    </button>
  )
}

function Reviews({ username }) {
  const reviews = usePages(`/members/${encodeURIComponent(username)}/reviews`)
  if (reviews.status === 'loading') return <Loader kind="rows" />
  if (reviews.status !== 'ok') return <p className="alert">Impossible de charger les avis.</p>
  if (!reviews.items.length) return <p className="detail__muted">Aucun avis pour le moment.</p>
  return (
    <>
      <ol className="journal">
        {reviews.items.map((r) => (
          <li key={r._id}>
            <article className="entry">
              <MiniResto resto={r.resto} />
              <div>
                <Stars value={r.rating} />
                <time dateTime={r.date}>{new Date(r.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</time>
                {r.comment && <p>{r.comment}</p>}
              </div>
            </article>
          </li>
        ))}
      </ol>
      {reviews.more && <button type="button" className="btn btn--secondary" onClick={reviews.loadMore}>Voir plus</button>}
    </>
  )
}

function People({ username, kind }) {
  const people = usePages(`/members/${encodeURIComponent(username)}/${kind}`)
  if (people.status === 'loading') return <Loader kind="rows" />
  if (people.status !== 'ok') return <p className="alert">Impossible de charger cette liste.</p>
  return (
    <>
      <h2>{kind === 'followers' ? 'Abonnés' : 'Abonnements'}</h2>
      {people.items.length === 0 && <p className="detail__muted">Personne pour le moment.</p>}
      <ul className="people">
        {people.items.map((m) => (
          <li key={m.username}><MemberLink member={m} /></li>
        ))}
      </ul>
      {people.more && <button type="button" className="btn btn--secondary" onClick={people.loadMore}>Voir plus</button>}
    </>
  )
}

function Overview({ data }) {
  const { favorites, ratings, cuisines, relation } = data
  const most = Math.max(1, ...ratings.map((r) => r.count))
  const rated = ratings.some((r) => r.count > 0)
  return (
    <>
      <section className="detail__sec">
        <h2>Restos préférés</h2>
        {favorites.length > 0 ? (
          <div className="posters">{favorites.map((r) => <MiniResto key={r._id} resto={r} />)}</div>
        ) : (
          <p className="detail__muted">{relation.me ? <Link to="/compte/profil">Choisis tes 4 restos préférés</Link> : 'Pas encore choisis.'}</p>
        )}
      </section>
      {rated && (
        <section className="detail__sec">
          <h2>Ses notes</h2>
          <div className="histo" role="img" aria-label={ratings.map((r) => `${r.stars} étoiles : ${r.count}`).join(', ')}>
            {ratings.map((r) => (
              <span key={r.stars} title={`${r.stars} ★ : ${r.count}`}>
                <i style={{ height: `${(r.count / most) * 100}%` }} />
                <small>{r.stars} ★</small>
              </span>
            ))}
          </div>
        </section>
      )}
      {cuisines.length > 0 && (
        <section className="detail__sec">
          <h2>Cuisines favorites</h2>
          <div className="traits">{cuisines.map((c) => <span className="trait" key={c}>{c}</span>)}</div>
        </section>
      )}
    </>
  )
}

// Profil public d'un membre
export default function Member() {
  const { username } = useParams()
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const tab = params.get('onglet') || 'profil'
  const [state, setState] = useState({ status: 'loading', data: null, error: '' })

  const load = useCallback(() => {
    api
      .get(`/members/${encodeURIComponent(username)}`)
      .then((res) => setState({ status: 'ok', data: res.data, error: '' }))
      .catch((err) => setState({ status: err.response?.status === 404 ? 'missing' : 'error', data: null, error: errorMessage(err) }))
  }, [username])

  useEffect(() => {
    setState({ status: 'loading', data: null, error: '' })
    load()
  }, [load, user?._id])

  usePageTitle(state.status === 'missing' ? 'Page introuvable' : username)
  if (state.status === 'loading') return <Loader />
  if (state.status === 'missing') return <NotFound />
  if (state.status === 'error') return <p className="alert wrap">{state.error}</p>

  const { member, relation, counts, journal, lists } = state.data
  const { bio, city, links = [] } = member.profile
  const accent = accentOf(member.profile.style)
  const open = (key) => setParams(key === 'profil' ? {} : { onglet: key }, { replace: true })

  return (
    <article className="wrap fade-in member" style={{ maxWidth: 760, ...(accent && { '--accent': accent }) }} data-accent={accent ? '' : undefined}>
      <Banner style={member.profile.style} />
      <header className="member__head">
        <Avatar member={member} size={92} />
        <div>
          <h1>{member.username} <Showcase badges={member.badges} size={38} /></h1>
          <p className="member__meta">
            {[city, `niveau ${member.level}`, member.role === 'restaurateur' && 'restaurateur', relation.follows_you && 'te suit'].filter(Boolean).join(' · ')}
          </p>
          {bio && <p className="member__bio">{bio}</p>}
          {links.length > 0 && (
            <p className="member__links">
              {links.map((l) => <a key={l} href={l} target="_blank" rel="noopener noreferrer nofollow ugc">{l.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')}</a>)}
            </p>
          )}
          <div className="manage">
            <Follow username={member.username} relation={relation} onChange={load} />
            <ShareButton path={memberPath(member.username)} title={member.username} text={`Le profil de ${member.username}`} />
            {!relation.me && <ReportButton member={member} />}
          </div>
        </div>
      </header>

      <div className="stats stats--wrap">
        <div className="stat"><strong>{counts.restos}</strong><span>Restos</span></div>
        {journal && <div className="stat"><strong>{journal.year}</strong><span>Cette année</span></div>}
        <button type="button" className="stat stat--link" onClick={() => open('followers')} disabled={!user}><strong>{counts.followers}</strong><span>{counts.followers > 1 ? 'Abonnés' : 'Abonné'}</span></button>
        <button type="button" className="stat stat--link" onClick={() => open('following')} disabled={!user}><strong>{counts.following}</strong><span>Suivis</span></button>
      </div>

      <div className="authtabs member__tabs" role="tablist" aria-label={`Profil de ${member.username}`}>
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => open(key)}>{label}</button>
        ))}
      </div>

      {tab === 'journal' ? (
        <JournalList username={member.username} mine={relation.me} />
      ) : tab === 'avis' ? (
        <Reviews username={member.username} />
      ) : tab === 'listes' ? (
        lists.length ? (
          <ul className="mine">
            {lists.map((l) => (
              <li key={l._id}>
                <div><b>{l.name}</b><small>{plural(l.count, 'resto')}</small></div>
                <Link to={`/listes/${l._id}`} className="btn btn--secondary btn--small">Voir</Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="detail__muted">{relation.me ? 'Rends une liste publique pour qu’elle apparaisse ici.' : 'Aucune liste publique.'}</p>
        )
      ) : (tab === 'followers' || tab === 'following') && user ? (
        <People key={tab} username={member.username} kind={tab} />
      ) : (
        <Overview data={state.data} />
      )}
    </article>
  )
}
