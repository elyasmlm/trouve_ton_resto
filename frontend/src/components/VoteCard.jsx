import { useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client.js'
import { dishOf } from '../utils/dish.js'
import { Thumb } from './RestoRow.jsx'

const when = new Intl.DateTimeFormat('fr', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
const SHOWN = 3

// Une sortie en cours : on vote d'un toucher, sans ouvrir le groupe
export default function VoteCard({ outing: initial }) {
  const [outing, setOuting] = useState(initial)
  const [busy, setBusy] = useState(false)
  const { group } = initial
  const choices = outing.choices.filter((c) => c.resto)
  const total = choices.reduce((n, c) => n + c.votes.yes.length, 0)
  // l'ordre reste celui de l'ouverture : rien ne bouge sous le doigt
  const shown = initial.choices.filter((c) => c.resto).slice(0, SHOWN).map((c) => choices.find((x) => x._id === c._id)).filter(Boolean)

  const vote = async (choice) => {
    setBusy(true)
    await api
      .put(`/groups/${group._id}/outings/${outing._id}/choices/${choice._id}/vote`, { vote: choice.mine === 'yes' ? null : 'yes' })
      .then((res) => setOuting(res.data.outing))
      .catch(() => {})
    setBusy(false)
  }
  const more = choices.length - shown.length
  return (
    <article className="vote">
      <p>{[group.name, outing.when && when.format(new Date(outing.when))].filter(Boolean).join(', ')}</p>
      <h3>{outing.title || 'On mange où ?'}</h3>
      {shown.map((c) => (
        <button key={c._id} type="button" className="vote__option" aria-pressed={c.mine === 'yes'} disabled={busy} onClick={() => vote(c)} style={{ '--share': total ? c.votes.yes.length / total : 0 }}>
          <Thumb src={c.resto.thumb} kind={dishOf(c.resto, c.resto.cuisines)} />
          <span>{c.resto.name}</span>
          <b>{c.votes.yes.length} voix</b>
        </button>
      ))}
      <Link to={`/groupes/${group._id}`}>{!shown.length ? 'Proposer le premier resto' : more > 0 ? `Voir la sortie (${more} de plus)` : 'Voir la sortie'}</Link>
    </article>
  )
}
