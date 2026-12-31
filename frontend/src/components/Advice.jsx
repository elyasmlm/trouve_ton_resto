import { Link } from 'react-router-dom'

const LEVEL = { high: 'À faire vite', medium: 'Conseillé', low: 'Un plus' }
const SHOWN = 4

function Tip({ tip }) {
  return (
    <li className="tip" data-level={tip.level}>
      <h3>{tip.title}</h3>
      {LEVEL[tip.level] && <span className="tag">{LEVEL[tip.level]}</span>}
      <p>{tip.text}</p>
      {tip.action && <Link to={tip.action.to} className={`btn btn--small ${tip.level === 'high' ? 'btn--primary' : 'btn--secondary'}`}>{tip.action.label}</Link>}
    </li>
  )
}

// Conseils au restaurateur (voir backend/src/services/advice.js), déjà triés du plus utile au moins utile
export default function Advice({ items = [] }) {
  const todo = items.filter((t) => t.level !== 'good')
  const good = items.filter((t) => t.level === 'good')
  const rest = todo.slice(SHOWN)
  return (
    <>
      <h2>Tes conseils</h2>
      {todo.length === 0 && <p className="notice notice--soft">Rien à corriger pour l’instant : ta fiche est complète et personne n’attend de réponse.</p>}
      {todo.length > 0 && <ul className="tips">{todo.slice(0, SHOWN).map((t) => <Tip key={t.key} tip={t} />)}</ul>}
      {rest.length > 0 && (
        <details className="tips__more">
          <summary>{rest.length > 1 ? `${rest.length} autres conseils` : 'Un autre conseil'}</summary>
          <ul className="tips">{rest.map((t) => <Tip key={t.key} tip={t} />)}</ul>
        </details>
      )}
      {good.length > 0 && (
        <>
          <h2>Ce qui marche</h2>
          <ul className="tips">{good.map((t) => <Tip key={t.key} tip={t} />)}</ul>
        </>
      )}
    </>
  )
}
