import { useId, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import BadgePicker from '../components/BadgePicker.jsx'

// Modifier le nom du profil : libre (pour un restaurateur, ce peut être le nom d'un groupe plutôt que d'un resto)
export default function ProfileEdit() {
  const { user, updateUser } = useAuth()
  const navigate = useNavigate()
  const id = useId()
  const [username, setUsername] = useState(user.username)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pro = user.role === 'restaurateur'
  const [params, setParams] = useSearchParams()
  const tab = params.get('onglet') === 'badges' ? 'badges' : 'profil'

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const res = await api.patch('/users/me', { username: username.trim() })
      updateUser(res.data.user)
      navigate('/compte')
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <section className="wrap fade-in" style={{ maxWidth: 560 }}>
      <div className="feed-head">
        <span className="eyebrow">Mon compte</span>
        <h1>Modifier mon profil</h1>
      </div>
      <div className="authtabs" role="tablist" aria-label="Personnalisation du profil">
        {[['profil', 'Profil'], ['badges', 'Badges']].map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setParams(key === 'badges' ? { onglet: key } : {}, { replace: true })}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'badges' ? (
        <BadgePicker />
      ) : (
      <form className="form" onSubmit={submit}>
        <div className="field">
          <label htmlFor={id}>{pro ? 'Nom du profil' : 'Pseudo'}</label>
          <input id={id} value={username} onChange={(e) => setUsername(e.target.value)} minLength={3} maxLength={30} autoCapitalize="none" required />
          {pro && <span className="field__hint">Le nom que verront les clients (par exemple dans tes réponses aux avis) : celui de ton restaurant, de ton groupe, ou ce que tu veux.</span>}
        </div>
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        <div className="prefs__actions">
          <button className="btn btn--primary" disabled={busy || username.trim() === user.username}>
            {busy ? 'Enregistrement…' : 'Enregistrer'}
          </button>
          <Link to="/compte" className="btn btn--link">
            Annuler
          </Link>
        </div>
      </form>
      )}
    </section>
  )
}
