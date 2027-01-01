import { useEffect, useId, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import { memberPath, VISIBILITY } from '../utils/members.js'
import MiniResto from './MiniResto.jsx'
import RestoPicker from './RestoPicker.jsx'

const MAX_FAVORITES = 4
const asLink = (v) => (/^https?:\/\//i.test(v) ? v.replace(/^http:/i, 'https:') : `https://${v}`)

// Pseudo, présentation, liens, restos préférés et confidentialité du journal
export default function ProfileForm() {
  const { user, updateUser } = useAuth()
  const navigate = useNavigate()
  const id = useId()
  const profile = user.profile || {}
  const pro = user.role === 'restaurateur'
  const [form, setForm] = useState({ username: user.username, bio: profile.bio || '', city: profile.city || '', links: (profile.links || []).join('\n'), journal_visibility: profile.journal_visibility || 'friends' })
  const [favorites, setFavorites] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  useEffect(() => {
    api.get(`/members/${encodeURIComponent(user.username)}`).then((res) => setFavorites(res.data.favorites)).catch(() => setFavorites([]))
    // au premier affichage seulement : ensuite, c'est le formulaire qui fait foi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const username = form.username.trim()
      if (username !== user.username) await api.patch('/users/me', { username })
      const { data } = await api.patch('/users/me/profile', {
        bio: form.bio,
        city: form.city,
        links: form.links.split(/\s+/).filter(Boolean).map(asLink),
        journal_visibility: form.journal_visibility,
        ...(favorites && { favorites: favorites.map((r) => r._id) }),
      })
      updateUser(data.user)
      navigate(memberPath(data.user.username))
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <form data-guard className="form" onSubmit={submit}>
      <div className="field">
        <label htmlFor={`${id}n`}>{pro ? 'Nom du profil' : 'Pseudo'}</label>
        <input id={`${id}n`} value={form.username} onChange={set('username')} minLength={3} maxLength={30} autoCapitalize="none" required />
        {pro && <span className="field__hint">Le nom que verront les clients (par exemple dans tes réponses aux avis) : celui de ton restaurant, de ton groupe, ou ce que tu veux.</span>}
      </div>
      <div className="field">
        <label htmlFor={`${id}b`}>Présentation</label>
        <textarea id={`${id}b`} rows={3} maxLength={300} value={form.bio} onChange={set('bio')} placeholder="Ce que tu aimes manger, tes obsessions du moment…" />
      </div>
      <div className="field">
        <label htmlFor={`${id}c`}>Ville</label>
        <input id={`${id}c`} value={form.city} onChange={set('city')} maxLength={60} autoComplete="address-level2" />
      </div>
      <div className="field">
        <label htmlFor={`${id}l`}>Liens</label>
        <textarea id={`${id}l`} rows={2} value={form.links} onChange={set('links')} placeholder="instagram.com/toi" autoCapitalize="none" />
        <span className="field__hint">Un par ligne, trois au maximum.</span>
      </div>

      <fieldset className="fieldset">
        <legend>Tes 4 restos préférés</legend>
        {favorites?.length > 0 && (
          <div className="posters">
            {favorites.map((r) => (
              <div key={r._id}>
                <MiniResto resto={r} />
                <button type="button" className="btn btn--link" onClick={() => setFavorites((f) => f.filter((x) => x._id !== r._id))}>Retirer</button>
              </div>
            ))}
          </div>
        )}
        {favorites && favorites.length < MAX_FAVORITES && <RestoPicker label="Ajouter un resto" exclude={favorites.map((r) => r._id)} onPick={(r) => setFavorites((f) => [...f, r])} />}
      </fieldset>

      <fieldset className="fieldset">
        <legend>Qui voit ton journal ?</legend>
        <ul className="reasons">
          {VISIBILITY.map(([value, label, hint]) => (
            <li key={value}>
              <label className="switch">
                <input type="radio" name="visibility" checked={form.journal_visibility === value} onChange={() => setForm((f) => ({ ...f, journal_visibility: value }))} />
                <span>{label}{hint && <small className="field__hint"> {hint}</small>}</span>
              </label>
            </li>
          ))}
        </ul>
        <p className="field__hint">Tes avis restent visibles de tous. Les personnes avec qui tu manges ne sont montrées qu’à toi.</p>
      </fieldset>

      {error && <p className="alert" role="alert">{error}</p>}
      <div className="prefs__actions">
        <button className="btn btn--primary" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
        <Link to="/reglages" className="btn btn--link">Annuler</Link>
      </div>
    </form>
  )
}
