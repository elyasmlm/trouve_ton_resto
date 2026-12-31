import { CRITERIA } from '../utils/criteria.js'
import { fmt } from '../utils/resto.js'

// Moyennes par critère : { food: { average, count }, ... }. Rien à montrer tant que personne n'a détaillé sa note.
export default function CriteriaBars({ criteria }) {
  const rows = CRITERIA.filter(([key]) => criteria?.[key]?.count)
  if (!rows.length) return null
  return (
    <dl className="criteria">
      {rows.map(([key, label]) => (
        <div key={key}>
          <dt>{label}</dt>
          <dd>
            <span className="criteria__bar" aria-hidden="true">
              <i style={{ width: `${(criteria[key].average / 5) * 100}%` }} />
            </span>
            <b>{fmt(criteria[key].average)}</b>
            <small>({criteria[key].count})</small>
          </dd>
        </div>
      ))}
    </dl>
  )
}
