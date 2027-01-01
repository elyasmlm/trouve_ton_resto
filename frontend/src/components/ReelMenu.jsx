import { Link } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'
import AdNote from './AdNote.jsx'
import { FlagIcon, NotForMeIcon, SlidersIcon } from './Icons.jsx'
import ReportButton from './ReportButton.jsx'
import Sheet from './Sheet.jsx'
import { DIETS } from '../utils/resto.js'

// « Plus » : ce qu'on fait rarement depuis le fil. Ce resto, puis le réglage du fil entier.
export default function ReelMenu({ resto: r, photo, f, onClose }) {
  const { user } = useAuth()
  const then = (action) => () => {
    onClose()
    action()
  }
  return (
    <Sheet title={r.name} onClose={onClose}>
      <ul className="menu-list">
        {user && !r.ad && <li><button type="button" onClick={then(() => f.hide(r))}><NotForMeIcon /><span>Pas pour moi</span></button></li>}
        <li><ReportButton resto={r} photo={photo?._id ? photo : undefined} className="menu-list__item"><FlagIcon /><span>Signaler</span></ReportButton></li>
      </ul>
      {r.ad && <AdNote resto={r} onHidden={(ad) => { onClose(); f.removeAd(ad) }} />}
      <h3>Régler mon fil</h3>
      <div className="chips-wrap" role="group" aria-label="Ne montrer que">
        {DIETS.map(([key, label]) => (
          <button key={key} type="button" className="chip-btn" aria-pressed={f.diet === key} onClick={then(() => f.setDiet(key))}>{label}</button>
        ))}
        <button type="button" className="chip-btn" aria-pressed={Boolean(f.trending)} onClick={then(() => f.setFilter('trending', f.trending ? null : '1'))}>Ça cartonne</button>
      </div>
      {user && <ul className="menu-list"><li><Link to="/compte/algorithme" className="menu-list__item" onClick={onClose}><SlidersIcon /><span>Mon algorithme</span></Link></li></ul>}
    </Sheet>
  )
}
