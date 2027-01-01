import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { CircleMarker, MapContainer, Marker, TileLayer, ZoomControl, useMap, useMapEvents } from 'react-leaflet'
import api from '../api/client.js'
import { useAuth } from '../auth/useAuth.js'
import { useLists } from '../lists/useLists.js'
import { apiParams } from '../utils/searchParams.js'
import { useActive } from '../screens/ScreenContext.js'
import { remember } from '../utils/known.js'
import { distance, fmt, mapsUrl } from '../utils/resto.js'
import { track } from '../utils/track.js'
import { ListPlusIcon, MapIcon } from './Icons.jsx'
import SearchHints from './SearchHints.jsx'

// Fond de carte OpenStreetMap (usage modéré). Pour un fort trafic, mettre son propre fournisseur dans VITE_TILE_URL.
const TILE_URL = import.meta.env.VITE_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const FRANCE = [46.6, 2.4]

// cadrage de départ : l'outre-mer ne doit pas faire dézoomer sur le monde entier
const inFrance = ([lat, lng]) => lat > 41 && lat < 52 && lng > -6 && lng < 11
// Cadre qui contient l'essentiel des points : quelques restos éloignés ne doivent pas faire dézoomer sur tout le pays
const middle = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  const cut = Math.floor(sorted.length * 0.05)
  return [sorted[cut], sorted[sorted.length - 1 - cut]]
}
const frame = (points) => {
  const [[south, north], [west, east]] = [middle(points.map((p) => p[0])), middle(points.map((p) => p[1]))]
  return [[south, west], [north, east]]
}

const pin = (cls) => L.divIcon({ className: 'pin-wrap', html: `<span class="pin ${cls}"></span>`, iconSize: [30, 36], iconAnchor: [15, 34] })
const ICONS = { normal: pin(''), selected: pin('pin--on') }

const clusterIcon = (count) => {
  const size = count < 10 ? 34 : count < 100 ? 42 : count < 1000 ? 50 : 58
  return L.divIcon({ className: 'cluster-wrap', html: `<span class="cluster">${count < 1000 ? count : `${Math.round(count / 100) / 10} k`.replace('.', ',')}</span>`, iconSize: [size, size] })
}

function Clusters({ clusters }) {
  const map = useMap()
  return clusters.map((c) => (
    <Marker
      key={`${c.lng},${c.lat},${c.count}`}
      position={[c.lat, c.lng]}
      icon={clusterIcon(c.count)}
      title={`${c.count} restos : zoomer`}
      keyboard
      eventHandlers={{ click: () => map.flyTo([c.lat, c.lng], Math.min(map.getZoom() + 2, 18), { duration: 0.4 }) }}
    />
  ))
}

// Recharge les restos de la zone visible quand la carte s'arrête de bouger (ou quand les filtres changent)
function Loader({ filters, coords, onData, onState }) {
  const map = useMap()
  const request = useRef(0)
  const first = useRef(true)
  const query = useRef(filters.q)

  const load = useCallback(() => {
    if (!map.getSize().x) return // carte cachée : rien à chercher
    const id = ++request.current
    // un autre texte peut viser une autre ville : la carte suit les nouveaux résultats
    if (query.current !== filters.q) first.current = Boolean(filters.q)
    query.current = filters.q
    const b = map.getBounds()
    const clamp = (n, max) => Math.max(-max, Math.min(max, n))
    // à la première ouverture sans position, on cherche partout pour cadrer les résultats
    const bbox = first.current && !coords ? {} : { bbox: [clamp(b.getWest(), 180), clamp(b.getSouth(), 85), clamp(b.getEast(), 180), clamp(b.getNorth(), 85)].map((n) => n.toFixed(5)).join(',') }
    onState('loading')
    api
      .get('/restos', { params: { ...apiParams(filters, coords), ...bbox, view: 'map', zoom: map.getZoom() } })
      .then(({ data }) => {
        if (id !== request.current) return
        remember(data.items)
        onData(data)
        onState('ok')
        // première ouverture sans position : on cadre les résultats
        if (first.current && !coords && data.total) {
          const pts = [...data.items.filter((r) => r.geo).map((r) => [r.geo.coordinates[1], r.geo.coordinates[0]]), ...(data.clusters || []).map((c) => [c.lat, c.lng])].filter(inFrance)
          if (pts.length) map.fitBounds(frame(pts), { padding: [40, 40], maxZoom: 14 })
        }
        first.current = false
      })
      .catch(() => id === request.current && onState('error'))
  }, [map, filters, coords, onData, onState])

  useEffect(() => {
    const t = setTimeout(load, 250)
    return () => clearTimeout(t)
  }, [load])

  useMapEvents({ moveend: () => !first.current && load() })
  return null
}

// La carte était cachée pendant que l'écran tournait ou changeait de taille : on la recale, sans la déplacer
function Refit() {
  const map = useMap()
  const active = useActive()
  useEffect(() => {
    if (active) map.invalidateSize({ pan: false })
  }, [active, map])
  return null
}

function Deselect({ onClear }) {
  useMapEvents({ click: onClear })
  return null
}

function Recenter({ coords }) {
  const map = useMap()
  const done = useRef(false)
  useEffect(() => {
    if (coords && !done.current) {
      done.current = true
      map.setView([coords.lat, coords.lng], Math.max(map.getZoom(), 13))
    }
  }, [coords, map])
  return null
}

function Preview({ resto: r, cuisineNames, onClose }) {
  const { user } = useAuth()
  const { isSaved, openSheet } = useLists()
  const location = useLocation()
  const cuisines = (r.cuisines || []).map((id) => cuisineNames[id]).filter(Boolean)
  const dist = distance(r.distance)
  const traits = [r.halal_certificate && 'Halal', r.vegan && 'Végé', r.verified && 'Vérifié', r.is_open === true && 'Ouvert', r.is_open === false && 'Fermé'].filter(Boolean)
  return (
    <aside className="mapcard" aria-label={`Aperçu : ${r.name}`}>
      <button type="button" className="mapcard__close" onClick={onClose} aria-label="Fermer l’aperçu">
        ✕
      </button>
      <h3>
        <Link to={`/restos/${r._id}`} className="resto__link">{r.name}</Link>
      </h3>
      <p className="mapcard__meta">
        {[cuisines.join(', '), r.price_range, r.rating_avg != null && `★ ${fmt(r.rating_avg)}`, dist].filter(Boolean).join(' · ')}
      </p>
      <p className="mapcard__meta">{[r.location?.street, [r.location?.zip, r.location?.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}</p>
      {traits.length > 0 && (
        <div className="traits">
          {traits.map((t) => (
            <span className="trait" key={t}>
              {t}
            </span>
          ))}
        </div>
      )}
      <div className="actions">
        <a href={mapsUrl(r)} onClick={track(r._id, 'directions')} target="_blank" rel="noopener noreferrer">
          <MapIcon /> Itinéraire
        </a>
        {user ? (
          <button type="button" onClick={() => openSheet(r)}>
            <ListPlusIcon /> {isSaved(r._id) ? 'Dans mes listes' : 'Garder'}
          </button>
        ) : (
          <Link to="/connexion" state={{ from: location.pathname + location.search, notice: 'Connecte-toi pour utiliser tes listes.' }}>
            <ListPlusIcon /> Garder
          </Link>
        )}
      </div>
    </aside>
  )
}

export default function SearchMap({ filters, coords, cuisineNames, onStatus, onLocate }) {
  const [data, setData] = useState({ items: [], total: 0 })
  const [state, setState] = useState('loading')
  const [selected, setSelected] = useState(null)
  const onData = useCallback((d) => setData(d), [])
  const onState = useCallback((s) => setState(s), [])
  const points = useMemo(() => data.items.filter((r) => r.geo?.coordinates), [data])
  const current = points.find((r) => r._id === selected)

  const status =
    state === 'error'
        ? 'La carte n’a pas pu charger les restos.'
        : state === 'loading'
          ? 'Chargement…'
          : !data.clusters && data.total > data.items.length
            ? `${data.items.length} restos affichés sur ${data.total} : zoome pour tout voir.`
            : `${data.total} resto${data.total > 1 ? 's' : ''} dans cette zone`

  useEffect(() => onStatus?.(status), [status, onStatus])

  return (
    <div className="searchmap">
      <SearchHints meta={data} hasPosition={!!coords} onLocate={onLocate} />
      <MapContainer center={coords ? [coords.lat, coords.lng] : FRANCE} zoom={coords ? 13 : 6} minZoom={4} scrollWheelZoom zoomControl={false} className="searchmap__map" attributionControl>
        <ZoomControl position="bottomright" />
        <Refit />
        <Deselect onClear={() => setSelected(null)} />
        <TileLayer url={TILE_URL} maxZoom={19} attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">les contributeurs d’OpenStreetMap</a>' />
        <Loader filters={filters} coords={coords} onData={onData} onState={onState} />
        <Recenter coords={coords} />
        {coords && <CircleMarker center={[coords.lat, coords.lng]} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#2b6cb0', fillOpacity: 1 }} interactive={false} />}
        <Clusters clusters={data.clusters || []} />
        {points.map((r) => (
          <Marker
            key={r._id}
            position={[r.geo.coordinates[1], r.geo.coordinates[0]]}
            icon={r._id === selected ? ICONS.selected : ICONS.normal}
            title={r.name}
            keyboard
            eventHandlers={{ click: () => setSelected(r._id) }}
          />
        ))}
      </MapContainer>
      {current && <Preview resto={current} cuisineNames={cuisineNames} onClose={() => setSelected(null)} />}
    </div>
  )
}