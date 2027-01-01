import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import api from '../api/client.js'
import { useAuth } from '../auth/useAuth.js'
import Avatar from '../components/Avatar.jsx'
import { ChevronRightIcon, GearIcon, ShopIcon } from '../components/Icons.jsx'
import JournalList from '../components/JournalList.jsx'
import Kept from '../components/Kept.jsx'
import MemberReviews from '../components/MemberReviews.jsx'
import Showcase from '../components/Showcase.jsx'
import { memberPath } from '../utils/members.js'
import { number } from '../utils/resto.js'

const VIEWS = [['gardes', 'Gardés'], ['journal', 'Journal'], ['avis', 'Avis']]

// « Moi » : ce que j'ai gardé, mangé et noté. Tout ce qui se règle est dans Réglages.
export default function Account() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const [progress, setProgress] = useState(null)
  const view = VIEWS.some(([key]) => key === params.get('onglet')) ? params.get('onglet') : 'gardes'

  useEffect(() => {
    api.get('/users/me/progress').then((res) => setProgress(res.data)).catch(() => {}) // le profil reste utilisable sans : on garde les valeurs connues
  }, [])

  const badges = progress?.badges || []
  const unlocked = progress ? badges.filter((b) => b.unlocked_at).length : user.badges?.length || 0
  const level = progress?.level ?? user.level ?? 1
  return (
    <section className="wrap fade-in me-page">
      <header className="me-page__head">
        <Link to={memberPath(user.username)} className="me-page__who">
          <Avatar member={user} size={72} />
          <span>
            <h1>{user.username}</h1>
            <small>Voir mon profil</small>
          </span>
        </Link>
        <Showcase size={34} badges={(user.showcase || []).map((code) => badges.find((b) => b.code === code && b.unlocked_at)).filter(Boolean)} />
        <Link to="/reglages" className="icon-btn only-wide" aria-label="Réglages"><GearIcon /></Link>
      </header>
      {!user.mail_verified && (
        <p className="notice">
          <Link to="/compte/securite">Confirme ton adresse mail</Link> pour pouvoir publier et récupérer ton compte.
        </p>
      )}
      {user.role === 'restaurateur' && (
        <Link to="/mes-restos" className="me-page__link me-page__link--main"><ShopIcon /><span>Mes restaurants</span><ChevronRightIcon /></Link>
      )}
      <Link to="/badges" className="me-page__link">
        <span>
          <b>{progress?.grade ? `${progress.grade}, niveau ${level}` : `Niveau ${level}`}</b>
          <small>{number(progress?.xp ?? user.exp_points ?? 0)} points, {unlocked} badge{unlocked > 1 ? 's' : ''}</small>
          {progress?.next_level_xp && <span className="me-page__bar"><i style={{ width: `${Math.round(((progress.xp - progress.level_xp) / (progress.next_level_xp - progress.level_xp)) * 100)}%` }} /></span>}
        </span>
        <ChevronRightIcon />
      </Link>

      <div className="seg" role="tablist" aria-label="Mes restos" style={{ '--at': VIEWS.findIndex(([key]) => key === view) }}>
        {VIEWS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={view === key} onClick={() => setParams(key === 'gardes' ? {} : { onglet: key }, { replace: true })}>{label}</button>
        ))}
      </div>
      {view === 'gardes' && <Kept />}
      {view === 'journal' && <JournalList username={user.username} mine />}
      {view === 'avis' && <MemberReviews username={user.username} empty="Pas encore d’avis. Note un resto que tu as testé depuis sa fiche." />}
    </section>
  )
}
