import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import { BellIcon, CheckCircleIcon, ChevronRightIcon, LockIcon, LogoutIcon, ShopIcon, SlidersIcon, TrendIcon, UserIcon } from '../components/Icons.jsx'
import LegalLinks from '../components/LegalLinks.jsx'
import { ask } from '../utils/ask.js'

function Item({ icon: Icon, to, onClick, children, hint }) {
  const content = <><Icon /><span>{children}{hint && <small>{hint}</small>}</span>{to && <ChevronRightIcon />}</>
  return <li>{to ? <Link to={to}>{content}</Link> : <button type="button" onClick={onClick}>{content}</button>}</li>
}

export default function Settings() {
  const { user, logout, updateUser } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState('')

  const becomeRestaurateur = async () => {
    if (!(await ask('Passer ton compte en restaurateur ?', { text: 'Tes listes, avis et préférences sont conservés. Tu ne pourras pas revenir en arrière toi-même.', action: 'Devenir restaurateur' }))) return
    setError('')
    try {
      updateUser((await api.post('/users/me/restaurateur')).data.user)
      navigate('/mes-restos?bienvenue=1')
    } catch (err) {
      setError(errorMessage(err))
    }
  }
  const leave = () => {
    navigate('/')
    logout()
  }

  return (
    <section className="wrap fade-in settings">
      <h1>Réglages</h1>
      {error && <p className="alert" role="alert">{error}</p>}
      <h2>Mon compte</h2>
      <ul className="menu-list">
        <Item icon={UserIcon} to="/compte/profil" hint="Photo, présentation, couleurs, badges">Mon profil</Item>
        <Item icon={LockIcon} to="/compte/securite" hint="Mail, mot de passe, mes données">Connexion et sécurité</Item>
      </ul>
      <h2>Mes restos</h2>
      <ul className="menu-list">
        <Item icon={SlidersIcon} to="/preferences" hint="Cuisines, budget, régime">Mes goûts</Item>
        <Item icon={TrendIcon} to="/compte/algorithme" hint="Ce que le fil a compris de toi">Mon algorithme</Item>
        <Item icon={BellIcon} to="/communaute?onglet=abonnements" hint="Les restos suivis, et ceux qui te préviennent">Mes abonnements</Item>
      </ul>
      {['user', 'admin'].includes(user.role) && (
        <>
          <h2>Plus</h2>
          <ul className="menu-list">
            {user.role === 'user' && <Item icon={ShopIcon} onClick={becomeRestaurateur} hint="Gérer sa fiche et parler à ses clients">J’ai un restaurant</Item>}
            {user.role === 'admin' && <Item icon={CheckCircleIcon} to="/admin">Espace admin</Item>}
          </ul>
        </>
      )}
      <ul className="menu-list settings__out">
        <Item icon={LogoutIcon} onClick={leave}>Me déconnecter</Item>
      </ul>
      <LegalLinks className="legal-links" />
    </section>
  )
}
