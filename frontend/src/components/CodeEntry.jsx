import { useId, useState } from 'react'

// Saisie d'un code à 6 chiffres reçu par e-mail ou SMS ; `onSubmit(code)` renvoie une promesse (rejetée en cas d'erreur)
export default function CodeEntry({ masked, attemptsLeft, onSubmit, onResend, label = 'Code reçu' }) {
  const id = useId()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [wrong, setWrong] = useState(0) // essais ratés depuis l'affichage : `attemptsLeft` date de l'envoi du code
  const left = attemptsLeft != null ? Math.max(0, attemptsLeft - wrong) : null

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await onSubmit(code.replace(/\s/g, ''))
    } catch (err) {
      setError(err.message)
      if (err.message === 'Code incorrect.') setWrong((n) => n + 1)
      setBusy(false)
    }
  }

  return (
    <form className="codeentry" onSubmit={submit}>
      <div className="field">
        <label htmlFor={id}>{label}</label>
        <input id={id} inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" required />
        <span className="field__hint">
          Envoyé à {masked}, valable 15 minutes{left != null ? ` · ${left} essai${left > 1 ? 's' : ''} restant${left > 1 ? 's' : ''}` : ''}.
        </span>
      </div>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <div className="mine__actions">
        <button className="btn btn--primary btn--small" disabled={busy || code.replace(/\s/g, '').length !== 6}>
          {busy ? 'Vérification…' : 'Valider le code'}
        </button>
        {onResend && (
          <button type="button" className="btn btn--link" onClick={onResend}>
            Renvoyer un code
          </button>
        )}
      </div>
    </form>
  )
}
