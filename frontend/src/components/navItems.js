import { FeedIcon, FriendsIcon, MapIcon, UserIcon } from './Icons.jsx'

// Les quatre onglets du téléphone, de part et d'autre du bouton « + »
export const NAV_ITEMS = [
  { to: '/', label: 'Pour toi', icon: FeedIcon },
  { to: '/recherche', first: '/recherche?view=map', label: 'Carte', icon: MapIcon },
  { to: '/amis', label: 'Amis', icon: FriendsIcon },
  { to: '/compte', label: 'Moi', icon: UserIcon },
]
