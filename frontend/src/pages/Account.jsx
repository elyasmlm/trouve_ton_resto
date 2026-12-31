import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import Avatar from '../components/Avatar.jsx'
import LegalLinks from '../components/LegalLinks.jsx'
import Showcase from '../components/Showcase.jsx'
import { memberPath } from '../utils/members.js'

const ROLES = { user: 'Membre', premium: 'Membre premium', restaurateur: 'Restaurateur', admin: 'Admin' }

export default function Account() {
  const { user, logout, updateUser } = useAuth()
  const navigate = useNavigate()

  const [error, setError] = useState('')
  const [progress, setProgress] = useState(null)

  useEffect(() => {
    api
      .get('/users/me/progress')
      .then((res) => setProgress(res.data))
      .catch(() => {}) // le profil reste utilisable sans : on garde les valeurs connues
  }, [])

  const becomeRestaurateur = async () => {
    if (!window.confirm('Passer ton compte en restaurateur ? Tes listes, avis et préférences sont conservés. Tu ne pourras pas revenir en arrière toi-même.')) return
    setError('')
    try {
      updateUser((await api.post('/users/me/restaurateur')).data.user)
      navigate('/mes-restos?bienvenue=1')
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const leave = () => {
    navigate('/')
    logout()
  }

  return (
    <section className="fade-in wrap" style={{ maxWidth: 560 }}>
      <div className="profile">
        <Avatar member={user} size={104} />
        <h1 style={{ fontSize: '2rem' }}>
          {user.username}{' '}
          <Showcase size={44} badges={(user.showcase || []).map((code) => progress?.badges.find((b) => b.code === code && b.unlocked_at)).filter(Boolean)} />
        </h1>
        <p className="profile__mail">{user.mail}</p>
        {!user.mail_verified && (
          <p className="notice">
            <Link to="/compte/securite">Confirme ton adresse mail</Link> pour pouvoir publier et récupérer ton compte.
          </p>
        )}
        <span className="tag">{ROLES[user.role] || 'Membre'}</span>
      </div>
      <div className="stats">
        <div className="stat">
          <strong>{progress?.level ?? user.level ?? 1}</strong>
          <span>{progress?.grade ?? 'Niveau'}</span>
        </div>
        <div className="stat">
          <strong>{progress?.xp ?? user.exp_points ?? 0}</strong>
          <span>Points</span>
        </div>
        <Link to="/badges" className="stat stat--link">
          <strong>{progress ? progress.badges.filter((b) => b.unlocked_at).length : (user.badges?.length ?? 0)}</strong>
          <span>Badges</span>
        </Link>
      </div>
      {user.role === 'restaurateur' && (
        <Link to="/mes-restos" className="btn btn--primary btn--block" style={{ marginBottom: 12 }}>
          Mes restaurants
        </Link>
      )}
      <Link to={memberPath(user.username)} className={`btn btn--block ${user.role === 'restaurateur' ? 'btn--secondary' : 'btn--primary'}`} style={{ marginBottom: 12 }}>
        Voir mon profil
      </Link>
      <Link to={`${memberPath(user.username)}?onglet=journal`} className="btn btn--secondary btn--block" style={{ marginBottom: 12 }}>
        Mon journal
      </Link>
      <Link to="/communaute" className="btn btn--secondary btn--block" style={{ marginBottom: 12 }}>
        La vie des restos
      </Link>
      <Link to="/listes" className="btn btn--secondary btn--block only-phone" style={{ marginBottom: 12 }}>
        Mes listes
      </Link>
      <Link to="/groupes" className="btn btn--secondary btn--block" style={{ marginBottom: 12 }}>
        Groupes de graille
      </Link>
      <Link to="/amis" className="btn btn--secondary btn--block only-wide" style={{ marginBottom: 12 }}>
        Amis
      </Link>
      <Link to="/compte/profil" className="btn btn--secondary btn--block" style={{ marginBottom: 12 }}>
        Modifier mon profil
      </Link>
      <Link to="/preferences" className="btn btn--secondary btn--block" style={{ marginBottom: 12 }}>
        Modifier mes préférences
      </Link>
      <Link to="/compte/algorithme" className="btn btn--secondary btn--block" style={{ marginBottom: 12 }}>
        Mon algorithme
      </Link>
      <Link to="/compte/securite" className="btn btn--secondary btn--block" style={{ marginBottom: 12 }}>
        Connexion et sécurité
      </Link>
      {user.role === 'admin' && (
        <Link to="/admin" className="btn btn--secondary btn--block" style={{ marginBottom: 12 }}>
          Espace admin
        </Link>
      )}
      {user.role === 'user' && (
        <button type="button" className="btn btn--secondary btn--block" style={{ marginBottom: 12 }} onClick={becomeRestaurateur}>
          J’ai un restaurant
        </button>
      )}
      <button type="button" className="btn btn--secondary btn--block" onClick={leave}>
        Me déconnecter
      </button>
      <LegalLinks className="legal-links only-phone" />

      {error && (
        <p className="alert" role="alert" style={{ marginTop: 12 }}>
          {error}
        </p>
      )}
    </section>
  )
}