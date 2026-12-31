import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import Emblem from '../components/Emblem.jsx'
import Loader from '../components/Loader.jsx'

const TIERS = { bronze: 'Bronze', silver: 'Argent', gold: 'Or' }
const day = new Intl.DateTimeFormat('fr', { day: 'numeric', month: 'long', year: 'numeric' })

export default function Badges() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .get('/users/me/progress')
      .then((res) => setData(res.data))
      .catch((err) => setError(errorMessage(err)))
  }, [])

  if (!data) return error ? <p className="alert wrap">{error}</p> : <Loader />

  const families = [...new Set(data.badges.map((b) => b.family))]
  const unlocked = data.badges.filter((b) => b.unlocked_at).length

  return (
    <section className="wrap fade-in">
      <div className="feed-head">
        <span className="eyebrow">Niveau {data.level}</span>
        <h1>{data.grade}</h1>
        <p>
          {data.xp} XP · {unlocked} badge{unlocked > 1 ? 's' : ''} sur {data.badges.length}
        </p>
      </div>

      {data.next_level_xp && (
        <div className="level">
          <progress className="xpbar" value={data.xp - data.level_xp} max={data.next_level_xp - data.level_xp} aria-label="Progression vers le niveau suivant" />
          <p>
            Encore {data.next_level_xp - data.xp} XP pour le niveau {data.level + 1}
          </p>
        </div>
      )}

      {families.map((family) => (
        <section key={family} aria-label={family}>
          <h2>{family}</h2>
          <ul className="badges">
            {data.badges
              .filter((b) => b.family === family)
              .map((b) => (
                <li key={b.code} className={`medal medal--${b.tier}${b.unlocked_at ? '' : ' medal--locked'}`}>
                  <Emblem code={b.code} tier={b.tier} name={b.name} locked={!b.unlocked_at} size={72} />
                  <b>{b.name}</b>
                  <p>{b.description}</p>
                  {b.unlocked_at ? (
                    <small>Obtenu le {day.format(new Date(b.unlocked_at))}</small>
                  ) : (
                    b.target > 1 && (
                      <>
                        <progress className="xpbar" value={b.current} max={b.target} aria-label={`${b.current} sur ${b.target}`} />
                        <small>
                          {b.current} / {b.target}
                        </small>
                      </>
                    )
                  )}
                  <small>
                    {TIERS[b.tier]}
                    {b.xp > 0 && ` · ${b.xp} XP`}
                  </small>
                </li>
              ))}
          </ul>
        </section>
      ))}

      <Link to="/compte/profil?onglet=badges" className="btn btn--primary">
        Choisir mes badges affichés
      </Link>{' '}
      <Link to="/compte" className="btn btn--secondary">
        Retour à mon compte
      </Link>
    </section>
  )
}
