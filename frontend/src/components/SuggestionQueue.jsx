import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { COUNTRIES, MEALS, WEEK } from '../utils/restoForm.js'

const LABELS = {
  name: 'Nom', location: 'Adresse', cuisines: 'Cuisine', price_range: 'Budget', meal_types: 'On y mange', halal_certificate: 'Halal', vegan: 'Option végé', pescetarian: 'Option pescétarienne',
  phone_numbers: 'Téléphone', website: 'Site web', tags: 'Mots-clés', weekly: 'Horaires',
}

// Une valeur de fiche en texte lisible
function show(field, value, cuisines) {
  if (typeof value === 'boolean') return value ? 'Oui' : 'Non'
  if (field === 'location') return [value.street, [value.zip, value.city].filter(Boolean).join(' '), value.state, COUNTRIES.find(([c]) => c === value.country)?.[1]].filter(Boolean).join(', ')
  if (field === 'weekly') {
    if (!value) return 'Inconnus'
    return WEEK.map(([key, label]) => `${label.slice(0, 3)}. ${(value[key] || []).map((s) => `${s.open}–${s.close}`).join(', ') || 'fermé'}`).join(' · ')
  }
  const list = field === 'cuisines' ? value.map((id) => cuisines[id] || '?') : field === 'meal_types' ? value.map((m) => MEALS.find(([k]) => k === m)?.[1] || m) : value
  return (Array.isArray(list) ? list.join(', ') : list) || 'Rien'
}

const REASONS = ['Ce n’est pas exact', 'Impossible à vérifier', 'Déjà corrigé']

function SuggestionItem({ item, cuisines, onDone }) {
  const fields = Object.keys(item.changes)
  const [chosen, setChosen] = useState(fields)
  const [refusing, setRefusing] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const act = async (action, body) => {
    setBusy(true)
    setError('')
    try {
      await api.post(`/suggestions/${item._id}/${action}`, body)
      onDone(item._id)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  // ce que deviendrait le régime si on acceptait les champs cochés
  const after = (field) => (chosen.includes(field) ? item.changes[field].to : item.resto[field])
  const hides = item.diet && !after('halal_certificate') && !after('vegan') && !after('pescetarian')

  return (
    <article className="mod">
      <header>
        <h3>
          <Link to={`/restos/${item.resto._id}`}>{item.resto.name}</Link>
        </h3>
        {item.diet && <span className="tag">Régime</span>}
      </header>
      <p className="mod__line mod__meta">
        {item.resto.location?.city}, proposé par {item.user?.username || 'un membre'}
      </p>
      <ul className="diff">
        {fields.map((f) => (
          <li key={f}>
            <label className="switch">
              <input type="checkbox" checked={chosen.includes(f)} onChange={() => setChosen((c) => (c.includes(f) ? c.filter((x) => x !== f) : [...c, f]))} />
              <b>{LABELS[f] || f}</b>
            </label>
            <span className="diff__from">{show(f, item.changes[f].from, cuisines)}</span>
            <span className="diff__to">{show(f, item.changes[f].to, cuisines)}</span>
          </li>
        ))}
      </ul>
      {item.note && <blockquote className="mod__quote">{item.note}</blockquote>}
      {hides && <p className="alert">Ni halal, ni option végé ou pescétarienne : la fiche ne sera plus affichée.</p>}
      {refusing ? (
        <form
          className="mod__refuse"
          onSubmit={(e) => {
            e.preventDefault()
            act('reject', { reason })
          }}
        >
          <ul className="pills">
            {REASONS.map((r) => (
              <li key={r}>
                <button type="button" className="pill" aria-pressed={reason === r} onClick={() => setReason(r)}>{r}</button>
              </li>
            ))}
          </ul>
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Pourquoi ? (visible par la personne)" aria-label="Motif du refus" required minLength={3} />
          <div className="mod__actions">
            <button className="btn btn--primary btn--small" disabled={busy || reason.trim().length < 3}>Confirmer le refus</button>
            <button type="button" className="btn btn--link" onClick={() => setRefusing(false)}>Annuler</button>
          </div>
        </form>
      ) : (
        <div className="mod__actions">
          <button type="button" className="btn btn--primary btn--small" disabled={busy || !chosen.length} onClick={() => act('accept', { fields: chosen })}>
            {chosen.length === fields.length ? 'Accepter' : `Accepter la sélection (${chosen.length})`}
          </button>
          <button type="button" className="btn btn--secondary btn--small" disabled={busy} onClick={() => setRefusing(true)}>Refuser…</button>
        </div>
      )}
      {error && <p className="alert" role="alert">{error}</p>}
    </article>
  )
}

// Corrections à traiter : celles de mes restos, ou toute la file de la modération (`all`)
export default function SuggestionQueue({ all = false, onChange, empty = null, children }) {
  const [state, setState] = useState({ status: 'loading', items: [], total: 0, cuisines: {} })

  const load = useCallback(() => {
    api
      .get('/suggestions/todo', { params: all ? { all: 1 } : {} })
      .then((res) => setState({ status: 'ok', items: res.data.items, total: res.data.total, cuisines: res.data.cuisines }))
      .catch(() => setState((s) => ({ ...s, status: 'error' })))
  }, [all])

  useEffect(() => {
    load()
  }, [load])

  const done = (id) => {
    if (state.items.length === 1 && state.total > 1) load()
    setState((s) => ({ ...s, items: s.items.filter((i) => i._id !== id), total: s.total - 1 }))
    onChange?.()
  }

  if (state.status === 'error') return <p className="alert">Impossible de charger les corrections proposées.</p>
  if (state.status === 'loading') return null
  if (!state.items.length) return empty
  return (
    <section className="detail__sec">
      {children}
      <div className="mod__list">
        {state.items.map((s) => (
          <SuggestionItem key={s._id} item={s} cuisines={state.cuisines} onDone={done} />
        ))}
        {state.total > state.items.length && <p className="side__hint">Il en reste {state.total - state.items.length} après celles-ci.</p>}
      </div>
    </section>
  )
}
