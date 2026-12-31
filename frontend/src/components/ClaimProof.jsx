import { useState } from 'react'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import CodeEntry from './CodeEntry.jsx'

const CHANNEL = { email: 'e-mail', sms: 'SMS' }

// Preuve par code d'une demande de rattachement : on envoie un code à un contact du restaurant et on vérifie qu'il est bien saisi
export default function ClaimProof({ claim, onChanged }) {
  const [stage, setStage] = useState('idle') // idle | choose | code
  const [options, setOptions] = useState(null) // { contacts, channels }
  const [pick, setPick] = useState('other') // index d'un contact connu, ou « other »
  const [channel, setChannel] = useState('email')
  const [target, setTarget] = useState('')
  const [challenge, setChallenge] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (claim.proof?.verified_at) {
    return (
      <p className="proof proof--ok">
        ✓ Contact vérifié par code ({CHANNEL[claim.proof.channel]} {claim.proof.masked}). Notre équipe va examiner ta demande.
      </p>
    )
  }

  const open = async () => {
    setError('')
    try {
      const [contacts, channels] = await Promise.all([api.get(`/claims/${claim._id}/contacts`), api.get('/claims/channels')])
      setOptions({ contacts: contacts.data.items, channels: channels.data })
      setPick(contacts.data.items.length ? '0' : 'other')
      setStage('choose')
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const send = async (e) => {
    e?.preventDefault()
    setBusy(true)
    setError('')
    try {
      const known = pick !== 'other' ? options.contacts[Number(pick)] : null
      const body = known ? { channel: known.channel, index: known.index } : { channel, target: target.trim() }
      setChallenge((await api.post(`/claims/${claim._id}/verification`, body)).data.challenge)
      setStage('code')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const confirm = async (code) => {
    try {
      await api.post(`/claims/${claim._id}/verification/confirm`, { code })
      onChanged()
    } catch (err) {
      throw new Error(errorMessage(err))
    }
  }

  if (stage === 'idle') {
    return (
      <div className="proof">
        <p>Accélère la validation : prouve que tu contrôles un contact du restaurant avec un code.</p>
        <button type="button" className="btn btn--secondary btn--small" onClick={open}>
          Prouver avec un code
        </button>
        {error && <p className="alert" role="alert">{error}</p>}
      </div>
    )
  }

  if (stage === 'code') {
    return (
      <div className="proof">
        <CodeEntry masked={challenge.masked} attemptsLeft={challenge.attempts_left} onSubmit={confirm} onResend={() => setStage('choose')} />
      </div>
    )
  }

  return (
    <form className="proof" onSubmit={send}>
      <fieldset className="fieldset">
        <legend>À quel contact envoyer le code ?</legend>
        {options.contacts.map((c, i) => (
          <label className="switch" key={c.index}>
            <input type="radio" name={`pick-${claim._id}`} checked={pick === String(i)} onChange={() => setPick(String(i))} />
            <span>
              {CHANNEL[c.channel]} {c.masked} <small>({c.from})</small>
            </span>
          </label>
        ))}
        <label className="switch">
          <input type="radio" name={`pick-${claim._id}`} checked={pick === 'other'} onChange={() => setPick('other')} />
          <span>{options.contacts.length ? 'Un autre contact du restaurant' : 'L’e-mail ou le numéro du restaurant'}</span>
        </label>
        {pick === 'other' && (
          <div className="form-grid">
            <div className="field">
              <label htmlFor={`ch-${claim._id}`}>Type</label>
              <select id={`ch-${claim._id}`} value={channel} onChange={(e) => setChannel(e.target.value)}>
                <option value="email">E-mail</option>
                {options.channels.sms && <option value="sms">SMS</option>}
              </select>
            </div>
            <div className="field">
              <label htmlFor={`tg-${claim._id}`}>{channel === 'email' ? 'Adresse e-mail' : 'Numéro de téléphone'}</label>
              <input id={`tg-${claim._id}`} value={target} onChange={(e) => setTarget(e.target.value)} type={channel === 'email' ? 'email' : 'tel'} required />
            </div>
          </div>
        )}
      </fieldset>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="mine__actions">
        <button className="btn btn--primary btn--small" disabled={busy}>{busy ? 'Envoi…' : 'Envoyer le code'}</button>
        <button type="button" className="btn btn--link" onClick={() => setStage('idle')}>Annuler</button>
      </div>
    </form>
  )
}
