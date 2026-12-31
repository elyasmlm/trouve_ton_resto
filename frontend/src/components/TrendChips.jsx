import { TrendIcon } from './Icons.jsx'

const Rising = () => <TrendIcon className="pill__up" role="img" aria-hidden={undefined} aria-label="en hausse" />

// Tendances cliquables : restos en vogue, cuisines puis mots-clés. Cliquer sur le filtre actif le retire.
export default function TrendChips({ trends, tag, cuisine, trending, setFilter }) {
  const hot = trending || trends.restos?.length >= 3
  if (!hot && !trends.tags.length && !trends.cuisines.length) return null
  return (
    <ul className="trends__list">
      {hot && (
        <li>
          <button type="button" className="pill" aria-pressed={Boolean(trending)} onClick={() => setFilter('trending', trending ? null : '1')}>
            <TrendIcon /> Ça cartonne
          </button>
        </li>
      )}
      {trends.cuisines.map((c) => (
        <li key={c._id}>
          <button type="button" className="pill" aria-pressed={cuisine === c.name} onClick={() => setFilter('cuisine', cuisine === c.name ? null : c.name)}>
            {c.name} {c.rising && <Rising />}
          </button>
        </li>
      ))}
      {trends.tags.map((t) => (
        <li key={t.tag}>
          <button type="button" className="pill pill--tag" aria-pressed={tag === t.tag} onClick={() => setFilter('tag', tag === t.tag ? null : t.tag)}>
            #{t.tag} {t.rising && <Rising />}
          </button>
        </li>
      ))}
    </ul>
  )
}
