import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import api from '../api/client.js'
import FilterPanel from '../components/FilterPanel.jsx'
import { LocateIcon, SlidersIcon } from '../components/Icons.jsx'
import SearchBar from '../components/SearchBar.jsx'
import SearchList from '../components/SearchList.jsx'
import Sheet from '../components/Sheet.jsx'
import SnapSheet from '../components/SnapSheet.jsx'
import { useDragScroll } from '../hooks/useDragScroll.js'
import { GEO_TEXT, useGeolocation } from '../hooks/useGeolocation.js'
import { useMediaQuery } from '../hooks/useMediaQuery.js'
import { useSearchResults } from '../hooks/useSearchResults.js'
import { useRootClass, useScreen } from '../screens/ScreenContext.js'
import { activeCount, EMPTY_FILTERS, MEALS, PRICES, readFilters, writeFilters } from '../utils/searchParams.js'
import { number } from '../utils/resto.js'

const SearchMap = lazy(() => import('../components/SearchMap.jsx'))
const without = (arr, v) => arr.filter((x) => x !== v)
const uniq = (arr) => [...new Set(arr)]

const LOW_PX = 88 // feuille repliée : juste la recherche
const barHeight = () => document.querySelector('.tabbar')?.offsetHeight || 0

function Chip({ on, onClick, children, removable }) {
  return (
    <button type="button" className="chip-btn" aria-pressed={on} onClick={onClick}>
      {children}
      {removable && <span aria-hidden="true"> ✕</span>}
    </button>
  )
}

// La carte en grand ; la recherche, les filtres et la liste dans une feuille (téléphone) ou une colonne (ordinateur)
export default function Search() {
  const [params, setParams] = useSearchParams()
  const filters = useMemo(() => readFilters(params), [params])
  const location = useLocation()
  const navigate = useNavigate()
  const geo = useGeolocation()
  const coords = geo.status === 'granted' ? geo.coords : null
  const phone = useMediaQuery('(max-width: 879px)')
  const { state, opened } = useScreen()
  const sheet = useRef(null)
  const chips = useDragScroll()
  const recenter = useRef(null)
  const locate = useRef(null)
  const [panel, setPanel] = useState(false)
  const [cuisineNames, setCuisineNames] = useState({})
  const [trends, setTrends] = useState({ tags: [], cuisines: [] })
  const [zone, setZone] = useState(undefined)
  const [everywhere, setEverywhere] = useState(0)
  const results = useSearchResults(filters, coords, zone)

  useRootClass('search-mode') // la page occupe tout l'écran : pas de barre du haut sur téléphone, pas de pied de page

  useEffect(() => {
    Promise.all([api.get('/cuisines'), api.get('/trends')])
      .then(([c, t]) => {
        setCuisineNames(Object.fromEntries(c.data.items.map((x) => [x._id, x.cuisine_name])))
        setTrends(t.data)
      })
      .catch(() => {})
  }, [])

  // une recherche sur laquelle on s'arrête compte pour les tendances, et pour le fil des membres (jamais la phrase tapée)
  const wanted = JSON.stringify({ q: filters.q, cuisines: filters.cuisines, tags: filters.tags })
  useEffect(() => {
    const body = JSON.parse(wanted)
    if (!body.q && !body.cuisines.length && !body.tags.length) return undefined
    const t = setTimeout(() => api.post('/feed/search', body).catch(() => {}), 4000)
    return () => clearTimeout(t)
  }, [wanted])

  const set = useCallback((patch) => setParams(writeFilters({ ...readFilters(params), ...patch }), { replace: true }), [params, setParams])
  const reset = () => setParams(writeFilters({ ...EMPTY_FILTERS, q: filters.q, sort: filters.sort }), { replace: true })
  const clearAll = useCallback(() => setParams(new URLSearchParams(), { replace: true }), [setParams])
  const toggle = (key, v) => set({ [key]: filters[key].includes(v) ? without(filters[key], v) : [...filters[key], v] })
  const count = activeCount(filters)
  const cuisineList = useMemo(() => Object.values(cuisineNames).sort((a, b) => a.localeCompare(b, 'fr')), [cuisineNames])
  const quickCuisines = uniq([...filters.cuisines, ...trends.cuisines.map((c) => c.name).slice(0, 6)])
  const tagList = uniq(trends.tags.map((t) => t.tag))
  const cheap = filters.price.join() === '1'

  // ---- feuille du téléphone ----
  const focus = Boolean(location.state?.focus)
  const [at, setAt] = useState(focus ? 'full' : 'half')
  useLayoutEffect(() => {
    if (focus) setAt('full')
  }, [focus, location.key])
  const behind = state === 'behind' // une fiche est ouverte : la feuille lui laisse la place, puis revient
  const snaps = useCallback((h) => ({ full: 44, half: Math.round(h * 0.52), low: h - barHeight() - LOW_PX, ...(behind && { gone: h + 40 }) }), [behind])
  const onMove = useCallback((top) => {
    if (!locate.current) return
    locate.current.style.translate = `0 ${top - 60}px`
    locate.current.style.opacity = top < 200 ? 0 : 1
  }, [])
  const covered = useCallback(() => (phone ? window.innerHeight * 0.48 : 0), [phone])

  const onLocate = () => {
    if (coords) recenter.current?.()
    else geo.request()
  }

  const header = (
    <div className="sp__head">
      <SearchBar
        value={filters.q}
        autoFocus={focus}
        onCommit={(q) => set({ q })}
        onPickCuisine={(c) => set({ q: '', cuisines: uniq([...filters.cuisines, c]) })}
        onPickTag={(t) => set({ q: '', tags: uniq([...filters.tags, t]) })}
        onPickResto={(r) => navigate(`/restos/${r._id}`)}
      />
      <div className="sp__chips" ref={chips} role="group" aria-label="Filtres">
        <button type="button" className="chip-btn chip-btn--icon" onClick={() => setPanel(true)} aria-label={count ? `Filtres et tri, ${count} actif${count > 1 ? 's' : ''}` : 'Filtres et tri'}>
          <SlidersIcon />{count > 0 && <b>{count}</b>}
        </button>
        <Chip on={filters.open} onClick={() => set({ open: !filters.open })}>Ouvert maintenant</Chip>
        <Chip on={filters.halal} onClick={() => set({ halal: !filters.halal })}>Halal</Chip>
        <Chip on={filters.vegan} onClick={() => set({ vegan: !filters.vegan })}>Option végé</Chip>
        <Chip on={cheap} onClick={() => set({ price: cheap ? [] : ['1'] })}>Petit prix</Chip>
        {filters.verified && <Chip on removable onClick={() => set({ verified: false })}>Vérifiés</Chip>}
        {!cheap && filters.price.map((p) => (
          <Chip key={`p${p}`} on removable onClick={() => set({ price: without(filters.price, p) })}>{PRICES.find(([v]) => v === p)?.[1] || p}</Chip>
        ))}
        {filters.meals.map((m) => (
          <Chip key={`m${m}`} on removable onClick={() => set({ meals: without(filters.meals, m) })}>{MEALS.find(([v]) => v === m)?.[1] || m}</Chip>
        ))}
        {filters.minRating > 0 && <Chip on removable onClick={() => set({ minRating: 0 })}>★ {filters.minRating}+</Chip>}
        {filters.radius && <Chip on removable onClick={() => set({ radius: null })}>{filters.radius} km</Chip>}
        {filters.tags.map((t) => <Chip key={`t${t}`} on removable onClick={() => toggle('tags', t)}>#{t}</Chip>)}
        {quickCuisines.map((c) => <Chip key={`c${c}`} on={filters.cuisines.includes(c)} onClick={() => toggle('cuisines', c)}>{c}</Chip>)}
      </div>
    </div>
  )
  const list = (
    <div className="sp__list">
      {GEO_TEXT[geo.status] && geo.status !== 'asking' && <p className="notice notice--soft">{GEO_TEXT[geo.status]}</p>}
      <SearchList results={results} cuisineNames={cuisineNames} filtered={count > 0 || !!filters.q} zoned={Boolean(zone)} hasPosition={Boolean(coords)} onClear={clearAll} onEverywhere={() => setEverywhere((n) => n + 1)} onLocate={geo.request} />
    </div>
  )

  return (
    <div className="sp">
      <h1 className="sr-only">Carte et recherche de restos</h1>
      {!phone && <div className="sp__side">{header}{list}</div>}
      <div className="sp__map">
        <Suspense fallback={null}>
          <SearchMap filters={filters} coords={coords} cuisineNames={cuisineNames} selected={behind ? opened : null} everywhere={everywhere} covered={covered} onZone={setZone} recenter={recenter} zoomButtons={!phone} />
        </Suspense>
        <button type="button" ref={locate} className="sp__locate" onClick={onLocate} aria-label={coords ? 'Revenir à ma position' : 'Me localiser'}>
          <LocateIcon />
        </button>
        {phone && (
          <SnapSheet snaps={snaps} at={behind ? 'gone' : at} onSnap={setAt} onMove={onMove} bottom={barHeight} className="snap--list" label="Recherche et liste" header={header}>
            {list}
          </SnapSheet>
        )}
      </div>

      {panel && (
        <Sheet ref={sheet} title="Filtres et tri" onClose={() => setPanel(false)}>
          <FilterPanel filters={filters} set={set} cuisines={cuisineList} tags={tagList} hasPosition={!!coords} onLocate={geo.request} />
          <div className="mod__actions sp__done">
            <button type="button" className="btn btn--primary" onClick={() => sheet.current.close()}>
              {results.status === 'ok' ? `Voir ${number(results.total)} resto${results.total > 1 ? 's' : ''}` : 'Voir les restos'}
            </button>
            {count > 0 && (
              <button type="button" className="btn btn--link" onClick={reset}>
                Réinitialiser
              </button>
            )}
          </div>
        </Sheet>
      )}
    </div>
  )
}
