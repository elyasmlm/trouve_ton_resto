import { fmt } from '../utils/resto.js'

export default function Stars({ value }) {
  return (
    <span className="stars" style={{ '--pct': `${(value / 5) * 100}%` }} role="img" aria-label={`${fmt(value)} sur 5`}>
      ★★★★★
    </span>
  )
}
