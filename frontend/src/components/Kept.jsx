import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client.js'
import { useLists } from '../lists/useLists.js'
import { dishOf } from '../utils/dish.js'
import { openText } from '../utils/hours.js'
import { remember } from '../utils/known.js'
import Dial from './Dial.jsx'
import Loader from './Loader.jsx'
import { Thumb } from './RestoRow.jsx'
import { useBatch } from '../hooks/useBatch.js'
import { useDragScroll } from '../hooks/useDragScroll.js'

// Les restos gardés, liste par liste, en photos
export default function Kept() {
  const { lists, status } = useLists()
  const [chosen, setChosen] = useState(null)
  const [state, setState] = useState({ id: null, restos: [] })
  const list = lists.find((l) => l._id === chosen) || lists[0]
  const stamp = list && `${list._id} ${list.restos.join()}` // un resto ajouté ou retiré recharge la grille

  useEffect(() => {
    if (!stamp) return undefined
    const [id] = stamp.split(' ')
    let cancelled = false
    api.get(`/lists/${id}`).then((res) => {
      if (cancelled) return
      remember(res.data.restos)
      setState({ id, restos: res.data.restos })
    }).catch(() => !cancelled && setState({ id, restos: [], error: true }))
    return () => {
      cancelled = true
    }
  }, [stamp])

  const { shown, rest, more } = useBatch(state.restos, state.id)
  const chips = useDragScroll()

  if (!list) return status === 'error' ? <p className="alert">Impossible de charger tes listes.</p> : <Loader kind="cards" />
  const ready = state.id === list._id
  return (
    <>
      <div className="chips-row" ref={chips} role="group" aria-label="Mes listes">
        {lists.map((l) => (
          <button key={l._id} type="button" className="chip-btn" aria-pressed={l._id === list._id} onClick={() => setChosen(l._id)}>{l.name} <small>{l.count}</small></button>
        ))}
        <Link to="/listes" className="chip-btn">Gérer mes listes</Link>
      </div>
      {!ready && <Loader kind="cards" />}
      {ready && state.error && <p className="alert">Impossible de charger cette liste. Réessaie dans un instant.</p>}
      {ready && !state.error && state.restos.length === 0 && (
        <div className="void">
          <Dial bearing={40} />
          <h2>Rien ici pour l’instant</h2>
          <p>Touche « Garder » sur un resto qui te tente.</p>
        </div>
      )}
      {ready && (
        <ul className="grid">
          {shown.map((r) => (
            <li key={r._id}>
              <Link to={`/restos/${r._id}`}>
                <Thumb src={r.photos?.[0]?.thumb} kind={dishOf(r)} />
                <b title={r.name}>{r.name}</b>
                <small>{openText(r) || r.location?.city}</small>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {ready && rest > 0 && <button type="button" className="btn btn--secondary btn--block feed__more" onClick={more}>Voir plus ({rest})</button>}
      {ready && state.restos.length > 0 && <Link to={`/listes/${list._id}`} className="btn btn--secondary btn--small">Ouvrir « {list.name} »</Link>}
    </>
  )
}
