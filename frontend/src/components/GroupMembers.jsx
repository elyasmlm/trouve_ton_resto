import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import MemberLink from './MemberLink.jsx'
import ShareButton from './ShareButton.jsx'

// Membres du groupe, invitation et réglages
export default function GroupMembers({ group, me, onChange }) {
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [name, setName] = useState(group.name)
  const [error, setError] = useState('')

  const run = async (call) => {
    setError('')
    try {
      await call()
      return true
    } catch (err) {
      setError(errorMessage(err))
      return false
    }
  }
  const change = async (call) => (await run(call)) && onChange()

  return (
    <div className="chart">
      <h2>Membres</h2>
      <ul className="people">
        {group.members.map((m) => (
          <li key={m._id} className="people__row">
            <MemberLink member={m} />
            {m.is_owner && <span className="tag">Créateur</span>}
            {group.is_owner && m._id !== me._id && (
              <button type="button" className="btn btn--link" onClick={() => window.confirm(`Retirer ${m.username} du groupe ?`) && change(() => api.delete(`/groups/${group._id}/members/${m._id}`))}>Retirer</button>
            )}
          </li>
        ))}
      </ul>
      <div className="manage">
        <ShareButton path={`/groupes/rejoindre/${group.invite_code}`} title={group.name} text={`Rejoins « ${group.name} » pour choisir où on mange`}>{(copied) => (copied ? 'Lien copié !' : 'Inviter avec un lien')}</ShareButton>
        {group.is_owner && <button type="button" className="btn btn--link" onClick={() => window.confirm('Créer un nouveau lien ? L’ancien ne marchera plus.') && change(() => api.patch(`/groups/${group._id}`, { new_invite: true }))}>Changer le lien</button>}
      </div>
      <form
        className="prefs__add"
        onSubmit={async (e) => {
          e.preventDefault()
          if (await change(() => api.post(`/groups/${group._id}/members`, { username: username.trim() }))) setUsername('')
        }}
      >
        <input value={username} onChange={(e) => setUsername(e.target.value)} maxLength={30} placeholder="Pseudo d’un ami" aria-label="Pseudo d’un ami" autoCapitalize="none" />
        <button className="btn btn--secondary btn--small" disabled={!username.trim()}>Ajouter</button>
      </form>
      {group.is_owner && (
        <form
          className="prefs__add"
          onSubmit={(e) => {
            e.preventDefault()
            change(() => api.patch(`/groups/${group._id}`, { name: name.trim() }))
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label="Nom du groupe" required />
          <button className="btn btn--secondary btn--small" disabled={!name.trim() || name.trim() === group.name}>Renommer</button>
        </form>
      )}
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="manage">
        <button type="button" className="btn btn--link" onClick={async () => window.confirm('Quitter ce groupe ?') && (await run(() => api.delete(`/groups/${group._id}/members/${me._id}`))) && navigate('/groupes')}>Quitter le groupe</button>
        {group.is_owner && <button type="button" className="btn btn--link" onClick={async () => window.confirm('Supprimer le groupe, ses sorties et ses messages pour tout le monde ?') && (await run(() => api.delete(`/groups/${group._id}`))) && navigate('/groupes')}>Supprimer le groupe</button>}
      </div>
    </div>
  )
}
