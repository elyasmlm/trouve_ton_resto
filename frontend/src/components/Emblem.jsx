// L'illustration d'un badge (public/badges/<code>.svg). Non obtenu : grisé ; secret non découvert : le badge mystère.
export default function Emblem({ code, name, locked = false, size = 56 }) {
  const file = locked && code.startsWith('secret_') ? 'secret_hidden' : code
  return <img className={`emblem${locked ? ' emblem--locked' : ''}`} src={`${import.meta.env.BASE_URL}badges/${file}.svg`} width={size} height={size} alt={name} title={name} loading="lazy" />
}
