import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import Loader from './Loader.jsx'
import { ask } from '../utils/ask.js'

const STATUS = { pending: 'À traiter', active: 'En cours', paused: 'En pause' }

function Item({ c, onDone }) {
  const [reason, setReason] = useState('')
  const [refusing, setRefusing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const decide = async (decision, body) => {
    setBusy(true)
    setError('')
    try {
      await api.post(`/admin/campaigns/${c._id}/${decision}`, body)
      onDone()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }
  return (
    <article className="mod">
      <header>
        <h3><Link to={`/restos/${c.resto._id}`}>{c.resto.name}</Link></h3>
        <span className="tag">{STATUS[c.status]}</span>
      </header>
      <p className="mod__line">{c.views} vues utiles demandées par {c.user?.username} ({c.user?.mail})</p>
      {c.status !== 'pending' && <p className="mod__line mod__meta">{c.used} vues, {c.opens} ouvertures</p>}
      {c.status === 'pending' && (
        <div className="mod__actions">
          <button type="button" className="btn btn--primary btn--small" disabled={busy} onClick={async () => (await ask('Lancer cette mise en avant ?', { text: 'Vérifie d’abord que le paiement est réglé.', action: 'Lancer' })) && decide('activate')}>Lancer</button>
          <button type="button" className="btn btn--secondary btn--small" disabled={busy} onClick={() => setRefusing(true)}>Refuser</button>
        </div>
      )}
      {refusing && (
        <form className="form" onSubmit={(e) => { e.preventDefault(); decide('reject', { reason: reason.trim() }) }}>
          <div className="field">
            <label htmlFor={`refuse-${c._id}`}>Motif, envoyé au restaurateur</label>
            <input id={`refuse-${c._id}`} value={reason} minLength={3} maxLength={300} onChange={(e) => setReason(e.target.value)} required />
          </div>
          <button className="btn btn--primary btn--small" disabled={busy}>Confirmer le refus</button>
        </form>
      )}
      {error && <p className="alert" role="alert">{error}</p>}
    </article>
  )
}

// Demandes de mise en avant à lancer ou refuser, puis celles en cours
export default function CampaignQueue({ onChange }) {
  const [items, setItems] = useState(null)
  const load = useCallback(() => api.get('/admin/campaigns').then((res) => setItems(res.data.items)).catch(() => setItems([])), [])
  useEffect(() => {
    load()
  }, [load])
  if (!items) return <Loader kind="rows" />
  if (!items.length) return <div className="state"><p>Aucune mise en avant en cours ni demandée.</p></div>
  return <div className="mod__list">{items.map((c) => <Item key={c._id} c={c} onDone={() => { load(); onChange() }} />)}</div>
}
