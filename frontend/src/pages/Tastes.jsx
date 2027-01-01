import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import Loader from '../components/Loader.jsx'
import { ask } from '../utils/ask.js'

const SOURCE = {
  chosen: () => 'Choisi dans tes préférences',
  liked: (r) => `Grâce à ${r.from}`,
  searched: () => 'Tu l’as cherché',
  seen: () => 'D’après ce que tu fais dans l’appli',
}

function Rows({ title, items, what, onHide, busy }) {
  if (!items.length) return null
  return (
    <section className="chart">
      <h2>{title}</h2>
      <ul className="tastes">
        {items.map((r) => (
          <li key={r.ref}>
            <div>
              <b>{r.name}</b>
              <small>{SOURCE[r.source]?.(r)}</small>
              <span className="criteria__bar" role="img" aria-label={`Force : ${Math.round(r.level * 100)} sur 100`}><i style={{ width: `${Math.round(r.level * 100)}%` }} /></span>
            </div>
            {what && <button type="button" className="btn btn--link" disabled={busy} onClick={() => onHide(what, r.ref)} aria-label={`Moins de ${r.name}`}>Moins de ça</button>}
          </li>
        ))}
      </ul>
    </section>
  )
}

// « Mon algorithme » : ce que le fil a compris, et de quoi le corriger, le couper ou l'effacer
export default function Tastes() {
  const { updateUser } = useAuth()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => api.get('/feed/tastes').then((res) => setData(res.data)), [])
  useEffect(() => {
    load().catch((err) => setError(errorMessage(err)))
  }, [load])

  const run = async (action, done = '') => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
      await load()
      setNotice(done)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }
  const url = (what, ref) => `/feed/hidden/${what}/${encodeURIComponent(ref)}`
  const hide = (what, ref) => run(() => api.put(url(what, ref)))
  const restore = (what, ref) => run(() => api.delete(url(what, ref)))
  const learn = (enabled) =>
    run(async () => updateUser((await api.put('/feed/learning', { enabled })).data.user), enabled ? 'C’est reparti, ton fil apprend.' : 'Ton fil n’apprend plus, et ce qu’il avait retenu est effacé.')
  const reset = async () => {
    if (!(await ask('Repartir de zéro ?', { text: 'Ce que ton fil a retenu de tes visites et recherches, et ce que tu as écarté, sera effacé.', action: 'Tout effacer', danger: true }))) return
    run(() => api.delete('/feed/learning'), 'C’est effacé.')
  }

  if (!data) return error ? <p className="alert wrap" role="alert">{error}</p> : <Loader />
  const empty = !data.cuisines.length && !data.tags.length && !data.prices.length
  return (
    <section className="wrap fade-in" style={{ maxWidth: 640 }}>
      <div className="feed-head">
        <h1>Mon algorithme</h1>
        <p>Ce que ton fil a compris de toi. Tu es seul à le voir, et tu peux tout corriger.</p>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}

      {empty && (
        <p className="notice notice--soft">
          Rien pour l’instant. {data.learning ? 'Garde des restos, note ceux où tu as mangé, et ton fil va s’affiner.' : 'L’apprentissage est coupé : seules tes préférences comptent.'}
        </p>
      )}
      <Rows title="Cuisines" items={data.cuisines} what="cuisines" onHide={hide} busy={busy} />
      <Rows title="Envies" items={data.tags.map((t) => ({ ...t, name: `#${t.name}` }))} what="tags" onHide={hide} busy={busy} />
      <Rows title="Budget" items={data.prices} busy={busy} />

      {(data.avoided.length > 0 || data.hidden.length > 0 || data.hidden_ads?.length > 0) && (
        <section className="chart">
          <h2>Pas pour toi</h2>
          <ul className="tastes">
            {data.avoided.map((r) => (
              <li key={r.ref}>
                <b>{r.what === 'tags' ? `#${r.name}` : r.name}</b>
                <button type="button" className="btn btn--link" disabled={busy} onClick={() => restore(r.what, r.ref)} aria-label={`Remettre ${r.name}`}>Remettre</button>
              </li>
            ))}
            {data.hidden.map((r) => (
              <li key={r._id}>
                <div><Link to={`/restos/${r._id}`}>{r.name}</Link><small>{r.city}</small></div>
                <button type="button" className="btn btn--link" disabled={busy} onClick={() => restore('restos', r._id)} aria-label={`Remettre ${r.name}`}>Remettre</button>
              </li>
            ))}
            {(data.hidden_ads || []).map((r) => (
              <li key={`ad${r._id}`}>
                <div><Link to={`/restos/${r._id}`}>{r.name}</Link><small>Masqué quand il est sponsorisé</small></div>
                <button type="button" className="btn btn--link" disabled={busy} onClick={() => run(() => api.delete(`/ads/hidden/${r._id}`))} aria-label={`Ne plus masquer ${r.name}`}>Remettre</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="chart">
        <h2>Réglages</h2>
        <label className="switch">
          <input type="checkbox" checked={data.learning} disabled={busy} onChange={(e) => learn(e.target.checked)} />
          Apprendre de ce que je fais dans l’appli
        </label>
        <p className="detail__muted">
          Avis, journal, listes, votes, restos ouverts et recherches. Si tu coupes, seules tes préférences comptent.
        </p>
        <div className="prefs__actions">
          <Link to="/preferences" className="btn btn--secondary">Modifier mes préférences</Link>
          <button type="button" className="btn btn--link" disabled={busy} onClick={reset}>Repartir de zéro</button>
        </div>
      </section>
      <Link to="/reglages" className="btn btn--link only-wide">Retour aux réglages</Link>
    </section>
  )
}
