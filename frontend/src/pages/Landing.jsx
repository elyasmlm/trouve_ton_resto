import { startTransition, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client.js'
import { useAuth } from '../auth/useAuth.js'
import DishArt from '../components/DishArt.jsx'
import FeedCompass from '../components/FeedCompass.jsx'
import { MapPinIcon } from '../components/Icons.jsx'
import Lettering from '../components/Lettering.jsx'
import { useGeolocation } from '../hooks/useGeolocation.js'
import { useMediaQuery } from '../hooks/useMediaQuery.js'
import { openText } from '../utils/hours.js'
import { remember } from '../utils/known.js'
import { distance, number } from '../utils/resto.js'
import { wayTo } from '../utils/way.js'

// [recherche, dessin, nom, « voir les … restos », couleur, deuxième couleur, encre]
const DISHES = [
  ['pizza', 'pizza', 'Pizza', 'de pizzas', '#c2452b', '#ad3a22', '#fffcf3'],
  ['ramen', 'noodles', 'Ramen', 'de ramen', '#f08a3c', '#e67d2d', '#432d25'],
  ['burger', 'burger', 'Burger', 'de burgers', '#8fc078', '#82b46a', '#432d25'],
  ['couscous', 'tajine', 'Couscous', 'de couscous', '#5b4035', '#4c342a', '#fffcf3'],
  ['sushi', 'sushi', 'Sushi', 'de sushis', '#2c5f52', '#255347', '#fffcf3'],
  ['kebab', 'wrap', 'Kebab', 'de kebabs', '#f2b8a0', '#ecab90', '#432d25'],
  ['curry', 'curry', 'Curry', 'de curry', '#ffe08a', '#ffd76b', '#432d25'],
  ['brunch', 'cake', 'Brunch', 'pour bruncher', '#9fc9cf', '#91bdc4', '#432d25'],
]
const SHOWN = 3

// Ce que l'appli sait faire, présenté comme une carte de restaurant : [plat, description, à quelles conditions]
const MENU = [
  ['La carte autour de toi', 'Ce qui est ouvert en ce moment, et le temps à pied.', 'sans compte'],
  ['La fiche de chaque resto', 'Horaires, photos, avis par critère et direction à prendre.', 'sans compte'],
  ['Le fil à ton goût', 'Des restos en photo, qui s’affinent à chaque visite.', 'avec un compte'],
  ['Le vote entre amis', '« On mange où ? » Le groupe choisit en un toucher.', 'avec un compte'],
  ['Les listes et le journal', 'Tes envies, tes repas, tes notes, et ton année en résumé.', 'avec un compte'],
  ['Les nouvelles de tes restos', 'Le nouveau plat ou le bon plan, dès qu’il sort.', 'avec un compte'],
]

const byName = (items) => items.filter((r, i) => items.findIndex((x) => x.name === r.name) === i)

// Les vrais restos d'un plat : ouverts en ce moment, sinon ceux à retenir pour plus tard
const known = {} // d'un plat à l'autre, rien n'est redemandé
function useDish(query, coords) {
  const [found, setFound] = useState(known)
  const place = coords ? `${coords.lat},${coords.lng}` : ''
  const key = `${query} ${place}`
  const has = Boolean(found[key])
  useEffect(() => {
    if (has || !query) return undefined
    let cancelled = false
    const ask = (params) => api.get('/restos', { params: { q: query, limit: 12, sort: 'for_you', ...(coords && { lat: coords.lat, lng: coords.lng, sort: 'distance' }), ...params } }).then((res) => res.data)
    Promise.all([ask({ open: 'now' }), ask({})])
      .then(([open, all]) => {
        const now = byName(open.items)
        const items = (now.length >= SHOWN ? now : byName([...now, ...all.items])).slice(0, SHOWN)
        remember(items)
        known[key] = { items, total: all.total, open: open.total }
        setFound((f) => ({ ...f, [key]: known[key] }))
      })
      .catch(() => !cancelled && setFound((f) => ({ ...f, [key]: { items: [], failed: true } })))
    return () => {
      cancelled = true
    }
  }, [key, has, query, coords])
  return found[key]
}

// Le plat avalé : son nom en énorme, et trois vrais restos pour le manger tout de suite
function Served({ dish: [query, kind, name, phrase, color, shade, ink], from, onAgain }) {
  const { continueAsGuest } = useAuth()
  const geo = useGeolocation()
  const coords = geo.status === 'granted' ? geo.coords : null
  const found = useDish(query, coords)
  const root = useRef(null)
  useEffect(() => root.current.focus({ preventScroll: true }), [])
  const line = !found ? 'On cherche les meilleures adresses…' : found.failed ? 'Les restos n’ont pas pu charger.' : found.open > 0 ? `${number(found.open)} ${found.open > 1 ? 'restos ouverts' : 'resto ouvert'} en ce moment` : 'Tout est fermé à cette heure, garde ces adresses'
  return (
    <div ref={root} tabIndex={-1} className="served" style={{ '--color': color, '--shade': shade, '--ink-on': ink, '--x': `${from.x}px`, '--y': `${from.y}px` }}>
      <h2><Lettering text={name} /></h2>
      <div className="served__dish" aria-hidden="true"><DishArt kind={kind} /></div>
      <div className="served__find">
        <div className="served__line">
          <p role="status">{line}</p>
          {!coords && ['idle', 'asking'].includes(geo.status) && (
            <button type="button" onClick={geo.request} disabled={geo.status === 'asking'}><MapPinIcon /> {geo.status === 'asking' ? 'Localisation…' : 'Près de moi'}</button>
          )}
        </div>
        <ul aria-busy={!found}>
          {(found?.items || Array.from({ length: SHOWN }, () => null)).map((r, i) => (
            <li key={r?._id || i}>
              {r ? (
                <Link to={`/restos/${r._id}`}>
                  <b>{r.name}</b>
                  <span>{openText(r) || 'Horaires à vérifier'}</span>
                  <small>{coords ? distance(wayTo(coords, r)?.meters) : r.location?.city}</small>
                </Link>
              ) : (
                <i aria-hidden="true" />
              )}
            </li>
          ))}
        </ul>
        <div className="served__cta">
          {/* la recherche s'ouvre et le mode invité s'active dans le même affichage */}
          <Link to={`/recherche?q=${query}`} className="btn served__go" onClick={() => startTransition(continueAsGuest)}>{found?.total ? `Voir les ${number(found.total)} restos ${phrase}` : 'Voir la carte'}</Link>
          <button type="button" className="btn served__again" onClick={onAgain}>J’ai encore faim</button>
        </div>
      </div>
    </div>
  )
}

const Fork = () => <svg viewBox="0 0 60 420" aria-hidden="true"><path d="M30 412V150M10 12v104c0 46 40 46 40 0V12M30 12v110" /></svg>
const Knife = () => <svg viewBox="0 0 60 420" aria-hidden="true"><path d="M36 412V12C8 40 2 150 14 236h22z" fill="#fffcf3" /></svg>

// La page des visiteurs : on nourrit la boussole d'un plat, elle répond avec de vrais restos
export default function Landing() {
  const { continueAsGuest } = useAuth()
  const phone = useMediaQuery('(max-width: 699px)')
  const [round, setRound] = useState(0)
  const [served, setServed] = useState(null) // { dish, from }
  const [wanted, setWanted] = useState(null)
  const feast = useRef(null)
  const again = () => {
    setServed(null)
    setRound((n) => n + 1)
    feast.current.focus({ preventScroll: true }) // au clavier, on repart du début de la scène
  }
  useDish(wanted, null) // dès qu'un plat est saisi, ses restos sont demandés : ils sont là quand la boussole l'avale

  return (
    <div className="landing">
      <section ref={feast} tabIndex={-1} className="feast" aria-label="Nourris la boussole">
        <div className="feast__play" inert={Boolean(served)}>
          <FeedCompass key={`${round} ${phone}`} dishes={DISHES} copies={phone ? 13 : 20} onPick={setWanted} onEat={(key, from) => setServed({ dish: DISHES.find(([q]) => q === key), from })}>
            <h1 data-title="T’as faim ?"><Lettering text={'T’as faim\u00a0?'} /></h1>
          </FeedCompass>
          <div className="feast__strip">
            <p>Jette un plat dans la boussole, elle te trouve où le manger.</p>
            <div>
              <Link to="/inscription" className="btn btn--primary">Créer mon compte</Link>
              <button type="button" className="btn btn--link" onClick={continueAsGuest}>Explorer sans compte</button>
            </div>
          </div>
        </div>
        {served && <Served dish={served.dish} from={served.from} onAgain={again} />}
      </section>

      <section className="table" aria-labelledby="menu">
        <Fork />
        <div className="menu">
          <h2 id="menu"><Lettering text="Au menu" /></h2>
          <dl>
            {MENU.map(([title, text, when]) => (
              <div key={title}>
                <dt><span>{title}</span><i aria-hidden="true" /><small>{when}</small></dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
          <p className="menu__foot">Chaque resto est halal ou propose une option végé. Quand l’info n’est pas confirmée, on te le dit sur sa fiche.</p>
        </div>
        <Knife />
      </section>

      <section className="owner" aria-labelledby="owner">
        <h2 id="owner">Tu tiens un resto ?</h2>
        <p>Rattache ta fiche, annonce tes nouveaux plats, réponds aux avis et vois combien de personnes viennent te trouver.</p>
        <Link to="/inscription" state={{ role: 'restaurateur' }} className="btn owner__go">Inscrire mon resto</Link>
      </section>
    </div>
  )
}
