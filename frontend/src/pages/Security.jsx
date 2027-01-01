import { useId, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import PasswordField from '../components/PasswordField.jsx'
import { ask } from '../utils/ask.js'

// État commun aux deux formulaires : occupé, erreur, message de réussite
function useAction() {
  const [state, setState] = useState({ busy: false, error: '', done: '' })
  const run = async (action) => {
    setState({ busy: true, error: '', done: '' })
    try {
      setState({ busy: false, error: '', done: (await action()) || '' })
    } catch (err) {
      setState({ busy: false, error: errorMessage(err), done: '' })
    }
  }
  return [state, run]
}

function Feedback({ state }) {
  if (state.error) return <p className="alert" role="alert">{state.error}</p>
  return state.done ? <p className="notice" role="status">{state.done}</p> : null
}

function MailSection() {
  const { user, updateUser } = useAuth()
  const mailId = useId()
  const codeId = useId()
  const [target, setTarget] = useState('') // l'adresse à laquelle un code vient de partir
  const [changing, setChanging] = useState(false)
  const [mail, setMail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [state, run] = useAction()

  const send = (body, to) =>
    run(async () => {
      await api.post('/users/me/mail/code', body)
      setTarget(to)
      setPassword('')
    })

  const confirm = (e) => {
    e.preventDefault()
    run(async () => {
      updateUser((await api.post('/users/me/mail/confirm', { code })).data.user)
      setTarget('')
      setCode('')
      setMail('')
      setChanging(false)
      return 'Adresse confirmée, merci !'
    })
  }

  return (
    <section className="chart">
      <h2>Adresse mail</h2>
      <p style={{ marginBottom: 12 }}>
        {user.mail} <span className="tag">{user.mail_verified ? 'Confirmée' : 'À confirmer'}</span>
      </p>
      {target ? (
        <form className="form" onSubmit={confirm}>
          <p>Un code vient de partir à {target}. Il est valable 30 minutes.</p>
          <div className="field">
            <label htmlFor={codeId}>Code reçu</label>
            <input id={codeId} inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.trim())} placeholder="123456" required />
          </div>
          <Feedback state={state} />
          <button className="btn btn--primary" disabled={state.busy}>Confirmer</button>
          <button type="button" className="btn btn--link" onClick={() => setTarget('')}>Annuler</button>
        </form>
      ) : changing ? (
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            send({ mail: mail.trim(), password }, mail.trim())
          }}
        >
          <div className="field">
            <label htmlFor={mailId}>Nouvelle adresse</label>
            <input id={mailId} type="email" spellCheck={false} inputMode="email" autoComplete="email" value={mail} onChange={(e) => setMail(e.target.value)} required />
          </div>
          <PasswordField autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <Feedback state={state} />
          <button className="btn btn--primary" disabled={state.busy}>Recevoir un code</button>
          <button type="button" className="btn btn--link" onClick={() => setChanging(false)}>Annuler</button>
        </form>
      ) : (
        <>
          <Feedback state={state} />
          <div className="prefs__actions">
            {!user.mail_verified && (
              <button type="button" className="btn btn--primary" disabled={state.busy} onClick={() => send({}, user.mail)}>
                Confirmer mon adresse
              </button>
            )}
            <button type="button" className="btn btn--secondary" onClick={() => setChanging(true)}>Changer d’adresse</button>
          </div>
        </>
      )}
    </section>
  )
}

function PasswordSection() {
  const { updateUser } = useAuth()
  const [password, setPassword] = useState('')
  const [fresh, setFresh] = useState('')
  const [state, run] = useAction()

  const submit = (e) => {
    e.preventDefault()
    run(async () => {
      updateUser((await api.put('/users/me/password', { password, new_password: fresh })).data.user)
      setPassword('')
      setFresh('')
      return 'Mot de passe changé. Tes autres appareils sont déconnectés.'
    })
  }

  return (
    <section className="chart">
      <h2>Mot de passe</h2>
      <form className="form" onSubmit={submit}>
        <PasswordField label="Mot de passe actuel" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <PasswordField label="Nouveau mot de passe" autoComplete="new-password" hint="8 caractères minimum." value={fresh} onChange={(e) => setFresh(e.target.value)} />
        <Feedback state={state} />
        <button className="btn btn--primary" disabled={state.busy}>Changer mon mot de passe</button>
      </form>
    </section>
  )
}

export default function Security() {
  const { logoutEverywhere } = useAuth()
  const navigate = useNavigate()
  const [state, run] = useAction()

  const leaveEverywhere = async () => {
    if (!(await ask('Te déconnecter de tous tes appareils ?', { text: 'Il faudra te reconnecter partout.', action: 'Me déconnecter' }))) return
    run(async () => {
      await logoutEverywhere()
      navigate('/')
    })
  }

  return (
    <section className="wrap fade-in" style={{ maxWidth: 560 }}>
      <div className="feed-head">
        <h1>Connexion et sécurité</h1>
      </div>
      <MailSection />
      <PasswordSection />
      <section className="chart">
        <h2>Mes appareils</h2>
        <p style={{ marginBottom: 12 }}>Tu restes connecté longtemps. Un téléphone perdu ou un appareil partagé ?</p>
        <Feedback state={state} />
        <button type="button" className="btn btn--secondary" onClick={leaveEverywhere}>Me déconnecter partout</button>
      </section>
      <section className="chart">
        <h2>Mes données</h2>
        <Link to="/compte/supprimer">Télécharger mes données ou supprimer mon compte</Link>
      </section>
      <Link to="/reglages" className="btn btn--link only-wide">Retour aux réglages</Link>
    </section>
  )
}
