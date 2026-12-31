import Emblem from './Emblem.jsx'

// Les badges qu'une personne a choisi d'afficher à côté de son pseudo
export default function Showcase({ badges, size = 32 }) {
  if (!badges?.length) return null
  return (
    <span className="showcase">
      {badges.map((b) => (
        <Emblem key={b.code} code={b.code} tier={b.tier} name={b.name} size={size} />
      ))}
    </span>
  )
}
