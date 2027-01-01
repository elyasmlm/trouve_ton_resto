import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import Loader from '../components/Loader.jsx'
import { ask } from '../utils/ask.js'

const STATUS = { pending: 'En attente', active: 'En cours', paused: 'En pause', ended: 'Terminée', rejected: 'Refusée' }
const number = new Intl.NumberFormat('fr')
const date = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

function Campaign({ c, busy, onMove }) {
  const open = ['pending', 'active', 'paused'].includes(c.status)
  return (
    <li className="tip">
      <h3>{number.format(c.views)} vues utiles</h3>
      <span className="tag">{STATUS[c.status]}</span>
      {c.status !== 'pending' && c.status !== 'rejected' && (
        <>
          <span className="criteria__bar tip__bar" role="img" aria-label={`${c.used} vues sur ${c.views}`}><i style={{ width: `${(c.used / c.views) * 100}%` }} /></span>
          <p>{number.format(c.used)} vue{c.used > 1 ? 's' : ''} utile{c.used > 1 ? 's' : ''} · {number.format(c.opens)} ouverture{c.opens > 1 ? 's' : ''}{c.used >= 50 && ` (${Math.round((c.opens / c.used) * 100)} %)`}</p>
        </>
      )}
      {c.status === 'pending' && <p>Demandée le {date(c.created_at)}. Notre équipe la lance après t’avoir contacté pour le tarif.</p>}
      {c.status === 'rejected' && <p>Refusée : {c.reason}</p>}
      {open && (
        <div className="myreview__actions">
          {c.status === 'active' && <button type="button" className="btn btn--secondary btn--small" disabled={busy} onClick={() => onMove(c, 'pause')}>Mettre en pause</button>}
          {c.status === 'paused' && <button type="button" className="btn btn--primary btn--small" disabled={busy} onClick={() => onMove(c, 'resume')}>Reprendre</button>}
          <button type="button" className="btn btn--link" disabled={busy} onClick={async () => (await ask(c.status === 'pending' ? 'Annuler cette demande ?' : 'Arrêter cette mise en avant pour de bon ?', { action: c.status === 'pending' ? 'Annuler la demande' : 'Arrêter', danger: true })) && onMove(c, 'stop')}>{c.status === 'pending' ? 'Annuler' : 'Arrêter'}</button>
        </div>
      )}
    </li>
  )
}

// Mettre son resto en avant : les règles, la demande, et le suivi
export default function Sponsor() {
  const { id } = useParams()
  const [data, setData] = useState(null)
  const [views, setViews] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(() => api.get('/campaigns', { params: { resto: id } }).then((res) => setData(res.data)), [id])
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

  if (!data) return error ? <p className="alert wrap" role="alert">{error}</p> : <Loader />
  const { resto, items, packs, ready } = data
  const current = items.some((c) => ['pending', 'active', 'paused'].includes(c.status))
  const can = ready.verified && ready.cuisines
  return (
    <section className="wrap fade-in" style={{ maxWidth: 640 }}>
      <div className="feed-head">
        <h1>{resto.name}</h1>
        <p>Montre ton resto à des gens qui cherchent vraiment ce que tu proposes, près de chez toi.</p>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}

      <section className="chart">
        <h2>Comment ça marche</h2>
        <ul className="rules">
          <li><b>Dans la recherche</b> : seulement si ton resto correspond à toute la demande (cuisine, budget, régime, horaires) et se trouve à côté.</li>
          <li><b>Dans le fil</b> : seulement chez les personnes qui aiment ta cuisine, près de toi, et si ton resto est bien noté (4 sur 5 avec au moins 3 avis).</li>
          <li><b>Discret</b> : un resto sponsorisé sur dix au maximum, jamais en premier, toujours marqué « Sponsorisé ».</li>
          <li><b>Pas d’insistance</b> : deux fois par semaine au maximum pour une même personne, qui peut te masquer.</li>
          <li><b>Vue utile</b> : ton resto est resté à l’écran devant une de ces personnes. Le reste ne compte pas.</li>
        </ul>
        <p className="detail__muted">Ta note, tes avis et ta place dans les résultats normaux ne changent pas.</p>
      </section>

      {!current && (
        <section className="chart">
          <h2>Demander une mise en avant</h2>
          {!ready.verified && <p className="notice notice--soft">Ta fiche doit d’abord être vérifiée par notre équipe.</p>}
          {!ready.cuisines && <p className="notice notice--soft">Choisis entre une et quatre cuisines sur ta fiche, pour que l’on sache à qui la montrer. <Link to={`/restos/${id}/modifier`}>Modifier ma fiche</Link></p>}
          {can && (
            <>
              {!ready.rated && <p className="notice notice--soft">Il te faut une note de 4 sur 5 avec au moins 3 avis pour passer dans le fil. En attendant, tu apparaîtras seulement dans les recherches.</p>}
              <div className="manage" role="group" aria-label="Nombre de vues utiles">
                {packs.map((p) => <button key={p} type="button" className="pill" aria-pressed={views === p} onClick={() => setViews(p)}>{number.format(p)} vues utiles</button>)}
              </div>
              <p className="detail__muted" style={{ marginBottom: 12 }}>Le paiement en ligne n’est pas encore ouvert : tu ne paies rien ici. Notre équipe te contacte par mail avec le tarif, et rien ne démarre sans ton accord.</p>
              <button type="button" className="btn btn--primary" disabled={busy || !views} onClick={() => run(() => api.post('/campaigns', { resto: id, views }), 'Ta demande est envoyée. Notre équipe te contacte par mail.')}>Envoyer ma demande</button>
            </>
          )}
        </section>
      )}

      {items.length > 0 && (
        <>
          <h2>Tes mises en avant</h2>
          <ul className="tips">{items.map((c) => <Campaign key={c._id} c={c} busy={busy} onMove={(x, move) => run(() => api.post(`/campaigns/${x._id}/${move}`))} />)}</ul>
        </>
      )}
      <Link to="/mes-restos" className="btn btn--secondary">Retour à mes restaurants</Link>
    </section>
  )
}
