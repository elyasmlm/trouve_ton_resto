import { startTransition, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client.js'
import { useAuth } from '../auth/useAuth.js'
import { Trophy } from '../components/Emblem.jsx'
import FeedCompass from '../components/FeedCompass.jsx'
import { BellIcon, ClockIcon, FeedIcon, FriendsIcon, MapIcon, MapPinIcon, SaveIcon } from '../components/Icons.jsx'
import { useGeolocation } from '../hooks/useGeolocation.js'
import { useMediaQuery } from '../hooks/useMediaQuery.js'
import { openText } from '../utils/hours.js'
import { remember } from '../utils/known.js'
import { distance, number } from '../utils/resto.js'
import { wayTo } from '../utils/way.js'

// [recherche, mot, « voir les … restos »] ; les téléphones montrent les premiers
const DISHES = [
  ['pizza', 'Pizza', 'de pizzas'],
  ['couscous', 'Couscous', 'de couscous'],
  ['kebab', 'Kebab', 'de kebabs'],
  ['ramen', 'Ramen', 'de ramen'],
  ['burger', 'Burger', 'de burgers'],
  ['tajine', 'Tajine', 'de tajines'],
  ['sushi', 'Sushi', 'de sushis'],
  ['tacos', 'Tacos', 'de tacos'],
  ['curry', 'Curry', 'de curry'],
  ['falafel', 'Falafel', 'de falafels'],
  ['brunch', 'Brunch', 'pour bruncher'],
  ['grillades', 'Grillades', 'de grillades'],
]
const ON_PHONE = 10
const SHOWN = 3

const FREE = [
  [MapIcon, 'Ce qui est ouvert autour de toi'],
  [ClockIcon, 'Les horaires, les photos, les avis'],
  [MapPinIcon, 'Le chemin jusqu’à la porte'],
]
const MEMBER = [
  [FeedIcon, 'Un fil qui apprend tes goûts'],
  [FriendsIcon, 'Un vote pour décider à plusieurs'],
  [SaveIcon, 'Tes envies et tes repas, gardés'],
  [BellIcon, 'Les nouvelles de tes restos préférés'],
]
const BADGES = ['review_1', 'cuisine_burger', 'review_100', 'cuisine_moroccan', 'night_owl', 'added_50', 'cuisine_japanese', 'cities_10', 'vegan_5', 'paris_5']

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
function Served({ dish: [query, name, phrase], from, onAgain }) {
  const { continueAsGuest } = useAuth()
  const geo = useGeolocation()
  const coords = geo.status === 'granted' ? geo.coords : null
  const found = useDish(query, coords)
  const root = useRef(null)
  useEffect(() => root.current.focus({ preventScroll: true }), [])
  const line = !found ? 'On cherche les meilleures adresses…' : found.failed ? 'Les restos n’ont pas pu charger.' : found.open > 0 ? `${number(found.open)} ${found.open > 1 ? 'restos ouverts' : 'resto ouvert'} en ce moment` : 'Tout est fermé à cette heure, garde ces adresses'
  return (
    <div ref={root} tabIndex={-1} className="served" style={{ '--x': `${from.x}px`, '--y': `${from.y}px`, '--r': `${from.r}px` }}>
      <h2><span className="sr-only">{name}</span><Trophy dish={query} name={name} /></h2>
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
                  <span>{[coords ? distance(wayTo(coords, r)?.meters) : r.location?.city, openText(r).toLowerCase() || 'horaires à vérifier'].filter(Boolean).join(', ')}</span>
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
          <FeedCompass key={`${round} ${phone}`} dishes={phone ? DISHES.slice(0, ON_PHONE) : DISHES} onPick={setWanted} onEat={(key, from) => setServed({ dish: DISHES.find(([q]) => q === key), from })}>
            <h1>T’as faim{'\u00a0'}?</h1>
          </FeedCompass>
          <div className="feast__strip">
            <p>Lance un plat dans la boussole. Elle te dit où le manger.</p>
            <div>
              <Link to="/inscription" className="btn btn--primary">Créer mon compte</Link>
              <button type="button" className="btn btn--link" onClick={continueAsGuest}>Explorer sans compte</button>
            </div>
          </div>
        </div>
        {served && <Served dish={served.dish} from={served.from} onAgain={again} />}
      </section>

      <section className="offer" aria-label="Ce que tu peux faire">
        {[['Sans compte', FREE], ['Avec un compte', MEMBER]].map(([title, items]) => (
          <div key={title}>
            <h2>{title}</h2>
            <ul>{items.map(([Icon, text]) => <li key={text}><Icon /> {text}</li>)}</ul>
          </div>
        ))}
        <p>Chaque resto est halal, ou propose une option végé ou pescétarienne. Quand l’info n’est pas confirmée, on te le dit sur sa fiche.</p>
      </section>

      <section className="shelf" aria-labelledby="badges">
        <h2 id="badges">50 badges à décrocher</h2>
        <p>Un avis, un resto ajouté, une nouvelle ville : chaque repas peut en débloquer un.</p>
        <div aria-hidden="true">{BADGES.map((code) => <img key={code} src={`/badges/${code}.svg`} alt="" width="256" height="256" loading="lazy" />)}</div>
      </section>

      <section className="owner" aria-labelledby="owner">
        <h2 id="owner">Tu tiens un resto ?</h2>
        <p>Rattache ta fiche, annonce tes nouveaux plats, réponds aux avis et vois combien de personnes viennent te trouver.</p>
        <Link to="/inscription" state={{ role: 'restaurateur' }} className="btn owner__go">Inscrire mon resto</Link>
      </section>
    </div>
  )
}
