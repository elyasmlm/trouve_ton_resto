import { startTransition, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client.js'
import { useAuth } from '../auth/useAuth.js'
import Compass from '../components/Compass.jsx'
import DishArt from '../components/DishArt.jsx'
import { MapPinIcon } from '../components/Icons.jsx'
import { useGeolocation } from '../hooks/useGeolocation.js'
import { openText } from '../utils/hours.js'
import { remember } from '../utils/known.js'
import { distance, number } from '../utils/resto.js'
import { wayTo } from '../utils/way.js'

// Les plats autour de la boussole, dans le sens des aiguilles : [recherche, dessin, nom, « voir les … restos »]
const DISHES = [
  ['pizza', 'pizza', 'Pizza', 'de pizzas'],
  ['ramen', 'noodles', 'Ramen', 'de ramen'],
  ['burger', 'burger', 'Burger', 'de burgers'],
  ['couscous', 'tajine', 'Couscous', 'de couscous'],
  ['sushi', 'sushi', 'Sushi', 'de sushis'],
  ['kebab', 'wrap', 'Kebab', 'de kebabs'],
  ['curry', 'curry', 'Curry', 'de curry'],
  ['brunch', 'cake', 'Brunch', 'pour bruncher'],
]
const STEP = 360 / DISHES.length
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
function useDish(query, coords) {
  const [found, setFound] = useState({})
  const place = coords ? `${coords.lat},${coords.lng}` : ''
  const key = `${query} ${place}`
  const has = Boolean(found[key])
  useEffect(() => {
    if (has) return undefined
    let cancelled = false
    const ask = (params) => api.get('/restos', { params: { q: query, limit: 12, sort: 'for_you', ...(coords && { lat: coords.lat, lng: coords.lng, sort: 'distance' }), ...params } }).then((res) => res.data)
    Promise.all([ask({ open: 'now' }), ask({})])
      .then(([open, all]) => {
        if (cancelled) return
        const now = byName(open.items)
        const items = (now.length >= SHOWN ? now : byName([...now, ...all.items])).slice(0, SHOWN)
        remember(items)
        setFound((f) => ({ ...f, [key]: { items, total: all.total, open: open.total } }))
      })
      .catch(() => !cancelled && setFound((f) => ({ ...f, [key]: { items: [], failed: true } })))
    return () => {
      cancelled = true
    }
  }, [key, has, query, coords])
  return found[key]
}

// La page des visiteurs : on choisit un plat, la boussole tourne vers lui, et de vrais restos s'affichent
export default function Landing() {
  const { continueAsGuest } = useAuth()
  const geo = useGeolocation()
  const coords = geo.status === 'granted' ? geo.coords : null
  const [chosen, setChosen] = useState(0)
  // l'aiguille arrive en tournant, puis prend toujours le chemin le plus court
  const [angle, setAngle] = useState(-300)
  const turned = useRef(-300)
  useEffect(() => {
    const target = chosen * STEP
    const first = turned.current === -300
    const delta = first ? target - turned.current : ((((target - turned.current) % 360) + 540) % 360) - 180
    turned.current += delta
    setAngle(turned.current)
  }, [chosen])

  const [query, , name, phrase] = DISHES[chosen]
  const dish = useDish(query, coords)
  // la recherche s'ouvre et le mode invité s'active dans le même affichage
  const asGuest = () => startTransition(continueAsGuest)

  return (
    <div className="landing">
      <section className="hero">
        <div className="hero__say">
          <h1>Tu as envie de quoi ?</h1>
          <p>Choisis un plat, la boussole fait le reste.</p>
        </div>

        <div className="orbit" role="group" aria-label="Choisis un plat">
          <Compass className="orbit__compass" bearing={angle} />
          {DISHES.map(([key, kind, label], i) => (
            <button key={key} type="button" className="orbit__dish" aria-pressed={i === chosen} onClick={() => setChosen(i)} style={{ '--at': `${i * STEP}deg` }}>
              <span><DishArt kind={kind} /></span>
              {label}
            </button>
          ))}
        </div>

        <div className="hero__find">
          <div className="hero__line">
            <p role="status">{!dish ? `${name} : on cherche…` : dish.failed ? 'Les restos n’ont pas pu charger.' : dish.open > 0 ? `${name} : ${number(dish.open)} ${dish.open > 1 ? 'restos ouverts' : 'resto ouvert'} en ce moment` : `${name} : tout est fermé à cette heure, garde ces adresses`}</p>
            {!coords && ['idle', 'asking'].includes(geo.status) && (
              <button type="button" onClick={geo.request} disabled={geo.status === 'asking'}><MapPinIcon /> {geo.status === 'asking' ? 'Localisation…' : 'Près de moi'}</button>
            )}
          </div>
          <ul className="hero__list" aria-busy={!dish}>
            {(dish?.items || Array.from({ length: SHOWN }, () => null)).map((r, i) => (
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
          <div className="hero__cta">
            <Link to={`/recherche?q=${query}`} className="btn hero__go" onClick={asGuest}>{dish?.total ? `Voir les ${number(dish.total)} restos ${phrase}` : 'Voir la carte'}</Link>
            <Link to="/inscription" className="btn hero__join">Créer mon compte</Link>
          </div>
        </div>
      </section>

      <section className="menu" aria-labelledby="menu">
        <h2 id="menu">Au menu</h2>
        <dl>
          {MENU.map(([title, text, when]) => (
            <div key={title}>
              <dt><span>{title}</span><i aria-hidden="true" /><small>{when}</small></dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
        <p className="menu__foot">Chaque resto est halal ou propose une option végé. Quand l’info n’est pas confirmée, on te le dit sur sa fiche.</p>
      </section>

      <section className="owner" aria-labelledby="owner">
        <h2 id="owner">Tu tiens un resto ?</h2>
        <p>Rattache ta fiche, annonce tes nouveaux plats, réponds aux avis et vois combien de personnes viennent te trouver.</p>
        <Link to="/inscription" state={{ role: 'restaurateur' }} className="btn btn--secondary">Inscrire mon resto</Link>
      </section>
    </div>
  )
}
