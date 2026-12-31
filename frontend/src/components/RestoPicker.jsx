import { useEffect, useId, useState } from 'react'
import api from '../api/client.js'

// Cherche un resto par son nom et rend celui qu'on touche
export default function RestoPicker({ label, onPick, exclude = [] }) {
  const id = useId()
  const [q, setQ] = useState('')
  const [results, setResults] = useState(null)

  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) return setResults(null)
    let cancelled = false
    const timer = setTimeout(() => {
      api
        .get('/restos', { params: { q: term, sort: 'for_you', limit: 6 } })
        .then((res) => !cancelled && setResults(res.data.items))
        .catch(() => !cancelled && setResults([]))
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [q])

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom du resto, ville…" autoComplete="off" />
      {results && (
        <ul className="mine picks">
          {results.length === 0 && <li>Aucun resto trouvé.</li>}
          {results.map((r) => (
            <li key={r._id}>
              <div>
                <b>{r.name}</b>
                <small>{[r.location?.street, r.location?.city].filter(Boolean).join(', ')}</small>
              </div>
              <button
                type="button"
                className="pill"
                disabled={exclude.includes(r._id)}
                onClick={() => {
                  setQ('')
                  onPick({ _id: r._id, name: r.name, city: r.location?.city, thumb: r.photos?.[0]?.thumb })
                }}
              >
                {exclude.includes(r._id) ? 'Déjà choisi' : 'Choisir'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
