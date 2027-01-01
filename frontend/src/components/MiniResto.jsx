import { Link } from 'react-router-dom'
import { dishOf } from '../utils/dish.js'
import DishArt from './DishArt.jsx'
import Picture from './Picture.jsx'

// Un resto en petit, comme une affiche : photo, nom, ville
export default function MiniResto({ resto, children }) {
  if (!resto) return <span className="mini mini--gone">Resto retiré</span>
  return (
    <Link to={`/restos/${resto._id}`} className="mini">
      <span className="mini__img"><Picture src={resto.thumb} fallback={<DishArt kind={dishOf(resto)} />} /></span>
      <b>{resto.name}</b>
      <small>{resto.city}</small>
      {children}
    </Link>
  )
}
