import { useEffect, useRef, useState } from 'react'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import Avatar from './Avatar.jsx'
import ReportButton from './ReportButton.jsx'
import { ask } from '../utils/ask.js'

const clock = new Intl.DateTimeFormat('fr', { hour: '2-digit', minute: '2-digit' })
const day = new Intl.DateTimeFormat('fr', { weekday: 'long', day: 'numeric', month: 'long' })
const dayOf = (m) => day.format(new Date(m.created_at))

// Discussion du groupe. `visible` : l'onglet est affiché, les messages sont donc lus.
export default function Chat({ group, me, messages, more, visible, onSent, onOlder }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const box = useRef(null)
  const atBottom = useRef(true)
  const members = new Map(group.members.map((m) => [m._id, m]))
  const last = messages.at(-1)?._id

  // reste collé au dernier message, sauf si on est remonté lire l'historique
  useEffect(() => {
    if (visible && atBottom.current && box.current) box.current.scrollTop = box.current.scrollHeight
  }, [last, visible])

  useEffect(() => {
    if (visible && last && document.visibilityState !== 'hidden') api.post(`/groups/${group._id}/read`).catch(() => {})
  }, [last, visible, group._id])

  const send = async (e) => {
    e.preventDefault()
    const body = text.trim()
    if (!body || busy) return
    setBusy(true)
    setError('')
    try {
      atBottom.current = true
      onSent((await api.post(`/groups/${group._id}/messages`, { text: body })).data.message)
      setText('')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const older = async () => {
    const el = box.current
    const before = el.scrollHeight
    await onOlder(messages[0]._id).catch(() => {})
    requestAnimationFrame(() => (el.scrollTop += el.scrollHeight - before)) // garde la même ligne sous les yeux
  }

  return (
    <section className="chat" aria-label="Discussion">
      <div
        className="chat__box"
        ref={box}
        tabIndex={0}
        onScroll={(e) => {
          const el = e.currentTarget
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
        }}
      >
        {more && <button type="button" className="btn btn--link" onClick={older}>Messages plus anciens</button>}
        {messages.length === 0 && <p className="detail__muted">Aucun message. Lance la discussion !</p>}
        <ol role="log" aria-live="polite">
          {messages.map((m, i) => {
            const author = members.get(m.user)
            const mine = m.user === me._id
            const first = i === 0 || messages[i - 1].user !== m.user || dayOf(messages[i - 1]) !== dayOf(m)
            return (
              <li key={m._id}>
                {(i === 0 || dayOf(messages[i - 1]) !== dayOf(m)) && <p className="chat__day">{dayOf(m)}</p>}
                {!m.user ? (
                  <p className="chat__event">{m.text}</p>
                ) : (
                  <div className={`bubble ${mine ? 'bubble--mine' : ''}`}>
                    {!mine && first && <span className="bubble__who">{author && <Avatar member={author} size={24} />} {author?.username || 'Ancien membre'}</span>}
                    <p>{m.text}</p>
                    <small>
                      <time dateTime={m.created_at}>{clock.format(new Date(m.created_at))}</time>
                      {mine ? (
                        <button type="button" onClick={async () => (await ask('Supprimer ce message ?', { action: 'Supprimer', danger: true })) && api.delete(`/groups/${group._id}/messages/${m._id}`).catch((err) => setError(errorMessage(err)))}>Supprimer</button>
                      ) : (
                        <ReportButton message={{ _id: m._id, username: author?.username }} className="bubble__report" />
                      )}
                    </small>
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      <form className="chat__form" onSubmit={send}>
        <textarea
          rows={1}
          value={text}
          maxLength={1000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Entrée envoie, Maj + Entrée va à la ligne (et rien pendant la saisie d'un accent ou d'un idéogramme)
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) send(e)
          }}
          placeholder="Ton message"
          aria-label="Ton message"
        />
        <button className="btn btn--primary btn--small" disabled={busy || !text.trim()}>Envoyer</button>
      </form>
    </section>
  )
}
