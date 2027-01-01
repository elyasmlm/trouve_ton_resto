import { useId, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import PasswordField from '../components/PasswordField.jsx'
import { LogoMark } from '../components/Icons.jsx'

// Mot de passe oublié : on demande un code par e-mail, puis on le saisit avec le nouveau mot de passe
export default function ForgotPassword() {
  const navigate = useNavigate()
  const location = useLocation()
  const mailId = useId()
  const codeId = useId()
  const [mail, setMail] = useState(location.state?.mail || '')
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const run = async (action) => {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const ask = (e) => {
    e.preventDefault()
    run(async () => {
      await api.post('/auth/forgot-password', { mail: mail.trim() })
      setSent(true)
    })
  }

  const change = (e) => {
    e.preventDefault()
    run(async () => {
      await api.post('/auth/reset-password', { mail: mail.trim(), code, password })
      navigate('/connexion', { replace: true, state: { notice: 'Mot de passe changé. Connecte-toi avec le nouveau.' } })
    })
  }

  return (
    <section className="auth fade-in wrap">
      <div className="card">
        <LogoMark className="auth__mark" />
        <h1>Mot de passe oublié</h1>
        <p className="auth__sub">
          {sent ? `Si un compte existe pour ${mail.trim()}, un code vient de partir. Il est valable 15 minutes.` : 'On t’envoie un code par e-mail pour en choisir un nouveau.'}
        </p>
        <form className="form" onSubmit={sent ? change : ask}>
          {sent ? (
            <>
              <div className="field">
                <label htmlFor={codeId}>Code reçu</label>
                <input id={codeId} inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.trim())} placeholder="123456" required />
              </div>
              <PasswordField label="Nouveau mot de passe" autoComplete="new-password" hint="8 caractères minimum." value={password} onChange={(e) => setPassword(e.target.value)} />
            </>
          ) : (
            <div className="field">
              <label htmlFor={mailId}>Adresse mail</label>
              <input id={mailId} type="email" spellCheck={false} inputMode="email" autoComplete="email" value={mail} onChange={(e) => setMail(e.target.value)} required />
            </div>
          )}
          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}
          <button className="btn btn--primary btn--block" disabled={busy}>
            {busy ? 'Un instant…' : sent ? 'Changer mon mot de passe' : 'Recevoir un code'}
          </button>
          {sent && (
            <button type="button" className="btn btn--link" onClick={() => { setSent(false); setCode(''); setError('') }}>
              Demander un autre code
            </button>
          )}
        </form>
      </div>
      <p className="auth__switch">
        <Link to="/connexion">Retour à la connexion</Link>
      </p>
    </section>
  )
}
