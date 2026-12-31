// Dit ce que la recherche a compris d'une phrase : jamais de résultats « magiques » sans explication
export default function SearchHints({ meta, hasPosition, onLocate }) {
  const { understood = [], corrected = [], ignored = [], near } = meta || {}
  const askPosition = near && !hasPosition
  if (!understood.length && !corrected.length && !ignored.length) return null
  return (
    <div className="hints" role="status">
      {understood.map((label) => (
        <span className="trait" key={label}>{label}</span>
      ))}
      {corrected.map((c) => (
        <span key={c.from}>
          Résultats pour <b>{c.to}</b> (au lieu de « {c.from} »)
        </span>
      ))}
      {ignored.length > 0 && <span>Pas trouvé pour {ignored.map((w) => `« ${w} »`).join(', ')} : on cherche sans.</span>}
      {askPosition && (
        <button type="button" className="btn btn--link" onClick={onLocate}>
          Activer ma position pour voir les plus proches
        </button>
      )}
    </div>
  )
}
