import { useState } from 'react'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useGeolocation } from '../hooks/useGeolocation.js'
import LogSheet from './LogSheet.jsx'
import MiniResto from './MiniResto.jsx'
import RestoPicker from './RestoPicker.jsx'
import { ask } from '../utils/ask.js'

const VOTES = [['yes', 'Ça me va'], ['maybe', 'Pourquoi pas'], ['no', 'Non']]
const whenLabel = new Intl.DateTimeFormat('fr', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

// Idées selon les goûts de tout le groupe, près de soi ou dans une ville
function Ideas({ groupId, when, exclude, onPick }) {
  const geo = useGeolocation()
  const [city, setCity] = useState('')
  const [state, setState] = useState({ items: null, error: '' })
  const coords = geo.status === 'granted' ? geo.coords : null

  const find = async (where) => {
    setState({ items: null, error: '' })
    try {
      const { data } = await api.get(`/groups/${groupId}/ideas`, { params: { ...where, ...(when && { open: when }) } })
      setState({ items: data.items, error: '' })
    } catch (err) {
      setState({ items: null, error: errorMessage(err) })
    }
  }

  return (
    <div className="ideas">
      <div className="manage">
        {coords ? (
          <button type="button" className="pill" onClick={() => find(coords)}>Près de moi</button>
        ) : (
          <button type="button" className="pill" onClick={geo.request} disabled={geo.status === 'asking'}>{geo.status === 'asking' ? 'Localisation…' : 'Activer ma position'}</button>
        )}
        <form
          className="prefs__add"
          onSubmit={(e) => {
            e.preventDefault()
            find({ city: city.trim() })
          }}
        >
          <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="ou une ville" aria-label="Ville" />
          <button className="btn btn--secondary btn--small" disabled={city.trim().length < 2}>Chercher</button>
        </form>
      </div>
      {state.error && <p className="alert">{state.error}</p>}
      {state.items?.length === 0 && <p className="detail__muted">Rien trouvé{when ? ' d’ouvert à cette heure-là' : ''}. Essaie ailleurs.</p>}
      {state.items?.length > 0 && (
        <div className="posters">
          {state.items.map((r) => (
            <div key={r._id}>
              <MiniResto resto={{ _id: r._id, name: r.name, city: r.location?.city, thumb: r.photos?.[0]?.thumb }} />
              <button type="button" className="btn btn--link" disabled={exclude.includes(r._id)} onClick={() => onPick(r)}>{exclude.includes(r._id) ? 'Proposé' : 'Proposer'}</button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Choice({ choice, names, meId, canRemove, busy, onVote, onRemove, onPick }) {
  const { resto, votes, mine } = choice
  if (!resto) return null
  const facts = [resto.cuisines.join(', '), resto.price_range, resto.halal ? 'Halal' : resto.vegan_likely ? 'Option végé probable' : 'Option végé', resto.unsure && (resto.halal || !resto.vegan_likely) && 'à confirmer'].filter(Boolean).join(' · ')
  const who = VOTES.map(([key, label]) => votes[key].length > 0 && `${label} : ${votes[key].map((id) => (id === meId ? 'toi' : names.get(id) || 'ancien membre')).join(', ')}`).filter(Boolean)
  return (
    <li className="choice">
      <MiniResto resto={resto} />
      <div>
        <small>{facts}</small>
        {resto.open === true && <span className="flag flag--open"><i /> Ouvert à cette heure-là</span>}
        {resto.open === false && <span className="flag flag--closed"><i /> Fermé à cette heure-là</span>}
        <div className="votes" role="group" aria-label={`Ton vote pour ${resto.name}`}>
          {VOTES.map(([key, label]) => (
            <button key={key} type="button" className="pill" aria-pressed={mine === key} disabled={busy} onClick={() => onVote(mine === key ? null : key)}>
              {label}{votes[key].length > 0 && <b> {votes[key].length}</b>}
            </button>
          ))}
        </div>
        {who.map((line) => <small key={line}>{line}</small>)}
        <div className="myreview__actions">
          {onPick && <button type="button" className="btn btn--link" disabled={busy} onClick={onPick}>Choisir celui-ci</button>}
          {canRemove && <button type="button" className="btn btn--link" disabled={busy} onClick={onRemove}>Retirer</button>}
        </div>
      </div>
    </li>
  )
}

// Une sortie : on propose, on vote, puis on tranche
export default function Outing({ group, outing, me, onChange, onDeleted }) {
  const [adding, setAdding] = useState('') // '' | 'search' | 'ideas'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [log, setLog] = useState(false)
  const names = new Map(group.members.map((m) => [m._id, m.username]))
  const host = outing.by === me._id || group.is_owner
  const url = `/groups/${group._id}/outings/${outing._id}`
  const proposed = outing.choices.map((c) => c.resto?._id).filter(Boolean)

  const run = async (call) => {
    setBusy(true)
    setError('')
    try {
      const res = await call()
      if (res.data?.outing) onChange(res.data.outing)
      return res
    } catch (err) {
      setError(errorMessage(err))
      return null
    } finally {
      setBusy(false)
    }
  }
  const propose = (resto) => run(() => api.post(`${url}/choices`, { resto: resto._id }))
  const cancel = async () => {
    if ((await ask('Annuler cette sortie ?', { action: 'Annuler la sortie', danger: true })) && (await run(() => api.delete(url)))) onDeleted(outing._id)
  }

  const head = (
    <header>
      <h3>{outing.title || 'On mange où ?'}</h3>
      <small>{[outing.when && whenLabel.format(new Date(outing.when)), `lancée par ${outing.by === me._id ? 'toi' : names.get(outing.by) || 'un ancien membre'}`].filter(Boolean).join(' · ')}</small>
    </header>
  )

  if (outing.status === 'decided') {
    const resto = outing.winner
    const started = !outing.when || new Date(outing.when) <= new Date()
    return (
      <article className="outing outing--done">
        {head}
        {resto?.gone ? <p>Le resto choisi n’est plus dans l’appli.</p> : (
          <div className="choice">
            <MiniResto resto={resto} />
            <div>
              <b>C’est décidé !</b>
              {outing.drawn && <small>Départagé au tirage au sort.</small>}
              {started && <button type="button" className="btn btn--secondary btn--small" onClick={() => setLog(true)}>J’y ai mangé</button>}
            </div>
          </div>
        )}
        {log && <LogSheet resto={resto} onClose={() => setLog(false)} />}
      </article>
    )
  }

  return (
    <article className="outing">
      {head}
      {outing.choices.length === 0 && <p className="detail__muted">Aucun resto proposé. À toi de lancer !</p>}
      <ol className="choices">
        {outing.choices.map((c) => (
          <Choice
            key={c._id}
            choice={c}
            names={names}
            meId={me._id}
            busy={busy}
            canRemove={c.by === me._id || group.is_owner}
            onVote={(vote) => run(() => api.put(`${url}/choices/${c._id}/vote`, { vote }))}
            onRemove={() => run(() => api.delete(`${url}/choices/${c._id}`))}
            onPick={host && outing.choices.length > 1 ? () => run(() => api.post(`${url}/decide`, { choice: c._id })) : undefined}
          />
        ))}
      </ol>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="manage">
        <button type="button" className="btn btn--secondary btn--small" aria-expanded={adding === 'search'} onClick={() => setAdding(adding === 'search' ? '' : 'search')}>Proposer un resto</button>
        <button type="button" className="btn btn--secondary btn--small" aria-expanded={adding === 'ideas'} onClick={() => setAdding(adding === 'ideas' ? '' : 'ideas')}>Des idées ?</button>
      </div>
      {adding === 'search' && <RestoPicker label="Quel resto ?" exclude={proposed} onPick={propose} />}
      {adding === 'ideas' && <Ideas groupId={group._id} when={outing.when} exclude={proposed} onPick={propose} />}
      {host && (
        <div className="manage outing__host">
          <button type="button" className="btn btn--primary btn--small" disabled={busy || !proposed.length} onClick={() => run(() => api.post(`${url}/decide`))}>On tranche</button>
          <button type="button" className="btn btn--link" disabled={busy} onClick={cancel}>Annuler la sortie</button>
          <small className="field__hint">Le resto en tête gagne ; à égalité, on tire au sort.</small>
        </div>
      )}
    </article>
  )
}
