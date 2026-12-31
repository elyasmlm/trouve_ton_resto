import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'
import { memberPath } from '../utils/members.js'
import { CameraIcon, ChevronRightIcon, ForkIcon, FriendsIcon, MapPinIcon } from './Icons.jsx'
import LogSheet from './LogSheet.jsx'
import RestoPicker from './RestoPicker.jsx'
import Sheet from './Sheet.jsx'

const CHOICES = [
  ['meal', ForkIcon, 'J’ai mangé quelque part'],
  ['/groupes', FriendsIcon, 'Lancer une sortie'],
  ['photos', CameraIcon, 'Ajouter des photos'],
  ['/ajouter', MapPinIcon, 'Ajouter un resto manquant'],
]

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
  if (step === 'photos') {
    return (
      <Sheet key="photos" title="Ajouter des photos" onClose={onClose}>
        <RestoPicker label="De quel resto ?" onPick={(r) => go(`/restos/${r._id}?photos=1`)} />
      </Sheet>
    )
  }
  return (
    <Sheet key="menu" title="Que veux-tu faire ?" onClose={onClose}>
      <ul className="choices">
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
