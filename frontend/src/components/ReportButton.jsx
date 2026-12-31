import { useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import { REASONS } from '../utils/reports.js'
import Sheet from './Sheet.jsx'

// Motifs qui ont un sens pour un avis (pas « fermé », « doublon » ni « droits d'auteur »)
const REVIEW_REASONS = ['inappropriate', 'spam', 'inaccurate', 'other']

// Fenêtre « Signaler » : on choisit ce qui pose problème (la photo affichée ou le resto), le motif, et un détail facultatif
// `content` : { type, _id, title, who } pour un contenu simple (publication, question, réponse)
function ReportDialog({ resto, photo, review, member, message, content, onClose }) {
  const sheet = useRef(null)
  const [scope, setScope] = useState(content ? content.type : message ? 'message' : member ? 'user' : review ? 'review' : photo ? 'photo' : 'resto')
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const [state, setState] = useState({ status: 'idle', error: '' })

  const submit = async (e) => {
    e.preventDefault()
    setState({ status: 'sending', error: '' })
    try {
      await api.post('/reports', {
        type: scope,
        target: content ? content._id : scope === 'message' ? message._id : scope === 'user' ? member._id : scope === 'review' ? review._id : scope === 'photo' ? photo._id : resto._id,
        reason,
        ...(details.trim() && { details: details.trim() }),
      })
      setState({ status: 'done', error: '' })
    } catch (err) {
      setState({ status: 'idle', error: errorMessage(err) })
    }
  }

  return (
    <Sheet
      ref={sheet}
      title={content ? content.title : message ? 'Signaler ce message' : member ? 'Signaler ce profil' : review ? 'Signaler un avis' : 'Signaler'}
      subtitle={content ? content.who : message ? `Message de ${message.username || 'un ancien membre'}` : member ? member.username : review ? `Avis de ${review.user?.username || 'un utilisateur'} sur ${resto.name}` : resto.name}
      onClose={onClose}
    >

        {state.status === 'done' ? (
          <>
            <p className="notice notice--soft" role="status">
              Merci, c’est noté. Notre équipe va regarder ça.
            </p>
            <button type="button" className="btn btn--primary" onClick={() => sheet.current.close()}>
              Fermer
            </button>
          </>
        ) : (
          <form className="form" onSubmit={submit}>
            {photo && (
              <fieldset className="fieldset">
                <legend>Qu’est-ce qui pose problème ?</legend>
                <div className="manage">
                  <label className="switch">
                    <input type="radio" name="scope" checked={scope === 'photo'} onChange={() => setScope('photo')} />
                    <span>Cette photo</span>
                  </label>
                  <label className="switch">
                    <input type="radio" name="scope" checked={scope === 'resto'} onChange={() => setScope('resto')} />
                    <span>Ce resto</span>
                  </label>
                </div>
              </fieldset>
            )}
            <fieldset className="fieldset">
              <legend>Pourquoi ?</legend>
              <ul className="reasons">
                {REASONS.filter(([value]) => !(review || member || message || content) || REVIEW_REASONS.includes(value)).map(([value, label]) => (
                  <li key={value}>
                    <label className="switch">
                      <input type="radio" name="reason" value={value} checked={reason === value} onChange={() => setReason(value)} required />
                      <span>{label}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
            <div className="field">
              <label htmlFor="report-details">Un détail ? (facultatif)</label>
              <textarea id="report-details" rows={3} maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} />
            </div>
            {state.error && (
              <p className="alert" role="alert">
                {state.error}
              </p>
            )}
            <button className="btn btn--primary" disabled={!reason || state.status === 'sending'}>
              {state.status === 'sending' ? 'Envoi…' : 'Envoyer le signalement'}
            </button>
          </form>
        )}
    </Sheet>
  )
}

export default function ReportButton({ resto, photo, review, member, message, content, className = 'report-link', children = 'Signaler' }) {
  const { user } = useAuth()
  const location = useLocation()
  const [open, setOpen] = useState(false)

  if (!user) {
    return (
      <Link to="/connexion" state={{ from: location.pathname + location.search, notice: 'Connecte-toi pour signaler un contenu.' }} className={className}>
        {children}
      </Link>
    )
  }
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {children}
      </button>
      {open && <ReportDialog resto={resto} photo={photo} review={review} member={member} message={message} content={content} onClose={() => setOpen(false)} />}
    </>
  )
}