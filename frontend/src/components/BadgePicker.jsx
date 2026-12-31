import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import { showcaseLimit } from '../utils/style.js'
import Emblem from './Emblem.jsx'
import Loader from './Loader.jsx'
import Showcase from './Showcase.jsx'


// Choix des badges affichés à côté du pseudo, avec un aperçu
export default function BadgePicker() {
  const { user, updateUser } = useAuth()
  const max = showcaseLimit(user)
  const [earned, setEarned] = useState(null)
  const [chosen, setChosen] = useState(user.showcase || [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    api
      .get('/users/me/progress')
      .then((res) => {
        const list = res.data.badges.filter((b) => b.unlocked_at)
        setEarned(list)
        setChosen((c) => c.filter((code) => list.some((b) => b.code === code)))
      })
      .catch((err) => setError(errorMessage(err)))
  }, [])

  if (!earned) return error ? <p className="alert">{error}</p> : <Loader kind="rows" />

  const toggle = (code) => {
    setSaved(false)
    setChosen((c) => (c.includes(code) ? c.filter((x) => x !== code) : [...c, code].slice(0, max)))
  }

  const save = async () => {
    setBusy(true)
    setError('')
    try {
      updateUser((await api.put('/users/me/showcase', { codes: chosen })).data.user)
      setSaved(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <p className="picker__preview">
        {user.username}
        <Showcase size={40} badges={chosen.map((code) => earned.find((b) => b.code === code)).filter(Boolean)} />
      </p>
      {earned.length === 0 ? (
        <p>
          Tu n’as pas encore de badge. <Link to="/badges">Voir comment en débloquer</Link>
        </p>
      ) : (
        <>
          <p>
            Choisis jusqu’à {max} badges ({chosen.length}/{max}). Ils apparaissent à côté de ton pseudo, sur ton compte et sur tes avis.
          </p>
          <ul className="picker">
            {earned.map((b) => (
              <li key={b.code}>
                <button type="button" aria-pressed={chosen.includes(b.code)} disabled={!chosen.includes(b.code) && chosen.length >= max} onClick={() => toggle(b.code)}>
                  <Emblem code={b.code} tier={b.tier} name={b.name} />
                  {b.name}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {saved && (
        <p className="notice" role="status">
          C’est enregistré.
        </p>
      )}
      <div className="prefs__actions">
        {earned.length > 0 && (
          <button type="button" className="btn btn--primary" disabled={busy} onClick={save}>
            {busy ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        )}
        <Link to="/compte" className="btn btn--link">
          Retour
        </Link>
      </div>
    </div>
  )
}
