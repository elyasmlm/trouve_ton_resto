// Le lettrage de l'enseigne : grosses lettres cernées, posées une à une. Lu d'un seul tenant par les lecteurs d'écran.
export default function Lettering({ text }) {
  return (
    <span className="lettering" style={{ '--len': text.length }}>
      <span className="sr-only">{text}</span>
      {text.split(' ').map((word, w) => (
        <span key={w} className="lettering__word" aria-hidden="true">
          {[...word].map((letter, i) => <i key={i} style={{ '--i': w * 4 + i }}>{letter}</i>)}
        </span>
      ))}
    </span>
  )
}
