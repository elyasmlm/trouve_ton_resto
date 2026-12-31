import { Link } from 'react-router-dom'

export default function LegalLinks({ className }) {
  return (
    <nav className={className} aria-label="Informations légales">
      <Link to="/mentions-legales">Mentions légales</Link>
      <Link to="/confidentialite">Confidentialité</Link>
      <Link to="/conditions">Conditions d’utilisation</Link>
    </nav>
  )
}
