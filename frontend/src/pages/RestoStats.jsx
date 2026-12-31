import { Fragment, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import Advice from '../components/Advice.jsx'
import CriteriaBars from '../components/CriteriaBars.jsx'
import Loader from '../components/Loader.jsx'
import { fmt } from '../utils/resto.js'

const shortDay = new Intl.DateTimeFormat('fr', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const shortMonth = new Intl.DateTimeFormat('fr', { month: 'short', year: '2-digit', timeZone: 'UTC' })
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`

function Tile({ value, label }) {
  return (
    <div className="stat">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  )
}

// Histogramme d'une seule série : la valeur de la colonne survolée (ou au clavier) s'affiche au-dessus, et le tableau donne tout
function Columns({ title, rows, columns }) {
  const [active, setActive] = useState(null)
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <section className="chart">
      <h2>{title}</h2>
      <p className="columns__read" aria-live="polite">
        {active ? active.text : `Maximum : ${Math.max(0, ...rows.map((r) => r.value))}`}
      </p>
      <div className="columns" onMouseLeave={() => setActive(null)}>
        {rows.map((r) => (
          <span key={r.key} tabIndex={0} aria-label={r.text} onMouseEnter={() => setActive(r)} onFocus={() => setActive(r)}>
            <i style={{ height: `${(r.value / max) * 100}%` }} />
          </span>
        ))}
      </div>
      <div className="columns__axis" aria-hidden="true">
        <span>{rows[0].label}</span>
        <span>{rows.at(-1).label}</span>
      </div>
      <details>
        <summary>Voir le tableau</summary>
        <table>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td>{r.label}</td>
                {r.cells.map((cell, i) => (
                  <td key={columns[i + 1]}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  )
}

export default function RestoStats() {
  const { id } = useParams()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .get(`/restos/${id}/stats`)
      .then((res) => setData(res.data))
      .catch((err) => setError(errorMessage(err)))
  }, [id])

  if (!data) return error ? <p className="alert wrap">{error}</p> : <Loader />

  const { rating, months, replies, lists, peers, days } = data.stats
  const sum = (key) => days.reduce((total, d) => total + d[key], 0)
  const most = Math.max(1, ...rating.distribution.map((d) => d.count))

  return (
    <section className="wrap fade-in" style={{ maxWidth: 720 }}>
      <div className="feed-head">
        <span className="eyebrow">Statistiques et conseils</span>
        <h1>{data.resto.name}</h1>
      </div>

      <Advice items={data.advice} />

      <h2>Ta fiche, sur 30 jours</h2>
      <div className="stats stats--wrap">
        <Tile value={sum('views')} label="Visites" />
        <Tile value={sum('directions')} label="Itinéraires" />
        <Tile value={sum('phone')} label="Appels" />
        <Tile value={sum('website')} label="Vers ton site" />
      </div>
      <Columns
        title="Visites par jour"
        columns={['Jour', 'Visites', 'Itinéraires', 'Appels', 'Site']}
        rows={days.map((d) => {
          const label = shortDay.format(new Date(d.day))
          return { key: d.day, label, value: d.views, text: `${label} : ${plural(d.views, 'visite')}`, cells: [d.views, d.directions, d.phone, d.website] }
        })}
      />

      <h2>Tes avis</h2>
      <div className="stats stats--wrap">
        <Tile value={rating.average == null ? '—' : fmt(rating.average)} label="Note moyenne" />
        <Tile value={rating.total} label="Avis" />
        <Tile value={replies.rate == null ? '—' : `${replies.rate} %`} label="Avec réponse" />
        <Tile value={replies.unanswered} label="Sans réponse" />
      </div>
      {replies.unanswered > 0 && (
        <p>
          <Link to={`/restos/${id}?onglet=avis`}>Répondre aux avis</Link>
        </p>
      )}
      <p className="detail__muted">
        {peers
          ? `Moyenne des ${peers.restos} restos notés de la même cuisine dans ta ville : ${fmt(peers.average)} sur 5.`
          : 'La comparaison avec les restos de ta cuisine dans ta ville apparaîtra quand au moins 5 auront des avis.'}
      </p>

      <section className="chart">
        <h2>Répartition des notes</h2>
        <div className="rows">
          {rating.distribution.map((d) => (
            <Fragment key={d.stars}>
              <span>{d.stars} ★</span>
              <span>
                <i style={{ width: `${(d.count / most) * 100}%` }} />
              </span>
              <b>{d.count}</b>
            </Fragment>
          ))}
        </div>
      </section>

      {Object.keys(rating.criteria || {}).length > 0 && (
        <section className="chart">
          <h2>Notes par critère</h2>
          <CriteriaBars criteria={rating.criteria} />
        </section>
      )}

      <Columns
        title="Avis par mois"
        columns={['Mois', 'Avis', 'Note']}
        rows={months.map((m) => {
          const label = shortMonth.format(new Date(`${m.month}-01`))
          const note = m.average == null ? '—' : fmt(m.average)
          return { key: m.month, label, value: m.count, text: `${label} : ${m.count} avis${m.count ? `, note ${note}` : ''}`, cells: [m.count, note] }
        })}
      />

      <h2>Dans les listes</h2>
      <div className="stats stats--wrap">
        <Tile value={lists.wishlist} label="Ont envie de venir" />
        <Tile value={lists.eaten} label="Disent être venus" />
        <Tile value={lists.custom} label="Dans une liste perso" />
      </div>

      <Link to="/mes-restos" className="btn btn--secondary">
        Retour à mes restaurants
      </Link>
    </section>
  )
}
