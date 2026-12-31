import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import Loader from '../components/Loader.jsx'

export default function Groups() {
  const navigate = useNavigate()
  const [groups, setGroups] = useState(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    api.get('/groups').then((res) => setGroups(res.data.items)).catch((err) => setError(errorMessage(err)))
  }, [])

  const create = async (e) => {
    e.preventDefault()
    setError('')
    try {
      navigate(`/groupes/${(await api.post('/groups', { name: name.trim() })).data.group._id}`)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <section className="wrap fade-in" style={{ maxWidth: 720 }}>
      <div className="feed-head">
        <span className="eyebrow">On mange où ?</span>
        <h1>Groupes de graille</h1>
        <p>Proposez des restos, votez, et décidez enfin.</p>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {!groups && !error && <Loader kind="rows" />}
      <ul className="mine">
        {(groups || []).map((g) => (
          <li key={g._id} className="group-row">
            <Link to={`/groupes/${g._id}`}>
              <b>{g.name}</b>
              <small>{g.members} membre{g.members > 1 ? 's' : ''}{g.open > 0 && ` · ${g.open} sortie${g.open > 1 ? 's' : ''} en cours`}</small>
            </Link>
            {g.unread > 0 && <span className="admin__badge" aria-label={`${g.unread} message${g.unread > 1 ? 's' : ''} non lu${g.unread > 1 ? 's' : ''}`}>{g.unread}</span>}
          </li>
        ))}
      </ul>
      <form className="card list-new" style={{ marginTop: 20 }} onSubmit={create}>
        <h2>Nouveau groupe</h2>
        <div className="prefs__add">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Ex. Les affamés du midi" aria-label="Nom du groupe" required />
          <button className="btn btn--primary btn--small" disabled={!name.trim()}>Créer</button>
        </div>
      </form>
    </section>
  )
}
