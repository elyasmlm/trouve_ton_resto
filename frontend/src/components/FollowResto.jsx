import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import { BellIcon } from './Icons.jsx'

// Suivre un resto, puis choisir si on veut aussi être prévenu : les deux sont séparés, personne ne reçoit rien sans l'avoir demandé
export default function FollowResto({ restoId, community, onChange }) {
  const { user } = useAuth()
  const location = useLocation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!user) {
    return <Link to="/connexion" state={{ from: location.pathname + location.search, notice: 'Connecte-toi pour suivre un resto.' }} className="btn btn--secondary btn--small">Suivre</Link>
  }
  const run = async (call) => {
    setBusy(true)
    setError('')
    try {
      onChange((await call()).data.community)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }
  const url = `/restos/${restoId}/follow`
  const { following, notify } = community
  return (
    <>
      <button type="button" className="btn btn--small btn--secondary" aria-pressed={following} disabled={busy} onClick={() => run(() => (following ? api.delete(url) : api.put(url)))}>
        {following ? 'Suivi ✓' : 'Suivre'}
      </button>
      {following && (
        <button type="button" className="btn btn--small btn--secondary" aria-pressed={notify} disabled={busy} onClick={() => run(() => api.put(url, { notify: !notify }))}>
          <BellIcon /> {notify ? 'Prévenu ✓' : 'Me prévenir'}
        </button>
      )}
      {error && <p className="alert" role="alert">{error}</p>}
    </>
  )
}
