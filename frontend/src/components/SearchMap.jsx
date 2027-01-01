import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { MapContainer, Marker, TileLayer, ZoomControl, useMap, useMapEvents } from 'react-leaflet'
import api from '../api/client.js'
import { useScreen } from '../screens/ScreenContext.js'
import { dishOf } from '../utils/dish.js'
import { recall, remember } from '../utils/known.js'
import { apiParams } from '../utils/searchParams.js'
import { DishSymbols } from './DishArt.jsx'
import { number } from '../utils/resto.js'

// Fond de carte OpenStreetMap (usage modéré). Pour un fort trafic, mettre son propre fournisseur dans VITE_TILE_URL.
const TILE_URL = import.meta.env.VITE_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const FRANCE = [46.6, 2.4]
const CLOSE_ZOOM = 15 // à partir de là, les repères grandissent
const FOCUS = { duration: 0.5 }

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
const pointOf = (r) => (r?.geo?.coordinates ? [r.geo.coordinates[1], r.geo.coordinates[0]] : null)

const escape = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
// Un resto : sa photo ronde, ou son dessin. Grisé s'il est fermé.
function restoIcon(r, kind, selected) {
  const inside = r.thumb ? `<img src="${escape(r.thumb)}" alt="">` : `<svg aria-hidden="true"><use href="#dish-${kind}"/></svg>`
  return L.divIcon({ className: `mk ${selected ? 'is-selected' : ''} ${r.is_open === false ? 'is-closed' : ''}`, html: `<span class="mk__pic">${inside}</span><span class="mk__name">${escape(r.name)}</span>`, iconSize: [44, 44] })
}
const ME = L.divIcon({
  className: 'me',
  iconSize: [30, 30],
  html: '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22" fill="#5B4035" stroke="#FFFCF3" stroke-width="4"/><circle cx="24" cy="24" r="14" fill="#F4C94A"/><path d="M24 12l4 12-4 12-4-12z" fill="#432D25"/></svg>',
})
const clusterIcon = (count) => {
  const size = count < 10 ? 36 : count < 100 ? 42 : count < 1000 ? 50 : 58
  return L.divIcon({ className: 'cluster-wrap', html: `<span class="cluster">${count < 1000 ? count : `${Math.round(count / 100) / 10} k`.replace('.', ',')}</span>`, iconSize: [size, size] })
}

// Centre à donner à la carte pour qu'un point soit au milieu de sa partie visible, au-dessus de la feuille
function placed(map, { lat, lng }, covered) {
  const zoom = Math.max(map.getZoom(), CLOSE_ZOOM)
  return [map.unproject(map.project([lat, lng], zoom).add([0, covered / 2]), zoom), zoom]
}

function Clusters({ clusters }) {
  const map = useMap()
  return clusters.map((c) => (
    <Marker
      key={`${c.lng},${c.lat},${c.count}`}
      position={[c.lat, c.lng]}
      icon={clusterIcon(c.count)}
      title={`${number(c.count)} restos : zoomer`}
      keyboard
      eventHandlers={{ click: () => map.flyTo([c.lat, c.lng], Math.min(map.getZoom() + 2, 18), { duration: 0.4 }) }}
    />
  ))
}

// Recharge les restos de la zone visible quand la carte s'arrête de bouger, ou quand les filtres changent.
// `everywhere` change quand on demande à chercher partout ; `covered` : hauteur cachée par la feuille, pour bien cadrer.
function Zone({ filters, coords, everywhere, covered, onData, onZone }) {
  const map = useMap()
  const { state } = useScreen()
  const request = useRef(0)
  const wide = useRef(!coords) // chercher partout, puis cadrer les résultats
  const asked = useRef({ q: filters.q, everywhere })
  const loaded = useRef(null) // dernière zone demandée
  const front = useRef(true)
  front.current = state === 'front' || (state === 'behind' && !covered()) // ordinateur : la fiche est à côté, la carte vit toujours

  const load = useCallback(() => {
    if (!front.current || !map.getSize().x) return // carte cachée ou derrière une fiche : on garde ce qu'elle montre
    const id = ++request.current
    // un autre texte peut viser une autre ville : la carte suit les nouveaux résultats
    if (asked.current.q !== filters.q) wide.current = Boolean(filters.q)
    if (asked.current.everywhere !== everywhere) wide.current = true
    asked.current = { q: filters.q, everywhere }
    const b = map.getBounds()
    loaded.current = wide.current ? null : b
    const clamp = (n, max) => Math.max(-max, Math.min(max, n))
    const bbox = wide.current ? null : [clamp(b.getWest(), 180), clamp(b.getSouth(), 85), clamp(b.getEast(), 180), clamp(b.getNorth(), 85)].map((n) => n.toFixed(4)).join(',')
    // la liste ne montre que ce qui dépasse de la feuille ; la carte, elle, est prête tout autour
    const south = map.containerPointToLatLng([0, map.getSize().y - covered()]).lat
    onZone(bbox && [b.getWest(), south, b.getEast(), b.getNorth()].map((n, i) => clamp(n, i % 2 ? 85 : 180).toFixed(4)).join(','))
    api
      .get('/restos', { params: { ...apiParams(filters, coords), ...(bbox && { bbox }), view: 'map', zoom: map.getZoom() } })
      .then(({ data }) => {
        if (id !== request.current) return
        remember(data.items.filter((r) => !recall(r._id)))
        onData(data)
        if (wide.current && data.total) {
          const pts = [...data.items.map(pointOf).filter(Boolean), ...(data.clusters || []).map((c) => [c.lat, c.lng])].filter(inFrance)
          if (pts.length) map.fitBounds(frame(pts), { paddingTopLeft: [40, 60], paddingBottomRight: [40, covered() + 30], maxZoom: 15 })
        }
        wide.current = false
      })
      .catch(() => {}) // la liste, elle, dit ce qui ne va pas et propose de réessayer
  }, [map, filters, coords, everywhere, covered, onData, onZone])

  useEffect(() => {
    const t = setTimeout(load, 200)
    return () => clearTimeout(t)
  }, [load])

  useMapEvents({
    moveend: () => {
      if (wide.current) return
      // retour d'une fiche : la carte est revenue où elle était, rien à rechercher
      const b = map.getBounds()
      const was = loaded.current
      const near = was && Math.abs(b.getWest() - was.getWest()) + Math.abs(b.getNorth() - was.getNorth()) + Math.abs(b.getEast() - was.getEast()) < (b.getEast() - b.getWest()) * 0.01
      if (!near) load()
    },
  })
  return null
}

// La carte était cachée pendant que l'écran tournait ou changeait de taille : on la recale, sans la déplacer
function Refit() {
  const map = useMap()
  const shown = useScreen().state !== 'hidden'
  useEffect(() => {
    if (shown) map.invalidateSize({ pan: false })
  }, [shown, map])
  return null
}

// Pendant qu'une fiche est ouverte, son resto se place au-dessus de la feuille ; ensuite la carte revient exactement où elle était
function Focus({ target, covered }) {
  const map = useMap()
  const before = useRef(null)
  const point = pointOf(target)
  const [lat, lng] = point || []
  useEffect(() => {
    if (lat === undefined) {
      if (before.current) map.flyTo(...before.current, FOCUS)
      before.current = null
      return
    }
    if (!covered()) {
      if (!map.getBounds().pad(-0.1).contains([lat, lng])) map.panTo([lat, lng])
      return
    }
    before.current ||= [map.getCenter(), map.getZoom()]
    const zoom = Math.max(map.getZoom(), CLOSE_ZOOM)
    const shift = map.getSize().y / 2 - window.innerHeight * 0.22
    map.flyTo(map.unproject(map.project([lat, lng], zoom).add([0, shift]), zoom), zoom, FOCUS)
  }, [lat, lng, map, covered])
  return null
}

function Me({ coords, covered }) {
  const map = useMap()
  const at = useRef(null)
  useEffect(() => {
    if (coords && at.current !== coords) {
      // première position connue : on y va
      if (!at.current) map.setView(...placed(map, coords, covered()))
      at.current = coords
    }
  }, [coords, map, covered])
  return coords ? <Marker position={[coords.lat, coords.lng]} icon={ME} interactive={false} keyboard={false} /> : null
}

function Recenter({ to, coords, covered }) {
  const map = useMap()
  useEffect(() => {
    to.current = () => map.flyTo(...placed(map, coords, covered()), FOCUS)
  })
  return null
}

// De près, les repères grandissent ; leur nom ne s'affiche que s'il reste lisible
function CloseUp({ count }) {
  const map = useMap()
  useEffect(() => {
    const mark = () => {
      const [el, zoom] = [map.getContainer(), map.getZoom()]
      el.classList.toggle('is-close', zoom >= CLOSE_ZOOM)
      el.classList.toggle('is-named', zoom >= CLOSE_ZOOM + 2 || (zoom >= CLOSE_ZOOM && count <= 25))
    }
    mark()
    map.on('zoomend', mark)
    return () => map.off('zoomend', mark)
  }, [map, count])
  return null
}

/** `selected` : identifiant du resto dont la fiche est ouverte par-dessus. `recenter` : ref où l'on pose de quoi revenir à sa position. */
export default function SearchMap({ filters, coords, cuisineNames, selected, everywhere, covered, onZone, recenter, zoomButtons }) {
  const navigate = useNavigate()
  const [data, setData] = useState({ items: [] })
  const onData = useCallback((d) => setData(d), [])
  const target = selected ? data.items.find((r) => r._id === selected) || recall(selected) : null
  const points = useMemo(() => {
    const items = data.items.filter(pointOf)
    return target && pointOf(target) && !items.some((r) => r._id === target._id) ? [...items, target] : items
  }, [data, target])
  const kindOf = (r) => dishOf(r, (r.cuisines || []).map((c) => cuisineNames[c]).filter(Boolean))

  return (
    <div className="searchmap">
      <DishSymbols />
      <MapContainer center={coords ? [coords.lat, coords.lng] : FRANCE} zoom={coords ? CLOSE_ZOOM : 6} minZoom={4} scrollWheelZoom zoomControl={false} className="searchmap__map" attributionControl>
        {zoomButtons && <ZoomControl position="bottomright" />}
        <Refit />
        <CloseUp count={data.items.length + (data.clusters || []).length} />
        <TileLayer url={TILE_URL} maxZoom={19} attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">les contributeurs d’OpenStreetMap</a>' />
        <Zone filters={filters} coords={coords} everywhere={everywhere} covered={covered} onData={onData} onZone={onZone} />
        <Recenter to={recenter} coords={coords} covered={covered} />
        <Me coords={coords} covered={covered} />
        <Focus target={target} covered={covered} />
        <Clusters clusters={data.clusters || []} />
        {points.map((r) => (
          <Marker key={r._id} position={pointOf(r)} icon={restoIcon(r, kindOf(r), r._id === selected)} title={r.name} zIndexOffset={r._id === selected ? 1000 : 0} keyboard eventHandlers={{ click: () => navigate(`/restos/${r._id}`, { replace: Boolean(selected) }) }} />
        ))}
      </MapContainer>
    </div>
  )
}
