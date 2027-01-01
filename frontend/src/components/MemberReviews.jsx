import { usePages } from '../hooks/usePages.js'
import Loader from './Loader.jsx'
import MiniResto from './MiniResto.jsx'
import Stars from './Stars.jsx'

// Les avis publiés par un membre
export default function MemberReviews({ username, empty = 'Aucun avis pour le moment.' }) {
  const reviews = usePages(`/members/${encodeURIComponent(username)}/reviews`)
  if (reviews.status === 'loading') return <Loader kind="rows" />
  if (reviews.status !== 'ok') return <p className="alert">Impossible de charger les avis.</p>
  if (!reviews.items.length) return <p className="detail__muted">{empty}</p>
  return (
    <>
      <ol className="journal">
        {reviews.items.map((r) => (
          <li key={r._id}>
            <article className="entry">
              <MiniResto resto={r.resto} />
              <div>
                <Stars value={r.rating} />
                <time dateTime={r.date}>{new Date(r.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</time>
                {r.comment && <p>{r.comment}</p>}
              </div>
            </article>
          </li>
        ))}
      </ol>
      {reviews.more && <button type="button" className="btn btn--secondary" onClick={reviews.loadMore}>Voir plus</button>}
    </>
  )
}
