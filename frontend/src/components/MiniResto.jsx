import { Link } from 'react-router-dom'
import PlateArt from './PlateArt.jsx'

// Un resto en petit, comme une affiche : photo, nom, ville
export default function MiniResto({ resto, children }) {
  if (!resto) return <span className="mini mini--gone">Resto retiré</span>
  return (
    <Link to={`/restos/${resto._id}`} className="mini">
      <span className="mini__img">{resto.thumb ? <img src={resto.thumb} alt="" loading="lazy" /> : <PlateArt />}</span>
      <b>{resto.name}</b>
      <small>{resto.city}</small>
      {children}
    </Link>
  )
}
