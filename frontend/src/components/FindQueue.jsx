import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { Field } from './FormField.jsx'
import Loader from './Loader.jsx'

function Item({ find, onDone }) {
  const [form, setForm] = useState({ name: find.name, street: find.street || '', zip: find.zip || '', halal_note: find.halal_note || '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const decide = async (decision, body) => {
    setBusy(true)
    setError('')
    try {
      const { data } = await api.post(`/admin/finds/${find._id}/${decision}`, body)
      onDone(find._id, data.resto)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <article className="mod">
      <header>
        <h3>{find.name}</h3>
      </header>
      {find.doubts?.length > 0 && <p className="notice">À vérifier : {find.doubts.join(', ')}.</p>}
      <p className="mod__line mod__meta">
        {[...(find.cuisines || []), find.price_range].filter(Boolean).map((t) => `${t} · `)}
        <a href={find.url} target="_blank" rel="noopener noreferrer">Voir la vidéo de @{find.by}</a>
        {find.on && ` (${new Date(find.on).toLocaleDateString('fr', { month: 'long', year: 'numeric' })})`}
      </p>
      <form className="form" onSubmit={(e) => { e.preventDefault(); decide('add', form) }}>
        <Field label="Nom">{(id) => <input id={id} value={form.name} onChange={set('name')} required minLength={2} maxLength={120} />}</Field>
        <div className="form-grid">
          <Field label="Rue">{(id) => <input id={id} value={form.street} onChange={set('street')} required minLength={3} maxLength={200} />}</Field>
          <Field label="Code postal">{(id) => <input id={id} value={form.zip} onChange={set('zip')} required inputMode="numeric" pattern="\d{5}" maxLength={5} />}</Field>
        </div>
        <Field label="Halal en partie seulement ? (facultatif)" hint="Par exemple : sauf le wagyu. Laisse vide si tout est halal.">
          {(id) => <input id={id} value={form.halal_note} onChange={set('halal_note')} maxLength={120} />}
        </Field>
        <p className="field__hint">En l’ajoutant, tu confirmes que ce resto est halal.</p>
        <div className="mod__actions">
          <button className="btn btn--primary btn--small" disabled={busy}>Ajouter au site</button>
          <button type="button" className="btn btn--secondary btn--small" disabled={busy} onClick={() => decide('dismiss')}>Écarter</button>
        </div>
      </form>
      {error && <p className="alert" role="alert">{error}</p>}
    </article>
  )
}

// Restos repérés dans des vidéos, pas assez sûrs pour être publiés tout seuls : adresse à corriger ou halal à confirmer
export default function FindQueue({ onChange }) {
  const [state, setState] = useState({ items: null, total: 0, failed: false })
  const [added, setAdded] = useState(null)
  const load = useCallback(() => api.get('/admin/finds', { params: { limit: 20 } }).then(({ data }) => setState({ items: data.items, total: data.total, failed: false })).catch(() => setState({ items: [], total: 0, failed: true })), [])
  useEffect(() => {
    load()
  }, [load])

  const done = (id, resto) => {
    setAdded(resto || null)
    if (state.items.length === 1 && state.total > 1) load()
    setState((s) => ({ ...s, items: s.items.filter((f) => f._id !== id), total: s.total - 1 }))
    onChange()
  }

  if (!state.items) return <Loader kind="rows" />
  return (
    <div className="mod__list">
      {added && <p className="notice" role="status"><Link to={`/restos/${added._id}`}>{added.name}</Link> est sur le site.</p>}
      {state.items.map((f) => <Item key={f._id} find={f} onDone={done} />)}
      {!state.items.length && (
        <div className="state">
          <p>{state.failed ? 'Impossible de charger les restos repérés.' : 'Aucun resto repéré à vérifier.'}</p>
          {state.failed && <button type="button" className="btn btn--primary" onClick={load}>Réessayer</button>}
        </div>
      )}
      {state.total > state.items.length && <p className="side__hint">Il en reste {state.total - state.items.length} après ceux-ci.</p>}
    </div>
  )
}
