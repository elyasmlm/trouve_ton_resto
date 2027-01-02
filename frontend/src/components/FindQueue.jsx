import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { Field } from './FormField.jsx'
import Loader from './Loader.jsx'
import { number } from '../utils/resto.js'

const REASONS = [['address', 'Adresse à corriger'], ['closed', 'Peut-être fermé'], ['name', 'Nom à vérifier'], ['halal', 'Halal à vérifier'], ['guessed', 'Adresse trouvée par le nom'], ['other', 'Pas un resto ?']]
const ENOUGH = 10 // en dessous, on va chercher la suite
const many = (n, one, several) => `${number(n)} ${n > 1 ? several : one}`
const month = new Intl.DateTimeFormat('fr', { month: 'long', year: 'numeric' })
const mapsSearch = (f) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([f.name, f.street, f.zip, f.city].filter(Boolean).join(' '))}`

function Item({ find, chosen, onChoose, onAdded, onDismiss }) {
  const noAddress = !find.street || !/^\d{5}$/.test(find.zip || '') || find.doubts?.some((d) => d.startsWith('adresse introuvable'))
  const [form, setForm] = useState({ name: find.name, street: find.street || '', zip: find.zip || '', halal_note: find.halal_note || '' })
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const add = async () => {
    setBusy(true)
    setError('')
    try {
      const { data } = await api.post(`/admin/finds/${find._id}/add`, form)
      onAdded(find._id, data.resto)
    } catch (err) {
      setError(errorMessage(err))
      setEditing(true) // l'adresse est à corriger : on ouvre la fiche
      setBusy(false)
    }
  }

  return (
    <article className="mod find">
      <header>
        <label className="switch">
          <input type="checkbox" checked={chosen} onChange={() => onChoose(find._id)} />
          <h3>{find.name}</h3>
        </label>
      </header>
      <p className="mod__line">{[find.street, [find.zip, find.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || 'Adresse inconnue'}</p>
      <p className="mod__line mod__meta">@{find.by}{find.on && `, ${month.format(new Date(find.on))}`}</p>
      {find.halal_note && <p className="mod__line">Halal en partie : {find.halal_note}</p>}
      {find.doubts?.length > 0 && <p className="mod__line mod__meta">À vérifier : {find.doubts.join(', ')}</p>}
      <p className="find__links">
        <a href={mapsSearch(find)} target="_blank" rel="noopener noreferrer">Chercher sur Maps</a>
        <a href={find.url} target="_blank" rel="noopener noreferrer">Voir la vidéo</a>
      </p>
      {editing && (
        <form id={`find-${find._id}`} className="form" onSubmit={(e) => { e.preventDefault(); add() }}>
          <Field label="Nom">{(id) => <input id={id} value={form.name} onChange={set('name')} required minLength={2} maxLength={120} />}</Field>
          <div className="form-grid">
            <Field label="Rue">{(id) => <input id={id} value={form.street} onChange={set('street')} required minLength={3} maxLength={200} />}</Field>
            <Field label="Code postal">{(id) => <input id={id} value={form.zip} onChange={set('zip')} required inputMode="numeric" pattern="\d{5}" maxLength={5} />}</Field>
          </div>
          <Field label="Halal en partie seulement ? (facultatif)" hint="Par exemple : sauf le wagyu. Laisse vide si tout est halal.">
            {(id) => <input id={id} value={form.halal_note} onChange={set('halal_note')} maxLength={120} />}
          </Field>
        </form>
      )}
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="mod__actions">
        {editing
          ? <button className="btn btn--primary btn--small" form={`find-${find._id}`} disabled={busy}>Ajouter</button>
          : !noAddress && <button type="button" className="btn btn--primary btn--small" disabled={busy} onClick={add}>Ajouter</button>}
        <button type="button" className={`btn btn--small ${noAddress && !editing ? 'btn--primary' : 'btn--secondary'}`} aria-expanded={editing} disabled={busy} onClick={() => setEditing((v) => !v)}>{editing ? 'Fermer' : 'Corriger'}</button>
        <button type="button" className="btn btn--secondary btn--small" disabled={busy} onClick={() => onDismiss([find._id])}>Écarter</button>
      </div>
    </article>
  )
}

// Restos repérés dans des vidéos, pas assez sûrs pour être publiés tout seuls. On les trie par raison, on en écarte plusieurs d'un coup.
export default function FindQueue({ onChange }) {
  const [filter, setFilter] = useState({ reason: '', by: '' })
  const [state, setState] = useState({ items: null, total: 0, reasons: {}, accounts: [], failed: false })
  const [chosen, setChosen] = useState([])
  const [last, setLast] = useState(null) // { added } ou { dismissed: [ids] }
  const [error, setError] = useState('')
  const asked = useRef(0)

  const load = useCallback(() => {
    const turn = (asked.current += 1)
    return api.get('/admin/finds', { params: { limit: 50, ...(filter.reason && { reason: filter.reason }), ...(filter.by && { by: filter.by }) } })
      .then(({ data }) => turn === asked.current && setState({ ...data, failed: false }))
      .catch(() => turn === asked.current && setState((s) => ({ ...s, items: s.items || [], failed: true })))
  }, [filter])
  useEffect(() => {
    load()
  }, [load])

  const pick = (change) => {
    setChosen([])
    setFilter((f) => ({ ...f, ...change }))
  }
  // les lignes traitées partent tout de suite ; les compteurs suivent avec la liste rechargée
  const gone = (ids, what) => {
    setLast(what)
    setError('')
    setChosen((c) => c.filter((id) => !ids.includes(id)))
    setState((s) => ({ ...s, items: s.items.filter((f) => !ids.includes(f._id)), total: s.total - ids.length }))
    if (ids.length > 1 || state.items.length - ids.length < ENOUGH) load()
    onChange()
  }
  const move = async (to, ids) => {
    setError('')
    try {
      await api.post(`/admin/finds/${to}`, { ids })
      if (to === 'dismiss') return gone(ids, { dismissed: ids })
      setLast(null)
      await load()
      onChange()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  if (!state.items) return <Loader kind="rows" />
  const all = state.items.length > 0 && chosen.length === state.items.length
  return (
    <div className="finds">
      <div className="finds__why" role="group" aria-label="Pourquoi ils attendent">
        <button type="button" className="chip-btn" aria-pressed={!filter.reason} onClick={() => pick({ reason: '' })}>Tous</button>
        {REASONS.filter(([key]) => state.reasons[key] > 0 || filter.reason === key).map(([key, label]) => (
          <button key={key} type="button" className="chip-btn" aria-pressed={filter.reason === key} onClick={() => pick({ reason: filter.reason === key ? '' : key })}>{label} <small>{number(state.reasons[key] || 0)}</small></button>
        ))}
      </div>
      <Field label="Compte">
        {(id) => (
          <select id={id} value={filter.by} onChange={(e) => pick({ by: e.target.value })}>
            <option value="">Tous les comptes</option>
            {filter.by && !state.accounts.some((a) => a.by === filter.by) && <option value={filter.by}>@{filter.by} (0)</option>}
            {state.accounts.map((a) => <option key={a.by} value={a.by}>@{a.by} ({number(a.n)})</option>)}
          </select>
        )}
      </Field>

      {last && (
        <p className="notice" role="status">
          {last.added
            ? <><Link to={`/restos/${last.added._id}`}>{last.added.name}</Link> est sur le site.</>
            : <>{many(last.dismissed.length, 'resto écarté', 'restos écartés')}. <button type="button" className="find__undo" onClick={() => move('restore', last.dismissed)}>Annuler</button></>}
        </p>
      )}
      {error && <p className="alert" role="alert">{error}</p>}

      {state.items.length > 0 ? (
        <>
          <div className="finds__head">
            <label className="switch">
              <input type="checkbox" checked={all} onChange={() => setChosen(all ? [] : state.items.map((f) => f._id))} />
              <span>{state.total > state.items.length ? `Choisir les ${state.items.length} affichés` : 'Tout choisir'}</span>
            </label>
            <span className="mod__meta">{many(state.total, 'resto', 'restos')}</span>
          </div>
          <p className="field__hint">En ajoutant un resto, tu confirmes qu’il est halal.</p>
          <div className="mod__list">
            {state.items.map((f) => (
              <Item key={f._id} find={f} chosen={chosen.includes(f._id)} onDismiss={(ids) => move('dismiss', ids)} onAdded={(id, resto) => gone([id], { added: resto })}
                onChoose={(id) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))} />
            ))}
          </div>
          {state.total > state.items.length && <p className="side__hint">{many(state.total - state.items.length, 'autre arrive', 'autres arrivent')} quand tu auras trié ceux-ci.</p>}
        </>
      ) : (
        <div className="state">
          <p>{state.failed ? 'Impossible de charger les restos repérés.' : filter.reason || filter.by ? 'Plus rien à trier avec ce filtre.' : 'Aucun resto repéré à vérifier.'}</p>
          {state.failed && <button type="button" className="btn btn--primary" onClick={load}>Réessayer</button>}
        </div>
      )}

      {chosen.length > 0 && (
        <div className="finds__bar" role="region" aria-label="Restos choisis">
          <b>{many(chosen.length, 'choisi', 'choisis')}</b>
          <button type="button" className="btn btn--primary btn--small" onClick={() => move('dismiss', chosen)}>Écarter</button>
          <button type="button" className="btn btn--secondary btn--small" onClick={() => setChosen([])}>Annuler</button>
        </div>
      )}
    </div>
  )
}
