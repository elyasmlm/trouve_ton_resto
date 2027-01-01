import { useId, useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'
import { errorMessage } from '../api/errors.js'
import PasswordField from '../components/PasswordField.jsx'
import { LogoMark } from '../components/Icons.jsx'

const TABS = [
  ['user', 'Consommateur'],
  ['restaurateur', 'Restaurateur'],
]

export default function Register() {
  const { user, register } = useAuth()
  const location = useLocation()
  const nameId = useId()
  const mailId = useId()
  const [role, setRole] = useState(location.state?.role === 'restaurateur' ? 'restaurateur' : 'user')
  const [username, setUsername] = useState('')
  const [mail, setMail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [justRegistered, setJustRegistered] = useState(false)

  const from = location.state?.from || '/'
  const pro = role === 'restaurateur'
  // après une inscription : un restaurateur rattache ses restos, un consommateur règle ses goûts (sauf s'il venait d'une page précise)
  if (user) {
    if (justRegistered && user.role === 'restaurateur') return <Navigate to="/mes-restos?bienvenue=1" replace />
    return <Navigate to={justRegistered && !location.state?.from ? '/preferences' : from} replace />
  }

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    setJustRegistered(true)
    try {
      await register(username.trim(), mail.trim(), password, role)
    } catch (err) {
      setJustRegistered(false)
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <section className="auth fade-in wrap">
      <div className="card">
        <LogoMark className="auth__mark" />
        <h1>Bienvenue à table</h1>
        <p className="auth__sub">{pro ? 'Crée ton compte, puis rattache tes restaurants.' : 'Crée ton compte en 20 secondes.'}</p>
        <div className="authtabs" role="tablist" aria-label="Type de compte">
          {TABS.map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={role === key} onClick={() => setRole(key)}>
              {label}
            </button>
          ))}
        </div>
        <form className="form" onSubmit={submit}>
          <div className="field">
            <label htmlFor={nameId}>{pro ? 'Nom du profil' : 'Pseudo'}</label>
            <input
              id={nameId}
              autoComplete="username"
              autoCapitalize="none"
              minLength={3}
              maxLength={30}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
            {pro && <span className="field__hint">Le nom que verront les clients : celui de ton restaurant, de ton groupe ou ce que tu veux. Tu pourras le changer.</span>}
          </div>
          <div className="field">
            <label htmlFor={mailId}>Adresse mail</label>
            <input
              id={mailId}
              type="email"
              spellCheck={false}
              inputMode="email"
              autoComplete="email"
              value={mail}
              onChange={(e) => setMail(e.target.value)}
              required
            />
          </div>
          <PasswordField
            autoComplete="new-password"
            hint="8 caractères minimum."
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}
          <p className="field__hint">
            En créant un compte, tu acceptes les <Link to="/conditions">conditions d’utilisation</Link>. Ce que nous faisons de tes données :{' '}
            <Link to="/confidentialite">confidentialité</Link>.
          </p>
          <button className="btn btn--primary btn--block" disabled={busy}>
            {busy ? 'Création…' : pro ? 'Créer mon compte restaurateur' : 'Créer mon compte'}
          </button>
        </form>
      </div>
      <p className="auth__switch">
        Déjà inscrit ? <Link to="/connexion" state={{ from: location.state?.from }}>Connecte-toi</Link>
      </p>
    </section>
  )
}
