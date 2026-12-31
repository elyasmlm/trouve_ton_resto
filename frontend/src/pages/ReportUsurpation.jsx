import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import CompanyFields from '../components/CompanyFields.jsx'
import { Field } from '../components/FormField.jsx'
import Loader from '../components/Loader.jsx'
import { cleanSiret, isValidSiret } from '../utils/siret.js'
import NotFound from './NotFound.jsx'

// Un restaurateur signale qu'un resto est rattaché à un autre compte alors qu'il est le sien
export default function ReportUsurpation() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [state, setState] = useState({ status: 'loading', resto: null })
  const [proof, setProof] = useState({ siret: '', companyName: '' })
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api
      .get(`/restos/${id}`)
      .then((res) => setState({ status: 'ok', resto: res.data.resto }))
      .catch((err) => setState({ status: err.response?.status === 404 ? 'missing' : 'error', resto: null }))
  }, [id])

  const { status, resto: r } = state
  if (status === 'loading') return <Loader />
  if (status === 'missing') return <NotFound />
  if (status === 'error') return <p className="alert wrap">Impossible de charger ce resto. Réessaie dans un instant.</p>
  if (user.role !== 'restaurateur' || !r.has_owner || (user.restos || []).includes(r._id)) {
    return (
      <section className="wrap fade-in">
        <h1>Signaler une usurpation</h1>
        <p className="alert">
          {user.role !== 'restaurateur' ? 'Cette démarche est réservée aux comptes restaurateur.' : (user.restos || []).includes(r._id) ? 'Ce resto est déjà rattaché à ton compte.' : 'Aucun compte n’est rattaché à ce resto : fais plutôt une demande de rattachement depuis « Mes restaurants ».'}
        </p>
        <Link to={`/restos/${r._id}`} className="btn btn--secondary">Retour à la fiche</Link>
      </section>
    )
  }

  const submit = async (e) => {
    e.preventDefault()
    if (!isValidSiret(proof.siret)) return setError('Renseigne un SIRET valide (14 chiffres).')
    setBusy(true)
    setError('')
    try {
      await api.post('/disputes', { resto: r._id, siret: cleanSiret(proof.siret), company_name: proof.companyName.trim(), message: message.trim() })
      navigate('/mes-restos')
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <section className="wrap fade-in" style={{ maxWidth: 640 }}>
      <div className="feed-head">
        <span className="eyebrow">Usurpation</span>
        <h1>« {r.name} » est mon restaurant</h1>
        <p>
          Ce restaurant est rattaché à un autre compte. Si c’est une erreur ou une usurpation, explique-nous pourquoi : notre équipe vérifiera en envoyant un code au contact du restaurant, que seul le vrai responsable peut recevoir.
        </p>
      </div>
      <form className="form" onSubmit={submit}>
        <CompanyFields siret={proof.siret} companyName={proof.companyName} onChange={(patch) => setProof((p) => ({ ...p, ...patch }))} />
        <Field label="Ce qui s’est passé" hint="10 caractères minimum. Le compte concerné ne verra pas ton message.">
          {(fid) => <textarea id={fid} rows={5} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} required minLength={10} />}
        </Field>
        {error && <p className="alert" role="alert">{error}</p>}
        <div className="prefs__actions">
          <button className="btn btn--primary" disabled={busy}>{busy ? 'Envoi…' : 'Envoyer le signalement'}</button>
          <Link to={`/restos/${r._id}`} className="btn btn--link">Annuler</Link>
        </div>
      </form>
    </section>
  )
}
