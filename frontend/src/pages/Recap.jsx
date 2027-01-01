import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import Loader from '../components/Loader.jsx'
import MiniResto from '../components/MiniResto.jsx'
import { memberPath } from '../utils/members.js'
import { fmt } from '../utils/resto.js'

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const Tile = ({ value, label }) => <div className="stat"><strong>{value}</strong><span>{label}</span></div>

function Details({ recap }) {
  const { months, best, often, cuisines, company, again } = recap.details
  const most = Math.max(1, ...months)
  return (
    <>
      <section className="chart">
        <h2>Mois par mois</h2>
        <div className="histo histo--year" role="img" aria-label={months.map((n, i) => `${MONTHS[i]} : ${n}`).join(', ')}>
          {months.map((n, i) => (
            <span key={MONTHS[i]} title={`${MONTHS[i]} : ${n}`}><b>{n || ''}</b><i style={{ height: `${(n / most) * 70}%` }} /><small>{MONTHS[i]}</small></span>
          ))}
        </div>
      </section>
      {best.length > 0 && <section className="detail__sec"><h2>Tes meilleurs restos</h2><div className="posters posters--5">{best.map((b) => <MiniResto key={b.resto._id} resto={b.resto}><small>★ {fmt(b.rating)}</small></MiniResto>)}</div></section>}
      {often.length > 0 && <section className="detail__sec"><h2>Tes habitudes</h2><div className="posters">{often.map((o) => <MiniResto key={o.resto._id} resto={o.resto}><small>{o.times} fois</small></MiniResto>)}</div></section>}
      {cuisines.length > 0 && <section className="detail__sec"><h2>Tes cuisines</h2><div className="traits">{cuisines.map((c) => <span className="trait" key={c.name}>{c.name} ({c.count})</span>)}</div></section>}
      {company.length > 0 && <section className="detail__sec"><h2>À table avec</h2><div className="traits">{company.map((c) => <span className="trait" key={c.name}>{c.name} ({c.count})</span>)}</div></section>}
      {again > 0 && <p>Tu as envie de retourner dans {again} de ces restos.</p>}
    </>
  )
}

// Bilan de l'année, tiré du journal
export default function Recap() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const now = new Date()
  const year = Number(params.get('annee')) || now.getFullYear() - (now.getMonth() === 0 ? 1 : 0) // en janvier, on regarde l'année qui vient de finir
  const [state, setState] = useState({ recap: null, error: '' })

  useEffect(() => {
    let cancelled = false
    api
      .get(`/journal/recap/${year}`)
      .then((res) => !cancelled && setState({ recap: res.data.recap, error: '' }))
      .catch((err) => !cancelled && setState({ recap: null, error: errorMessage(err) }))
    return () => {
      cancelled = true
    }
  }, [year])

  const { recap, error } = state
  if (!recap) return error ? <p className="alert wrap">{error}</p> : <Loader />

  const share = async () => {
    const { recapImage } = await import('../utils/recapImage.js')
    const file = new File([await recapImage(recap, user.username)], `mon-annee-${recap.year}.png`, { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file], title: `Mon année ${recap.year}` }).catch(() => {})
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name })
    link.click()
    URL.revokeObjectURL(link.href)
  }

  return (
    <section className="wrap fade-in" style={{ maxWidth: 720 }}>
      <div className="feed-head">
        <h1>Mon année {recap.year}</h1>
      </div>
      {recap.years.length > 1 && (
        <ul className="pills" style={{ marginBottom: 16 }}>
          {recap.years.map((y) => <li key={y}><button type="button" className="pill" aria-pressed={y === recap.year} onClick={() => setParams({ annee: y }, { replace: true })}>{y}</button></li>)}
        </ul>
      )}
      {recap.meals === 0 ? (
        <p>Aucun repas noté cette année-là. <Link to={`${memberPath(user.username)}?onglet=journal`}>Ouvrir mon journal</Link></p>
      ) : (
        <>
          <div className="stats stats--wrap">
            <Tile value={recap.meals} label="Repas" />
            <Tile value={recap.restos} label="Restos" />
            <Tile value={recap.cities} label={recap.cities > 1 ? 'Villes' : 'Ville'} />
            <Tile value={recap.average == null ? '–' : fmt(recap.average)} label="Note moyenne" />
          </div>
          {recap.cuisine && <p>Ta cuisine de l’année : <b>{recap.cuisine}</b>.</p>}
          {recap.details ? (
            <>
              <button type="button" className="btn btn--primary" style={{ margin: '12px 0 20px' }} onClick={share}>Partager en image</button>
              <Details recap={recap} />
            </>
          ) : (
            <p className="field__hint" style={{ marginTop: 14 }}>Le détail mois par mois, les classements et l’image à partager feront partie du premium.</p>
          )}
        </>
      )}
    </section>
  )
}
