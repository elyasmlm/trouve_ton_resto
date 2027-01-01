import { Link } from 'react-router-dom'
import { onlyGuessed } from '../utils/resto.js'

// Fiche issue de données ouvertes, pas encore vérifiée : on le dit clairement, surtout pour le régime
export default function SourceNote({ resto }) {
  if (!resto.source?.name || resto.verified) return null
  const osm = resto.source.name === 'osm'
  const guess = onlyGuessed(resto)
  const known = resto.halal_certificate ? 'Halal' : resto.vegan && !resto.vegan_likely ? 'Option végé' : 'Option pescétarienne'
  return (
    <p className="notice source-note">
      {guess
        ? resto.vegan
          ? <>Option végé <b>probable</b> : presque tous les restos de ce type en proposent une, mais celui-ci ne l’a pas confirmé. Source :{' '}</>
          : <>Option pescétarienne <b>probable</b> : ce resto sert du poisson ou des sushis, mais il ne l’a pas confirmé. Source :{' '}</>
        : <>{known} <b>à confirmer</b> : cette info vient de{' '}</>}
      {osm ? (
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© les contributeurs d’OpenStreetMap</a>
      ) : (
        <a href="https://overturemaps.org/" target="_blank" rel="noopener noreferrer">Overture Maps</a>
      )}
      {guess ? '. ' : ', pas du resto. '}Demande sur place, et <Link to={`/restos/${resto._id}/corriger`}>corrige-la</Link> si besoin.
    </p>
  )
}
