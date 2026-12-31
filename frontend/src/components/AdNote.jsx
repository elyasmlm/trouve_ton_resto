import { hideAd } from '../utils/ads.js'

const WHY = {
  search: 'Il correspond à toute ta recherche et se trouve dans ta zone.',
  feed: 'Il correspond à tes goûts, il est près de toi et bien noté.',
}

// Sous un resto sponsorisé : pourquoi il est là, et de quoi ne plus le voir
export default function AdNote({ resto, onHidden, className = 'adnote' }) {
  const hide = async () => {
    await hideAd(resto._id).then(() => onHidden(resto)).catch(() => {})
  }
  return (
    <details className={className}>
      <summary>Pourquoi ce resto ?</summary>
      <p>Le restaurant paie pour cette place. {WHY[resto.ad.why]} Tu le verras deux fois par semaine au maximum.</p>
      <button type="button" onClick={hide}>Masquer ce resto sponsorisé</button>
    </details>
  )
}
