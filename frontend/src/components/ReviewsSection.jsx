import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import { fmt } from '../utils/resto.js'
import { CRITERIA, suggestedRating } from '../utils/criteria.js'
import Avatar from './Avatar.jsx'
import CriteriaBars from './CriteriaBars.jsx'
import Loader from './Loader.jsx'
import ReportButton from './ReportButton.jsx'
import StarRating from './StarRating.jsx'
import Stars from './Stars.jsx'
import { memberPath } from '../utils/members.js'
import Showcase from './Showcase.jsx'
import { ask } from '../utils/ask.js'
import LongText from './LongText.jsx'
import { number } from '../utils/resto.js'

const date = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

// Le détail des notes d'un avis, en une ligne
function Scores({ scores }) {
  const given = CRITERIA.filter(([key]) => scores?.[key])
  if (!given.length) return null
  return (
    <p className="review__scores">
      {given.map(([key, label]) => (
        <span key={key}>
          {label} <b>{fmt(scores[key])}</b>
        </span>
      ))}
    </p>
  )
}

function Helpful({ restoId, review, canVote }) {
  const [state, setState] = useState({ count: review.helpful || 0, voted: Boolean(review.voted) })
  const [busy, setBusy] = useState(false)
  const label = `Utile${state.count ? ` (${number(state.count)})` : ''}`
  if (!canVote) return state.count ? <span className="review__useful">{label}</span> : null
  const toggle = async () => {
    setBusy(true)
    try {
      const { data } = await api[state.voted ? 'delete' : 'put'](`/restos/${restoId}/reviews/${review._id}/helpful`)
      setState({ count: data.helpful, voted: data.voted })
    } catch {
      /* le bouton garde son état : on peut réessayer */
    } finally {
      setBusy(false)
    }
  }
  return (
    <button type="button" className="pill review__useful" aria-pressed={state.voted} disabled={busy} onClick={toggle}>
      {label}
    </button>
  )
}

// Réponse du restaurateur sous un avis ; ceux qui peuvent répondre (propriétaire, admin) l'écrivent, la modifient ou la retirent
function Reply({ restoId, review, canReply, onChanged }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(review.reply?.text || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const url = `/restos/${restoId}/reviews/${review._id}/reply`

  const run = async (call) => {
    setBusy(true)
    setError('')
    try {
      await call()
      setEditing(false)
      onChanged()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (editing) {
    return (
      <form
        className="review__reply"
        onSubmit={(e) => {
          e.preventDefault()
          run(() => api.put(url, { text: text.trim() }))
        }}
      >
        <div className="field">
          <label htmlFor={`reply-${review._id}`}>Ta réponse (publique)</label>
          <textarea id={`reply-${review._id}`} rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} required />
        </div>
        {error && <p className="alert">{error}</p>}
        <div className="myreview__actions">
          <button type="submit" className="btn btn--primary btn--small" disabled={busy || !text.trim()}>
            Publier la réponse
          </button>
          <button type="button" className="btn btn--link" onClick={() => setEditing(false)}>
            Annuler
          </button>
        </div>
      </form>
    )
  }

  if (!review.reply?.text) {
    return canReply ? (
      <button type="button" className="btn btn--secondary btn--small review__respond" onClick={() => { setText(''); setEditing(true) }}>
        Répondre
      </button>
    ) : null
  }

  return (
    <div className="review__reply">
      <div className="review__head">
        <b>Réponse du restaurant</b>
        <time dateTime={review.reply.date}>{date(review.reply.date)}</time>
      </div>
      <p>{review.reply.text}</p>
      {canReply && (
        <div className="myreview__actions">
          <button type="button" className="btn btn--link" onClick={() => { setText(review.reply.text); setEditing(true) }}>
            Modifier
          </button>
          <button type="button" className="btn btn--link" disabled={busy} onClick={async () => (await ask('Supprimer ta réponse ?', { action: 'Supprimer', danger: true })) && run(() => api.delete(url))}>
            Supprimer
          </button>
        </div>
      )}
      {error && <p className="alert">{error}</p>}
    </div>
  )
}

// Formulaire pour écrire, modifier ou supprimer son propre avis
function MyReview({ restoId, mine, onSaved }) {
  const [rating, setRating] = useState(mine?.rating ?? 0)
  const [touched, setTouched] = useState(Boolean(mine)) // la note générale a été choisie à la main
  const [scores, setScores] = useState(mine?.scores ?? {})
  const [comment, setComment] = useState(mine?.comment ?? '')
  const [editing, setEditing] = useState(!mine)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const url = `/restos/${restoId}/reviews`

  // toucher à nouveau la même note l'enlève ; la note générale suit la moyenne tant qu'on ne l'a pas choisie soi-même
  const rate = (key, value) => {
    const next = { ...scores, [key]: scores[key] === value ? undefined : value }
    setScores(next)
    if (!touched) setRating(suggestedRating(next))
  }

  const submit = async (e) => {
    e.preventDefault()
    if (!rating) return setError('Choisis une note en touchant les étoiles.')
    setBusy(true)
    setError('')
    try {
      const body = { rating, scores, comment: comment.trim() }
      const res = mine ? await api.patch(`${url}/${mine._id}`, body) : await api.post(url, body)
      setEditing(false)
      onSaved(res.data.review)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!(await ask('Supprimer ton avis ?', { action: 'Supprimer', danger: true }))) return
    setBusy(true)
    setError('')
    try {
      await api.delete(`${url}/${mine._id}`)
      setRating(0)
      setScores({})
      setTouched(false)
      setComment('')
      setEditing(true)
      onSaved(null)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (mine && !editing) {
    return (
      <div className="myreview">
        <b>Ton avis</b>
        <Stars value={mine.rating} />
        <Scores scores={mine.scores} />
        {mine.comment && <p>{mine.comment}</p>}
        <div className="myreview__actions">
          <button type="button" className="btn btn--secondary btn--small" onClick={() => setEditing(true)}>
            Modifier
          </button>
          <button type="button" className="btn btn--link" onClick={remove} disabled={busy}>
            Supprimer
          </button>
        </div>
        {error && <p className="alert">{error}</p>}
      </div>
    )
  }

  return (
    <form data-guard className="myreview" onSubmit={submit}>
      <b>{mine ? 'Modifier ton avis' : 'Donne ton avis'}</b>
      <StarRating
        value={rating}
        onChange={(v) => {
          setTouched(true)
          setRating(v)
        }}
        disabled={busy}
      />
      <fieldset className="scores">
        <legend>Dans le détail (facultatif)</legend>
        {CRITERIA.map(([key, label]) => (
          <div key={key}>
            <span>{label}</span>
            <StarRating small label={label} value={scores[key] || 0} onChange={(v) => rate(key, v)} disabled={busy} />
          </div>
        ))}
      </fieldset>
      <div className="field">
        <label htmlFor="review-comment">Ton commentaire (facultatif)</label>
        <textarea id="review-comment" rows={3} maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} />
      </div>
      {error && <p className="alert">{error}</p>}
      <div className="myreview__actions">
        <button type="submit" className="btn btn--primary btn--small" disabled={busy}>
          {mine ? 'Enregistrer' : 'Publier'}
        </button>
        {mine && (
          <button type="button" className="btn btn--link" onClick={() => setEditing(false)}>
            Annuler
          </button>
        )}
      </div>
    </form>
  )
}

// Avis des utilisateurs d'un resto + formulaire pour le connecté ; `onChange` prévient la page quand la note du site bouge
export default function ReviewsSection({ resto, onChange }) {
  const { user } = useAuth()
  const location = useLocation()
  const [state, setState] = useState({ status: 'loading', items: [], page: 1, pages: 1, total: 0 })
  const [sort, setSort] = useState('recent')
  const [mine, setMine] = useState(undefined)
  const isOwner = Boolean(user && (user.restos || []).includes(resto._id))
  const canReply = Boolean(user && (user.role === 'admin' || isOwner))
  const userId = user?._id

  const load = useCallback(
    async (page) => {
      try {
        const res = await api.get(`/restos/${resto._id}/reviews`, { params: { page, sort } })
        setState((s) => ({ status: 'ok', items: page === 1 ? res.data.items : [...s.items, ...res.data.items], page, pages: res.data.pages, total: res.data.total }))
      } catch {
        setState((s) => ({ ...s, status: 'error' }))
      }
    },
    [resto._id, sort],
  )

  useEffect(() => {
    load(1)
  }, [load])

  useEffect(() => {
    if (!userId) return setMine(undefined)
    let cancelled = false
    api
      .get(`/restos/${resto._id}/reviews/mine`)
      .then((res) => !cancelled && setMine(res.data.review))
      .catch(() => !cancelled && setMine(null))
    return () => {
      cancelled = true
    }
  }, [resto._id, userId])

  const saved = (review) => {
    setMine(review)
    load(1)
    onChange?.()
  }

  const { status, items, page, pages, total } = state
  return (
    <section className="detail__sec" aria-labelledby="avis">
      <h2 id="avis">Avis{total > 0 && ` (${number(total)})`}</h2>

      <CriteriaBars criteria={resto.criteria} />

      {!user && (
        <p>
          <Link to="/connexion" state={{ from: location.pathname + location.search, notice: 'Connecte-toi pour donner ton avis.' }}>
            Connecte-toi
          </Link>{' '}
          pour donner ton avis.
        </p>
      )}
      {user && isOwner && <p className="detail__muted">Tu ne peux pas noter ton propre resto.</p>}
      {user && !isOwner && mine !== undefined && <MyReview key={mine?._id || 'new'} restoId={resto._id} mine={mine} onSaved={saved} />}

      {status === 'loading' && <Loader kind="rows" />}
      {status === 'error' && <p className="alert">Impossible de charger les avis.</p>}
      {status === 'ok' && items.length === 0 && <p className="detail__muted">Aucun avis pour le moment. Sois le premier !</p>}

      {total > 1 && (
        <div className="field reviews__sort">
          <label htmlFor="reviews-sort">Trier les avis</label>
          <select id="reviews-sort" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="recent">Les plus récents</option>
            <option value="helpful">Les plus utiles</option>
            <option value="best">Les meilleures notes</option>
            <option value="worst">Les moins bonnes notes</option>
          </select>
        </div>
      )}
      <ul className="reviews">
        {items.map((r) => (
          <li key={r._id} className="review">
            <div className="review__head">
              {r.user ? <Link to={memberPath(r.user.username)} className="review__author"><Avatar member={r.user} size={28} /> {r.user.username}</Link> : <b>Utilisateur supprimé</b>}
              <Showcase badges={r.user?.badges} />
              <Stars value={r.rating} />
              <time dateTime={r.date}>{date(r.date)}</time>
              {r.user?._id !== userId && <ReportButton resto={resto} review={r} className="report-link review__report" />}
            </div>
            <Scores scores={r.scores} />
            {r.comment && <LongText>{r.comment}</LongText>}
            <div>
              <Helpful key={`${r._id}${userId}`} restoId={resto._id} review={r} canVote={Boolean(user) && r.user?._id !== userId} />
            </div>
            <Reply key={r.reply?.date || 'none'} restoId={resto._id} review={r} canReply={canReply} onChanged={() => load(1)} />
          </li>
        ))}
      </ul>
      {status === 'ok' && page < pages && (
        <button type="button" className="btn btn--secondary btn--small" onClick={() => load(page + 1)}>
          Voir plus d’avis
        </button>
      )}
    </section>
  )
}
