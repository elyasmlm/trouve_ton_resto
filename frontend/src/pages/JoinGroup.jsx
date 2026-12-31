import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import Loader from '../components/Loader.jsx'

// Arrivée par un lien d'invitation : on voit ce qu'on rejoint avant d'accepter
export default function JoinGroup() {
  const { code } = useParams()
  const navigate = useNavigate()
  const [group, setGroup] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .get(`/groups/join/${encodeURIComponent(code)}`)
      .then((res) => (res.data.group.joined ? navigate(`/groupes/${res.data.group._id}`, { replace: true }) : setGroup(res.data.group)))
      .catch((err) => setError(errorMessage(err)))
  }, [code, navigate])

  const join = async () => {
    try {
      navigate(`/groupes/${(await api.post(`/groups/join/${encodeURIComponent(code)}`)).data.group._id}`, { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  if (!group && !error) return <Loader />
  return (
    <section className="soon wrap fade-in">
      <span className="tag">Invitation</span>
      {group && (
        <>
          <h1>{group.name}</h1>
          <p>{group.owner} t’invite à choisir où manger, avec {group.members} membre{group.members > 1 ? 's' : ''}. Ils verront ton pseudo, ta photo et tes votes.</p>
        </>
      )}
      {error && <p className="alert" role="alert">{error}</p>}
      {group ? <button type="button" className="btn btn--primary" onClick={join}>Rejoindre le groupe</button> : <Link to="/groupes" className="btn btn--primary">Mes groupes</Link>}
    </section>
  )
}
