import { Link } from 'react-router-dom'

// Fiche issue de données ouvertes, pas encore vérifiée : on le dit clairement, surtout pour le régime
export default function SourceNote({ resto }) {
  if (!resto.source?.name || resto.verified) return null
  const osm = resto.source.name === 'osm'
  return (
    <p className="notice source-note">
      {resto.halal_certificate ? 'Halal' : 'Option végé'} <b>à confirmer</b> : cette info vient de{' '}
      {osm ? (
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© les contributeurs d’OpenStreetMap</a>
      ) : (
        <a href="https://overturemaps.org/" target="_blank" rel="noopener noreferrer">Overture Maps</a>
      )}
      , pas du resto. Demande sur place, et <Link to={`/restos/${resto._id}/corriger`}>corrige-la</Link> si besoin.
    </p>
  )
}
