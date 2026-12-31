import { useEffect, useRef, useState } from 'react'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useLists } from '../lists/useLists.js'
import { today } from '../utils/members.js'
import RestoPicker from './RestoPicker.jsx'
import StarRating from './StarRating.jsx'

/**
 * Ajouter un repas au journal, ou le modifier (`visit`). `resto` : déjà choisi (depuis sa fiche).
 * `canReview` : la personne n'a pas encore d'avis sur ce resto, on lui propose d'en publier un avec la même note.
 */
export default function LogSheet({ resto: initial, visit, canReview = false, onClose, onSaved }) {
  const dialog = useRef(null)
  const { reload } = useLists()
  const [resto, setResto] = useState(visit?.resto || initial || null)
  const [day, setDay] = useState(visit?.day || today())
  const [rating, setRating] = useState(visit?.rating || 0)
  const [note, setNote] = useState(visit?.note || '')
  const [company, setCompany] = useState((visit?.with || []).join(', '))
  const [again, setAgain] = useState(visit?.again ?? null)
  const [publish, setPublish] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  const saved = useRef(visit || null) // déjà enregistré : un nouvel essai le modifie, sans en créer un deuxième
  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const body = { day, rating: rating || null, note: note.trim(), with: company.split(',').map((w) => w.trim()).filter(Boolean).slice(0, 10), again }
      const { data } = saved.current ? await api.patch(`/journal/${saved.current._id}`, body) : await api.post('/journal', { ...body, resto: resto._id })
      saved.current = data.visit
      if (publish && rating) await api.post(`/restos/${resto._id}/reviews`, { rating, comment: note.trim() })
      if (!visit) reload()
      onSaved?.(data.visit, { reviewed: publish && rating > 0 })
      dialog.current?.close()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialog} className="sheet" aria-labelledby="log-title" onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current.close()}>
      <div className="sheet__inner">
        <div className="sheet__head">
          <div>
            <h2 id="log-title">{visit ? 'Modifier ce repas' : 'J’y ai mangé'}</h2>
            {resto && <p>{[resto.name, resto.city || resto.location?.city].filter(Boolean).join(', ')}</p>}
          </div>
          <button type="button" className="icon-btn" onClick={() => dialog.current.close()} aria-label="Fermer">✕</button>
        </div>
        {!resto ? (
          <RestoPicker label="Où as-tu mangé ?" onPick={setResto} />
        ) : (
          <form className="form" onSubmit={save}>
            <div className="field">
              <label htmlFor="log-day">Quand ?</label>
              <input id="log-day" type="date" value={day} max={today()} min="2000-01-01" onChange={(e) => setDay(e.target.value)} required />
            </div>
            <div className="field">
              <span className="field__label">Ta note (facultative)</span>
              <StarRating value={rating} onChange={(v) => setRating(v === rating ? 0 : v)} disabled={busy} />
            </div>
            <div className="field">
              <span className="field__label">Tu y retournes ?</span>
              <div className="manage">
                {[[true, 'Oui'], [false, 'Non']].map(([value, label]) => (
                  <button key={label} type="button" className="pill" aria-pressed={again === value} onClick={() => setAgain(again === value ? null : value)}>{label}</button>
                ))}
              </div>
            </div>
            <div className="field">
              <label htmlFor="log-note">Ce que tu veux retenir</label>
              <textarea id="log-note" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Le plat, l’ambiance, l’addition…" />
            </div>
            <div className="field">
              <label htmlFor="log-with">Avec qui ?</label>
              <input id="log-with" value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Sam, Inès" autoComplete="off" />
              <span className="field__hint">Visible de toi seulement.</span>
            </div>
            {!visit && canReview && (
              <label className="switch">
                <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} disabled={!rating} />
                <span>Publier aussi comme avis{!rating && ' (mets d’abord une note)'}</span>
              </label>
            )}
            {error && <p className="alert" role="alert">{error}</p>}
            <button className="btn btn--primary btn--block" disabled={busy}>{busy ? 'Enregistrement…' : visit ? 'Enregistrer' : 'Ajouter à mon journal'}</button>
          </form>
        )}
      </div>
    </dialog>
  )
}
