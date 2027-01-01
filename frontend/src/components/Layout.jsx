import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'
import { ChevronLeftIcon, GearIcon, LogoMark, PlusIcon, SearchIcon } from './Icons.jsx'
import Avatar from './Avatar.jsx'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { titleFor } from '../utils/titles.js'
import { useMediaQuery } from '../hooks/useMediaQuery.js'
import { useNotifications } from '../notifications/useNotifications.js'
import Screen from '../screens/Screen.jsx'
import { overlay, parentOf, TABS, tabOf } from '../screens/stack.js'
import { useScreens } from '../screens/useScreens.js'
import LegalLinks from './LegalLinks.jsx'
import NotificationBell from './NotificationBell.jsx'
import { NAV_ITEMS } from './navItems.js'
import PlusSheet from './PlusSheet.jsx'
import { useUnsaved } from '../hooks/useUnsaved.js'
import ConfirmSheet from './ConfirmSheet.jsx'

function Brand() {
  return (
    <Link to="/" className="logo" aria-label="Trouve Ton Resto, accueil">
      <LogoMark className="logo__mark" />
      <span>
        Trouve Ton Resto
      </span>
    </Link>
  )
}

function SearchBar() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('q') || '')

  const submit = (e) => {
    e.preventDefault()
    const query = q.trim()
    navigate(query ? `/recherche?q=${encodeURIComponent(query)}` : '/recherche')
  }

  return (
    <form className="search" role="search" onSubmit={submit}>
      <SearchIcon />
      <input
        type="search"
        enterKeyHint="search"
        placeholder="Cherche ton resto…"
        aria-label="Chercher un resto"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onClick={() => navigate(q.trim() ? `/recherche?q=${encodeURIComponent(q.trim())}` : '/recherche', { state: { focus: true } })}
      />
    </form>
  )
}

function Header({ pathname, tab, places, onPlus, landing }) {
  const { user } = useAuth()
  const onSearchPage = pathname === '/recherche' // la page a son propre champ, avec suggestions
  return (
    <header className="header">
      <div className="header__inner">
        <Brand />
        <nav className="header__nav" aria-label="Navigation principale">
          {!landing && NAV_ITEMS.slice(0, 3).map(({ to, label }) => (
            <Link key={to} to={places[to] || to} className={tab === to ? 'is-active' : undefined} aria-current={pathname === to ? 'page' : undefined}>{label}</Link>
          ))}
        </nav>
        {onSearchPage || landing ? <div className="search" aria-hidden="true" /> : <SearchBar />}
        <div className="header__actions">
          {!landing && <button type="button" className="icon-btn" onClick={onPlus} aria-label="Ajouter" aria-haspopup="dialog"><PlusIcon /></button>}
          {user ? (
            <>
              <NotificationBell className="icon-btn" />
              <Link to="/compte" className="pdp-link" aria-label="Moi"><Avatar member={user} size={36} /></Link>
            </>
          ) : (
            <Link to="/connexion" className="btn btn--primary btn--small">Connexion</Link>
          )}
        </div>
      </div>
    </header>
  )
}

const BAR_PX = 52

// Le nom de la page, dans la barre du haut, une fois que son grand titre est passé derrière
function useSmallTitle(key) {
  const [title, setTitle] = useState('')
  useEffect(() => {
    const update = () => {
      const h1 = document.querySelector('.screen:not([hidden], [data-kind="over"]) h1')
      setTitle(h1 && h1.getBoundingClientRect().bottom < BAR_PX ? (h1.dataset.title || h1.textContent).trim() : '')
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [key])
  return title
}

// Barre du haut du téléphone : revenir en arrière, et savoir où l'on est
function PhoneBar({ location, canGoBack }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { pathname, search, key } = location
  const title = useSmallTitle(key)
  const signing = ['/connexion', '/inscription', '/mot-de-passe-oublie'].includes(pathname)
  return (
    <header className={title ? 'phonebar is-scrolled' : 'phonebar'}>
      {TABS.includes(pathname) ? (
        <Brand />
      ) : (
        <button type="button" className="icon-btn" onClick={() => (canGoBack ? navigate(-1) : navigate(parentOf(pathname), { replace: true }))} aria-label="Retour">
          <ChevronLeftIcon />
        </button>
      )}
      <span className="phonebar__title" aria-hidden="true">{title}</span>
      {user && pathname === '/compte' && (
        <span className="phonebar__tools">
          <NotificationBell className="icon-btn" />
          <Link to="/reglages" className="icon-btn" aria-label="Réglages"><GearIcon /></Link>
        </span>
      )}
      {!user && !signing && (
        <Link to="/connexion" state={{ from: pathname + search }} className="btn btn--primary btn--small">
          Connexion
        </Link>
      )}
    </header>
  )
}

function TabBar({ pathname, tab, places, onPlus }) {
  const { unread } = useNotifications()
  const item = ({ to, label, icon: Icon }) => {
    const here = pathname === to
    const fresh = to === '/compte' && unread > 0
    return (
      <li key={to}>
        <Link
          to={places[to] || to}
          className={tab === to ? 'tab active' : 'tab'}
          aria-current={here ? 'page' : undefined}
          aria-label={fresh ? `${label}, du nouveau` : undefined}
          onClick={(e) => {
            if (!here) return
            e.preventDefault()
            window.dispatchEvent(new Event('ttr:top'))
          }}
        >
          <span className="tab__icon">
            <Icon />
            {fresh && <i className="tab__dot" />}
          </span>
          <span>{label}</span>
        </Link>
      </li>
    )
  }
  return (
    <nav className="tabbar" aria-label="Navigation principale">
      <ul className="tabbar__list">
        {NAV_ITEMS.slice(0, 2).map(item)}
        <li>
          <button type="button" className="tab tab--add" onClick={onPlus} aria-label="Ajouter" aria-haspopup="dialog">
            <PlusIcon />
          </button>
        </li>
        {NAV_ITEMS.slice(2).map(item)}
      </ul>
    </nav>
  )
}

function Footer() {
  return (
    <footer className="footer">
      <div className="footer__inner">
        <div>
          <Link to="/" className="logo" aria-label="Trouve Ton Resto, accueil">
            <LogoMark className="logo__mark" />
            <span>Trouve Ton Resto</span>
          </Link>
          <p>Des restos autour de toi, une recherche qui comprend vraiment ton envie.</p>
        </div>
        <div>
          <nav aria-label="Liens du pied de page">
            <Link to="/">Accueil</Link>
            <Link to="/recherche">Recherche</Link>
            <Link to="/communaute">La vie des restos</Link>
            <Link to="/ajouter">Ajouter un resto</Link>
          </nav>
          <LegalLinks className="footer__legal" />
          <small>© {new Date().getFullYear()} Trouve Ton Resto</small>
        </div>
      </div>
    </footer>
  )
}

export default function Layout({ routes }) {
  const { user, guest, loading } = useAuth()
  const { pathname } = useLocation()
  const stack = useScreens(user?._id)
  const { screens, id: current, reloads, reload } = stack
  const phone = useMediaQuery('(max-width: 879px)')
  useUnsaved()
  const [plus, setPlus] = useState(false)
  const navigate = useNavigate()
  // une fiche se pose sur la page d'où l'on vient (feuille ou panneau) ; les barres restent celles de cette page
  const { under: below, steps, inside } = overlay(stack)
  // sur ordinateur, la carte reste utilisable à côté de la fiche
  const beside = !phone && below === '/recherche'
  const shown = below ? screens.find((s) => s.id === below).location : stack.location
  const close = useCallback(() => navigate(-steps), [navigate, steps])
  usePageTitle(titleFor(pathname))
  // La page d'accueil visiteur est une page de présentation : pas de barre du bas
  const landing = pathname === '/' && !user && !guest && !loading
  // un onglet se rouvre là où on l'a laissé, avec ses filtres
  const places = Object.fromEntries(screens.filter((s) => TABS.includes(s.id)).map((s) => [s.id, s.location.pathname + s.location.search]))
  return (
    <div className={landing ? 'shell shell--landing' : 'shell'}>
      <a className="skip" href="#contenu">
        Aller au contenu
      </a>
      <div className="bars" inert={Boolean(below) && !beside}>{phone ? <PhoneBar location={shown} canGoBack={stack.index > 0} /> : <Header pathname={shown.pathname} tab={tabOf(stack)} places={places} onPlus={() => setPlus(true)} landing={landing} />}</div>
      <main id="contenu" className="main">
        {screens.map((s) => (
          <Screen key={`${s.id} ${s.version} ${reloads[s.id] || 0}`} id={s.id} routes={routes} location={s.location} state={s.id === current ? 'front' : s.id === below ? 'behind' : 'hidden'} back={s.back} moved={s.moved} onIdle={reload} inside={s.id === current ? inside : 0} opened={s.id === below ? stack.location.pathname.split('/')[2] : null} onClose={s.id === current && below ? close : null} beside={beside} covered={phone && below === '/'} />
        ))}
      </main>
      <Footer />
      {!landing && <TabBar pathname={shown.pathname} tab={tabOf(stack)} places={places} onPlus={() => setPlus(true)} />}
      <ConfirmSheet />
      {plus && <PlusSheet onClose={() => setPlus(false)} />}
    </div>
  )
}
