// Silhouette de ce qui arrive, à la place d'une roue qui tourne. Elle n'apparaît que si l'attente se remarque.
// `kind` : page, rows (liste de lignes), cards (cartes de restos), fiche (un resto), reel (fil plein écran)
const COUNT = { page: 3, rows: 4, cards: 3, fiche: 2, reel: 1 }

export default function Loader({ kind = 'page' }) {
  return (
    <div className={`ghost ghost--${kind}`} role="status" aria-label="Chargement">
      {(kind === 'page' || kind === 'fiche') && (
        <div className="ghost__head">
          <i />
          <i />
        </div>
      )}
      {Array.from({ length: COUNT[kind] }, (_, i) => (
        <div key={i} className="ghost__item">
          <i />
          <i />
          <i />
        </div>
      ))}
    </div>
  )
}
