import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import CodeEntry from './CodeEntry.jsx'

const STATUS = { open: 'En attente de notre équipe', verifying: 'Code envoyé au restaurant', verified: 'Code validé, décision à venir', resolved: 'Terminé' }
const where = (r) => [r.location?.street, r.location?.city].filter(Boolean).join(', ')

// Les litiges d'usurpation où l'on est impliqué (comme signalant ou comme compte contesté)
export default function DisputesSection() {
  const [items, setItems] = useState(null)

  const load = useCallback(() => {
    api.get('/disputes/mine').then((res) => setItems(res.data.items)).catch(() => setItems([]))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  if (!items?.length) return null
  return (
    <section className="detail__sec" aria-labelledby="litiges">
      <h2 id="litiges">Contestations</h2>
      <ul className="mine">
        {items.map((d) => (
          <li key={d._id}>
            <div>
              <b>{d.resto.name}</b>
              <small>{where(d.resto)}</small>
              <small>{d.role === 'challenger' ? 'Tu as signalé une usurpation sur ce resto.' : 'Un autre restaurateur conteste ton rattachement à ce resto.'}</small>
            </div>
            <span className="tag">{STATUS[d.status]}</span>
            {d.status === 'verifying' && d.challenge && (
              <div className="mine__proof">
                <p>
                  Notre équipe a envoyé un code au contact du restaurant. Si c’est bien le tien, saisis-le ici : seul celui qui contrôle ce contact peut le connaître.
                </p>
                <CodeEntry
                  masked={d.challenge.masked}
                  attemptsLeft={d.challenge.attempts_left}
                  onSubmit={async (code) => {
                    try {
                      await api.post(`/disputes/${d._id}/verify`, { code })
                      load()
                    } catch (err) {
                      throw new Error(errorMessage(err))
                    }
                  }}
                />
              </div>
            )}
            {d.status === 'verified' && (
              <p className="mine__proof">{d.verified_role === d.role ? 'Tu as saisi le bon code.' : 'L’autre partie a saisi le bon code.'} Notre équipe va trancher.</p>
            )}
            {d.status === 'resolved' && d.note && <p className="mine__proof">Décision : {d.note}</p>}
            {d.status === 'resolved' && d.outcome === 'transfer' && d.role === 'challenger' && (
              <Link to={`/restos/${d.resto._id}/modifier`} className="btn btn--secondary btn--small">Modifier la fiche</Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
