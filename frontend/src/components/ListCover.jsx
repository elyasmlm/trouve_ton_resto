import { BANNERS } from '../utils/style.js'

// Motif stable tiré du nom, quand la liste n'a ni couverture ni photo
const pick = (name) => BANNERS[[...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) % BANNERS.length][0]

// Couverture d'une liste : celle choisie, sinon un montage des photos de ses restos, sinon un motif
export default function ListCover({ list, className = '' }) {
  const thumbs = list.thumbs || []
  if (list.cover?.url) return <span className={`cover ${className}`}><img src={list.cover.url} alt="" loading="lazy" /></span>
  if (!list.cover && thumbs.length) return <span className={`cover ${className}`}>{thumbs.map((t) => <img key={t} src={t} alt="" loading="lazy" />)}</span>
  return <span className={`cover banner--${list.cover?.preset || pick(list.name)} ${className}`} />
}
