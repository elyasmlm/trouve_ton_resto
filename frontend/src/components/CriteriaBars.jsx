import { CRITERIA } from '../utils/criteria.js'
import { fmt } from '../utils/resto.js'

const SHORT = { ingredients: 'Ingrédients', price: 'Qualité-prix' }

// `short` : noms courts, sans le nombre de votes.
// Moyennes par critère : { food: { average, count }, ... }. Rien à montrer tant que personne n'a détaillé sa note.
export default function CriteriaBars({ criteria, short = false }) {
  const rows = CRITERIA.filter(([key]) => criteria?.[key]?.count)
  if (!rows.length) return null
  return (
    <dl className={short ? 'criteria criteria--short' : 'criteria'}>
      {rows.map(([key, label]) => (
        <div key={key}>
          <dt>{(short && SHORT[key]) || label}</dt>
          <dd>
            <span className="criteria__bar" aria-hidden="true">
              <i style={{ width: `${(criteria[key].average / 5) * 100}%` }} />
            </span>
            <b>{fmt(criteria[key].average)}</b>
            {!short && <small>({criteria[key].count})</small>}
          </dd>
        </div>
      ))}
    </dl>
  )
}
