import { useEffect, useRef, useState } from 'react'
import { setAsker } from '../utils/ask.js'
import Sheet from './Sheet.jsx'

// Affiche les questions posées avec ask(). Fermer la fenêtre, c'est répondre non.
export default function ConfirmSheet() {
  const [question, setQuestion] = useState(null)
  const sheet = useRef(null)
  const answer = useRef(false)
  useEffect(() => {
    setAsker((next) => {
      answer.current = false
      setQuestion(next)
    })
    return () => setAsker(null)
  }, [])
  if (!question) return null
  const { title, text, action, danger, resolve } = question
  const reply = (yes) => {
    answer.current = yes
    sheet.current.close()
  }
  return (
    <Sheet ref={sheet} title={title} onClose={() => { setQuestion(null); resolve(answer.current) }}>
      {text && <p>{text}</p>}
      <div className="ask">
        <button type="button" className="btn btn--secondary" onClick={() => reply(false)}>{action.startsWith('Annuler') ? 'Retour' : 'Annuler'}</button>
        <button type="button" className={`btn ${danger ? 'btn--danger' : 'btn--primary'}`} onClick={() => reply(true)}>{action}</button>
      </div>
    </Sheet>
  )
}
