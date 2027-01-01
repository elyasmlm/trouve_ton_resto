import { useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client.js'
import { usePages } from '../hooks/usePages.js'
import { dayLabel, memberPath } from '../utils/members.js'
import Loader from './Loader.jsx'
import LogSheet from './LogSheet.jsx'
import MiniResto from './MiniResto.jsx'
import Stars from './Stars.jsx'
import { ask } from '../utils/ask.js'

const month = new Intl.DateTimeFormat('fr', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const monthOf = (day) => month.format(new Date(`${day}T12:00:00Z`))

// Journal d'un membre, regroupé par mois. `mine` : on peut ajouter, modifier et supprimer.
export default function JournalList({ username, mine }) {
  const journal = usePages(`/${memberPath(username).replace('/membres', 'members')}/journal`)
  const [sheet, setSheet] = useState(null) // { visit } ou {} pour un ajout

  const remove = async (visit) => {
    if (!(await ask('Retirer ce repas de ton journal ?', { action: 'Retirer', danger: true }))) return
    await api.delete(`/journal/${visit._id}`).catch(() => {})
    journal.reload()
  }

  if (journal.status === 'loading') return <Loader kind="rows" />
  if (journal.status === 'private') return <p className="notice">Ce journal est réservé à ses amis : il faut vous suivre tous les deux.</p>
  if (journal.status === 'error') return <p className="alert">Impossible de charger ce journal.</p>
  return (
    <div>
      {mine && (
        <div className="manage">
          <button type="button" className="btn btn--primary" onClick={() => setSheet({})}>
            Ajouter un repas
          </button>
          <Link to="/bilan" className="btn btn--secondary">Mon année</Link>
        </div>
      )}
      {journal.items.length === 0 && <p className="detail__muted">{mine ? 'Ton journal est vide. Note ton dernier resto pour commencer.' : 'Rien pour le moment.'}</p>}
      <ol className="journal">
        {journal.items.map((v, i) => (
          <li key={v._id}>
            {(i === 0 || monthOf(v.day) !== monthOf(journal.items[i - 1].day)) && <h3>{monthOf(v.day)}</h3>}
            <article className="entry">
              <MiniResto resto={v.resto} />
              <div>
                <time dateTime={v.day}>{dayLabel(v.day)}</time>
                {v.rating && <Stars value={v.rating} />}
                {v.again === true && <span className="trait">J’y retourne</span>}
                {v.again === false && <span className="trait">Une fois suffit</span>}
                {v.note && <p>{v.note}</p>}
                {mine && v.with?.length > 0 && <small>Avec {v.with.join(', ')}</small>}
                {mine && (
                  <div className="myreview__actions">
                    {v.resto && <button type="button" className="btn btn--link" onClick={() => setSheet({ visit: v })}>Modifier</button>}
                    <button type="button" className="btn btn--link" onClick={() => remove(v)}>Supprimer</button>
                  </div>
                )}
              </div>
            </article>
          </li>
        ))}
      </ol>
      {journal.more && <button type="button" className="btn btn--secondary" onClick={journal.loadMore}>Voir plus</button>}
      {sheet && <LogSheet visit={sheet.visit} onClose={() => setSheet(null)} onSaved={journal.reload} />}
    </div>
  )
}
