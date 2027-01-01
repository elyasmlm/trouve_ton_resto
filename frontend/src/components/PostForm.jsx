import { useEffect, useId, useState } from 'react'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { today } from '../utils/members.js'
import { POST_TYPES } from '../utils/posts.js'
import ImageInput from './ImageInput.jsx'

// Écrire une publication au nom de son resto, ou la corriger (`post`)
export default function PostForm({ restoId, post, reach, onSaved, onCancel }) {
  const id = useId()
  const [type, setType] = useState(post?.type || 'news')
  const [text, setText] = useState(post?.text || '')
  const [day, setDay] = useState(post?.day || '')
  const [photo, setPhoto] = useState(null)
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dated = type === 'offer' || type === 'event'

  useEffect(() => {
    if (!photo) return setPreview('')
    const url = URL.createObjectURL(photo)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])

  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const values = { type, text: text.trim(), day: dated ? day : '' }
      if (post) {
        onSaved((await api.patch(`/restos/${restoId}/posts/${post._id}`, values)).data.post)
        return
      }
      const body = new FormData()
      Object.entries(values).forEach(([key, value]) => value && body.append(key, value))
      if (photo) body.append('files', photo)
      onSaved((await api.post(`/restos/${restoId}/posts`, body)).data.post)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <form data-guard className="form postform" onSubmit={save}>
      <div className="manage" role="group" aria-label="Type de publication">
        {POST_TYPES.map(([key, label]) => (
          <button key={key} type="button" className="pill" aria-pressed={type === key} onClick={() => setType(key)}>{label}</button>
        ))}
      </div>
      <div className="field">
        <label htmlFor={`${id}-text`}>Ton message</label>
        <textarea id={`${id}-text`} rows={4} minLength={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder={POST_TYPES.find(([k]) => k === type)[2]} required />
      </div>
      {dated && (
        <div className="field">
          <label htmlFor={`${id}-day`}>{type === 'event' ? 'Date' : 'Dernier jour (facultatif)'}</label>
          <input id={`${id}-day`} type="date" min={post?.day && post.day < today() ? post.day : today()} value={day} onChange={(e) => setDay(e.target.value)} required={type === 'event'} />
        </div>
      )}
      {!post && (
        <div className="manage">
          <ImageInput label={photo ? 'Changer la photo' : 'Ajouter une photo'} onPick={setPhoto} disabled={busy} />
          {preview && <img className="postform__preview" src={preview} alt="Photo choisie" />}
          {photo && <button type="button" className="btn btn--link" onClick={() => setPhoto(null)}>Retirer</button>}
        </div>
      )}
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="myreview__actions">
        <button className="btn btn--primary btn--small" disabled={busy || text.trim().length < 3}>{busy ? 'Envoi…' : post ? 'Enregistrer' : 'Publier'}</button>
        {onCancel && <button type="button" className="btn btn--link" onClick={onCancel}>Annuler</button>}
      </div>
      {!post && reach !== undefined && <p className="detail__muted">{reach ? `${reach} abonné${reach > 1 ? 's seront prévenus' : ' sera prévenu'}.` : 'Aucun abonné n’a encore activé les notifications.'} Deux publications par jour au maximum.</p>}
    </form>
  )
}
