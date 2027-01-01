import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import PasswordField from '../components/PasswordField.jsx'
import { ask } from '../utils/ask.js'

export default function DeleteAccount() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const download = async () => {
    setError('')
    try {
      const { data } = await api.get('/users/me/export')
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'mes-donnees-trouve-ton-resto.json'
      link.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const remove = async (e) => {
    e.preventDefault()
    if (!(await ask('Supprimer ton compte pour de bon ?', { text: 'Il est impossible de revenir en arrière.', action: 'Supprimer mon compte', danger: true }))) return
    setBusy(true)
    setError('')
    try {
      await api.delete('/users/me', { data: { password } })
      navigate('/')
      logout()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <section className="wrap fade-in legal" style={{ maxWidth: 560 }}>
      <div className="feed-head">
        <h1>Mes données</h1>
      </div>

      <h2>Récupérer mes données</h2>
      <p>Un fichier avec ton profil, tes avis, tes photos, tes listes et tes demandes.</p>
      <button type="button" className="btn btn--secondary" onClick={download}>
        Télécharger mes données
      </button>

      <h2>Supprimer mon compte</h2>
      {user.role === 'admin' ? (
        <p>Un compte admin ne peut pas être supprimé depuis l’application.</p>
      ) : (
        <>
          <p>Seront effacés pour de bon : ton profil, tes avis, tes réponses aux avis, tes photos, tes listes (y compris partagées), tes badges et tes demandes.</p>
          <p>Les fiches des restos que tu as ajoutés restent en ligne, sans ton nom.</p>
          <form className="form" onSubmit={remove}>
            <PasswordField label="Ton mot de passe, pour confirmer" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button className="btn btn--secondary btn--block" disabled={busy}>
              {busy ? 'Suppression…' : 'Supprimer définitivement mon compte'}
            </button>
          </form>
        </>
      )}
      {error && (
        <p className="alert" role="alert" style={{ marginTop: 12 }}>
          {error}
        </p>
      )}
      <p style={{ marginTop: 20 }}>
        <Link to="/compte/securite">Retour</Link>
      </p>
    </section>
  )
}
