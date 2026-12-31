import { useEffect, useRef, useState } from 'react'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import { isVideo } from '../utils/resto.js'
import PhotoPicker from './PhotoPicker.jsx'

// Ajouter des photos à une fiche existante, et retirer les siennes (ou toutes, pour son restaurateur)
export default function PhotosSheet({ resto, photos, onChange, onClose }) {
  const { user } = useAuth()
  const dialog = useRef(null)
  const [picked, setPicked] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const all = user.role === 'admin' || (user.restos || []).includes(resto._id)
  const mine = photos.filter((p) => all || p.user?._id === user._id)

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  const run = async (action) => {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }
  const send = () =>
    run(async () => {
      const data = new FormData()
      picked.forEach((p) => data.append('files', p.file, p.file.name))
      const { photos: added } = (await api.post(`/restos/${resto._id}/photos`, data)).data
      onChange([...added.map((p) => ({ ...p, user: { _id: user._id, username: user.username } })), ...photos])
      dialog.current?.close()
    })
  const remove = (photo) =>
    window.confirm('Supprimer cette photo ?') &&
    run(async () => {
      await api.delete(`/restos/${resto._id}/photos/${photo._id}`)
      onChange(photos.filter((p) => p._id !== photo._id))
    })

  return (
    <dialog ref={dialog} className="sheet" aria-labelledby="photos-title" onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current.close()}>
      <div className="sheet__inner">
        <div className="sheet__head">
          <div><h2 id="photos-title">Ajouter des photos</h2><p>{resto.name}</p></div>
          <button type="button" className="icon-btn" onClick={() => dialog.current.close()} aria-label="Fermer">✕</button>
        </div>
        <p>Les plats, la salle, la devanture, la carte. Seulement des photos que tu as prises ou que tu as le droit de partager.</p>
        <PhotoPicker photos={picked} onChange={setPicked} disabled={busy} />
        {error && <p className="alert" role="alert">{error}</p>}
        <button type="button" className="btn btn--primary btn--block" disabled={busy || !picked.length} onClick={send}>{busy ? 'Envoi…' : 'Publier'}</button>
        {mine.length > 0 && (
          <>
            <h3>{all ? 'Photos de la fiche' : 'Tes photos'}</h3>
            <div className="photos__grid">
              {mine.map((p, i) => (
                <figure key={p._id} className="photos__item">
                  {isVideo(p.url) ? <video src={p.url} muted preload="metadata" /> : <img src={p.thumb || p.url} alt={p.caption || `Photo ${i + 1}`} loading="lazy" />}
                  <button type="button" disabled={busy} onClick={() => remove(p)} aria-label={`Supprimer la photo ${i + 1}`}>✕</button>
                </figure>
              ))}
            </div>
          </>
        )}
      </div>
    </dialog>
  )
}
