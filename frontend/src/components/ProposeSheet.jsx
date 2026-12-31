import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'

// Depuis la fiche d'un resto : le proposer dans une des sorties en cours de mes groupes
export default function ProposeSheet({ resto, onClose }) {
  const dialog = useRef(null)
  const [outings, setOutings] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
    api.get('/groups/outings/open').then((res) => setOutings(res.data.items)).catch((err) => setError(errorMessage(err)))
  }, [])

  const propose = async (o) => {
    setError('')
    try {
      await api.post(`/groups/${o.group._id}/outings/${o._id}/choices`, { resto: resto._id })
      setOutings((list) => list.map((x) => (x._id === o._id ? { ...x, restos: [...x.restos, resto._id] } : x)))
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <dialog ref={dialog} className="sheet" aria-labelledby="propose-title" onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current.close()}>
      <div className="sheet__inner">
        <div className="sheet__head">
          <div><h2 id="propose-title">Proposer à un groupe</h2><p>{resto.name}</p></div>
          <button type="button" className="icon-btn" onClick={() => dialog.current.close()} aria-label="Fermer">✕</button>
        </div>
        {error && <p className="alert" role="alert">{error}</p>}
        {outings?.length === 0 && <p>Aucune sortie en cours. <Link to="/groupes">Ouvrir mes groupes</Link> pour en lancer une.</p>}
        <ul className="mine">
          {(outings || []).map((o) => (
            <li key={o._id}>
              <div><b>{o.title || 'On mange où ?'}</b><small>{o.group.name}</small></div>
              {o.restos.includes(resto._id) ? <Link to={`/groupes/${o.group._id}`} className="btn btn--link">Proposé, voir</Link> : <button type="button" className="btn btn--primary btn--small" onClick={() => propose(o)}>Proposer</button>}
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  )
}
