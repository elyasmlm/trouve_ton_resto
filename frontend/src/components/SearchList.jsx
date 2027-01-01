import Dial from './Dial.jsx'
import Loader from './Loader.jsx'
import RestoRow from './RestoRow.jsx'
import SearchHints from './SearchHints.jsx'
import { number } from '../utils/resto.js'

// Les restos de la partie visible de la carte, en liste
export default function SearchList({ results, cuisineNames, filtered, zoned, hasPosition, onClear, onEverywhere, onLocate }) {
  const { status, items, total } = results
  if (status === 'loading' && !items.length) return <Loader kind="rows" />
  if (status === 'error') {
    return (
      <div className="void">
        <h2>La recherche n’a pas pu aboutir</h2>
        <p>Vérifie ta connexion, puis réessaie.</p>
        <button type="button" className="btn btn--primary" onClick={results.reload}>Réessayer</button>
      </div>
    )
  }
  return (
    <>
      {items.length > 0 && <SearchHints meta={results.meta} hasPosition={hasPosition} onLocate={onLocate} />}
      {status === 'ok' && !items.length && (
        <div className="void">
          <Dial bearing={200} />
          <h2>Rien par ici</h2>
          <p>{filtered ? 'Essaie un autre mot, enlève un filtre ou cherche plus loin.' : 'Déplace la carte, ou cherche plus loin.'}</p>
          <div className="void__actions">
            {zoned && <button type="button" className="btn btn--primary btn--small" onClick={onEverywhere}>Chercher partout</button>}
            {filtered && <button type="button" className="btn btn--secondary btn--small" onClick={onClear}>Tout remettre</button>}
          </div>
        </div>
      )}
      {items.length > 0 && (
        <>
          <p className="sp__count" role="status">{number(total)} resto{total > 1 ? 's' : ''}{zoned ? ' dans cette zone' : ''}</p>
          <ul className={status === 'loading' ? 'rrows is-stale' : 'rrows'}>
            {items.map((r) => <RestoRow key={r._id} resto={r} cuisineNames={(r.cuisines || []).map((id) => cuisineNames[id]).filter(Boolean)} onAdHidden={results.removeAd} />)}
          </ul>
          {results.page < results.pages && (
            <button type="button" className="btn btn--secondary btn--block" onClick={results.loadMore} disabled={results.loadingMore}>
              {results.loadingMore ? 'Chargement…' : 'Voir plus de restos'}
            </button>
          )}
        </>
      )}
    </>
  )
}
