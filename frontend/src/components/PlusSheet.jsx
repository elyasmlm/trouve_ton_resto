import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../api/client.js'
import { useAuth } from '../auth/useAuth.js'
import { memberPath } from '../utils/members.js'
import { CameraIcon, ChevronRightIcon, ForkIcon, FriendsIcon, MapPinIcon, PlusIcon } from './Icons.jsx'
import Loader from './Loader.jsx'
import LogSheet from './LogSheet.jsx'
import RestoPicker from './RestoPicker.jsx'
import Sheet from './Sheet.jsx'

const CHOICES = [
  ['meal', ForkIcon, 'J’ai mangé quelque part'],
  ['outing', FriendsIcon, 'Lancer une sortie'],
  ['photos', CameraIcon, 'Ajouter des photos'],
  ['/ajouter', MapPinIcon, 'Ajouter un resto manquant'],
]

// Avec quel groupe ? Un toucher, et il ne reste plus qu'à lancer la sortie
function OutingStep({ onClose, go }) {
  const [groups, setGroups] = useState(null)
  useEffect(() => {
    api.get('/groups').then((res) => setGroups(res.data.items)).catch(() => setGroups([]))
  }, [])
  return (
    <Sheet key="outing" title="Avec qui ?" onClose={onClose}>
      {!groups && <Loader kind="rows" />}
      {groups && (
        <ul className="menu-list">
          {groups.map((g) => (
            <li key={g._id}><button type="button" onClick={() => go(`/groupes/${g._id}?sortie=1`)}><FriendsIcon /><span>{g.name}</span><ChevronRightIcon /></button></li>
          ))}
          <li><button type="button" onClick={() => go('/groupes')}><PlusIcon /><span>Nouveau groupe</span><ChevronRightIcon /></button></li>
        </ul>
      )}
    </Sheet>
  )
}

// Le bouton « + » de la barre du bas : tout ce qu'on peut ajouter, au même endroit
export default function PlusSheet({ onClose }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [step, setStep] = useState('menu')

  const go = (to, options) => {
    onClose()
    navigate(to, options)
  }
  const pick = (choice) => {
    if (!user) go('/connexion', { state: { from: choice.startsWith('/') ? choice : '/', notice: 'Connecte-toi pour ajouter quelque chose.' } })
    else if (choice.startsWith('/')) go(choice)
    else setStep(choice)
  }

  if (step === 'meal') return <LogSheet onClose={onClose} onSaved={() => navigate(`${memberPath(user.username)}?onglet=journal`)} />
  if (step === 'outing') return <OutingStep onClose={onClose} go={go} />
  if (step === 'photos') {
    return (
      <Sheet key="photos" title="Ajouter des photos" onClose={onClose}>
        <RestoPicker label="De quel resto ?" onPick={(r) => go(`/restos/${r._id}?photos=1`)} />
      </Sheet>
    )
  }
  return (
    <Sheet key="menu" title="Que veux-tu faire ?" onClose={onClose}>
      <ul className="menu-list">
        {CHOICES.map(([key, Icon, label]) => (
          <li key={key}>
            <button type="button" onClick={() => pick(key)}>
              <Icon />
              <span>{label}</span>
              <ChevronRightIcon />
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}
