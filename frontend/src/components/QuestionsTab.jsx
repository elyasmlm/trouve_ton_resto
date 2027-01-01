import { useCallback, useEffect, useId, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import { ago } from '../utils/posts.js'
import Loader from './Loader.jsx'
import MemberLink from './MemberLink.jsx'
import ReportButton from './ReportButton.jsx'
import { ask } from '../utils/ask.js'

const IDEAS = ['On peut réserver ?', 'Toute la viande est halal ?', 'Il y a des plats végétariens ?', 'Il y a une terrasse ?', 'On peut venir avec une poussette ?', 'Vous livrez ?']

function AnswerForm({ initial = '', label, onSend, onCancel }) {
  const id = useId()
  const [text, setText] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const send = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    await onSend(text.trim()).catch((err) => {
      setError(errorMessage(err))
      setBusy(false)
    })
  }
  return (
    <form className="form" onSubmit={send}>
      <div className="field">
        <label htmlFor={id}>{label}</label>
        <textarea id={id} rows={2} minLength={2} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} required />
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="myreview__actions">
        <button className="btn btn--primary btn--small" disabled={busy || text.trim().length < 2}>Publier la réponse</button>
        <button type="button" className="btn btn--link" onClick={onCancel}>Annuler</button>
      </div>
    </form>
  )
}

function Question({ q, resto, isOwner, onChanged, onRemoved }) {
  const { user } = useAuth()
  const [answering, setAnswering] = useState(false)
  const [error, setError] = useState('')
  const url = `/restos/${resto._id}/questions/${q._id}`
  const mine = q.answers.find((a) => a.mine)
  const canDelete = q.by_resto ? isOwner : q.mine
  const run = (call) => call().catch((err) => setError(errorMessage(err)))
  const answer = async (text) => {
    onChanged((await api.put(`${url}/answer`, { text })).data.question)
    setAnswering(false)
  }
  return (
    <li className="review">
      <h3>{q.text}</h3>
      {!q.by_resto && (
        <div className="review__head">
          {q.user ? <MemberLink member={q.user} size={24} /> : <b>Ancien membre</b>}
          <time dateTime={q.created_at}>{ago(q.created_at)}</time>
          {!q.mine && <ReportButton className="report-link review__report" content={{ type: 'question', _id: q._id, title: 'Signaler cette question', who: q.user?.username || 'un ancien membre' }} />}
        </div>
      )}
      {q.answers.map((a) =>
        a.mine && answering ? null : (
          <div key={a._id} className={a.official ? 'review__reply' : 'question__answer'}>
            {(!q.by_resto || a.official) && (
              <div className="review__head">
                {a.official ? <b>Réponse du restaurant</b> : a.user ? <MemberLink member={a.user} size={24} /> : <b>Ancien membre</b>}
                <time dateTime={a.date}>{ago(a.date)}</time>
                {!a.mine && <ReportButton className="report-link review__report" content={{ type: 'answer', _id: a._id, title: 'Signaler cette réponse', who: a.official ? resto.name : a.user?.username || 'un ancien membre' }} />}
              </div>
            )}
            <p>{a.text}</p>
          </div>
        ),
      )}
      {answering ? (
        <AnswerForm initial={mine?.text} label={isOwner ? 'La réponse du restaurant' : 'Ta réponse'} onSend={answer} onCancel={() => setAnswering(false)} />
      ) : (
        <div className="myreview__actions">
          {user && (!q.by_resto || isOwner) && (
            <button type="button" className={mine ? 'btn btn--link' : 'btn btn--secondary btn--small'} onClick={() => setAnswering(true)}>{mine ? 'Modifier ma réponse' : 'Répondre'}</button>
          )}
          {mine && !q.by_resto && <button type="button" className="btn btn--link" onClick={() => run(async () => onChanged((await api.delete(`${url}/answer`)).data.question))}>Retirer ma réponse</button>}
          {canDelete && <button type="button" className="btn btn--link" onClick={async () => (await ask('Supprimer cette question ?', { text: 'Ses réponses partent avec elle.', action: 'Supprimer', danger: true })) && run(async () => { await api.delete(url); onRemoved(q._id) })}>Supprimer la question</button>}
        </div>
      )}
      {error && <p className="alert" role="alert">{error}</p>}
    </li>
  )
}

// Onglet « FAQ » : questions des membres, réponses du restaurant ou d'autres membres, et questions ajoutées par le restaurateur
export default function QuestionsTab({ resto, isOwner, onChange }) {
  const { user } = useAuth()
  const location = useLocation()
  const id = useId()
  const [state, setState] = useState({ status: 'loading', items: [], page: 1, pages: 1 })
  const [text, setText] = useState('')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async (page) => {
    try {
      const { data } = await api.get(`/restos/${resto._id}/questions`, { params: { page } })
      setState((s) => ({ status: 'ok', items: page === 1 ? data.items : [...s.items, ...data.items], page, pages: data.pages }))
    } catch {
      setState((s) => ({ ...s, status: 'error' }))
    }
  }, [resto._id])
  useEffect(() => {
    load(1)
  }, [load])

  const send = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await api.post(`/restos/${resto._id}/questions`, { text: text.trim(), ...(isOwner && { answer: answer.trim() }) })
      setText('')
      setAnswer('')
      setNotice(isOwner ? 'C’est ajouté à ta FAQ.' : resto.has_owner ? 'C’est envoyé au restaurant. Tu seras prévenu dès qu’on te répond.' : 'C’est publié. Tu seras prévenu dès qu’un membre te répond.')
      await load(1)
      onChange()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const { status, items, page, pages } = state
  const asked = new Set(items.map((q) => q.text))
  const ideas = IDEAS.filter((i) => !asked.has(i) && (i !== IDEAS[1] || resto.halal_certificate))
  const edit = (change) => setState((s) => ({ ...s, items: change(s.items) }))
  return (
    <section className="detail__sec" aria-labelledby="faq">
      <h2 id="faq">FAQ</h2>
      {status === 'loading' && <Loader kind="rows" />}
      {status === 'error' && <p className="alert">Impossible de charger les questions.</p>}
      {status === 'ok' && items.length === 0 && <p className="detail__muted">Aucune question pour le moment.</p>}
      <ul className="reviews">
        {items.map((q) => (
          <Question key={q._id} q={q} resto={resto} isOwner={isOwner} onChanged={(next) => edit((list) => list.map((x) => (x._id === next._id ? next : x)))} onRemoved={(qid) => { edit((list) => list.filter((x) => x._id !== qid)); onChange() }} />
        ))}
      </ul>
      {status === 'ok' && page < pages && <button type="button" className="btn btn--secondary btn--small" onClick={() => load(page + 1)}>Voir plus de questions</button>}
      {user ? (
        <form className="form postform" onSubmit={send}>
          <div className="field">
            <label htmlFor={`${id}-q`}>{isOwner ? 'Ajouter une question fréquente' : 'Ta question'}</label>
            <input id={`${id}-q`} value={text} minLength={5} maxLength={200} onChange={(e) => setText(e.target.value)} autoComplete="off" required />
          </div>
          {!text && (
            <div className="manage" role="group" aria-label="Idées de questions">
              {ideas.slice(0, 4).map((i) => <button key={i} type="button" className="pill" onClick={() => setText(i)}>{i}</button>)}
            </div>
          )}
          {isOwner && (
            <div className="field">
              <label htmlFor={`${id}-a`}>Ta réponse</label>
              <textarea id={`${id}-a`} rows={2} minLength={2} maxLength={600} value={answer} onChange={(e) => setAnswer(e.target.value)} required />
            </div>
          )}
          {error && <p className="alert" role="alert">{error}</p>}
          {notice && <p className="notice" role="status">{notice}</p>}
          <button className="btn btn--primary btn--small" disabled={busy || text.trim().length < 5} style={{ justifySelf: 'start' }}>{isOwner ? 'Ajouter' : 'Poser ma question'}</button>
          {!isOwner && <p className="detail__muted">Visible de tous. {resto.has_owner ? 'Le restaurant et les membres peuvent répondre.' : 'Les membres qui connaissent ce resto peuvent répondre.'}</p>}
        </form>
      ) : (
        <p><Link to="/connexion" state={{ from: `${location.pathname}${location.search}`, notice: 'Connecte-toi pour poser une question.' }}>Connecte-toi</Link> pour poser une question.</p>
      )}
    </section>
  )
}
