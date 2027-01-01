import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import { Field } from '../components/FormField.jsx'
import HoursEditor from '../components/HoursEditor.jsx'
import Loader from '../components/Loader.jsx'
import RestoFields from '../components/RestoFields.jsx'
import { canEditResto, DIETS } from '../utils/resto.js'
import { WEEK, asUrl, locate, tagList } from '../utils/restoForm.js'
import NotFound from './NotFound.jsx'

const emptyWeek = () => Object.fromEntries(WEEK.map(([key]) => [key, []]))
const cleanWeek = (weekly = {}) => Object.fromEntries(WEEK.map(([key]) => [key, (weekly[key] || []).map((s) => ({ open: s.open, close: s.close }))]))

function toForm(r) {
  const social = r.social_networks || {}
  return {
    name: r.name,
    street: r.location.street,
    zip: r.location.zip,
    city: r.location.city,
    state: r.location.state,
    country: r.location.country || 'FR',
    cuisines: (r.cuisines || []).map((c) => c._id),
    price: r.price_range || '',
    meals: r.meal_types || [],
    vegan: Boolean(r.vegan),
    halal: Boolean(r.halal_certificate),
    pescetarian: Boolean(r.pescetarian),
    phone: r.phone_numbers?.[0] || '',
    website: r.website || '',
    description: r.description || '',
    instagram: social.instagram || '',
    facebook: social.facebook || '',
    tags: (r.tags || []).join(', '),
  }
}

// Modification d'une fiche. Ceux qui en ont le droit publient directement ; les autres membres proposent une correction,
// validée ensuite par le restaurateur ou la modération.
export default function EditResto() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [state, setState] = useState({ status: 'loading', resto: null })
  const [form, setForm] = useState(null)
  const [cuisines, setCuisines] = useState([])
  const [week, setWeek] = useState(emptyWeek())
  const [hoursDirty, setHoursDirty] = useState(false)
  const [dietError, setDietError] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [waiting, setWaiting] = useState(null) // ma correction déjà en attente
  const [sent, setSent] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([api.get(`/restos/${id}`), api.get('/cuisines').catch(() => ({ data: { items: [] } }))])
      .then(([res, cu]) => {
        if (cancelled) return
        const r = res.data.resto
        setForm(toForm(r))
        setWeek({ ...emptyWeek(), ...cleanWeek(r.open_hours?.weekly) })
        setCuisines(cu.data.items)
        setState({ status: 'ok', resto: r })
        if (!canEditResto(user, r)) api.get(`/restos/${id}/suggestions/mine`).then((mine) => !cancelled && setWaiting(mine.data.suggestion)).catch(() => {})
      })
      .catch((err) => !cancelled && setState({ status: err.response?.status === 404 ? 'missing' : 'error', resto: null }))
    return () => {
      cancelled = true
    }
  }, [id, user])

  const set = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
    if (DIETS.some(([k]) => k === key)) setDietError(false)
  }

  const { status, resto: r } = state
  if (status === 'loading') return <Loader />
  if (status === 'missing') return <NotFound />
  if (status === 'error') return <p className="alert wrap">Impossible de charger ce resto. Réessaie dans un instant.</p>
  const suggest = !canEditResto(user, r)
  const dietChanged = form.vegan !== Boolean(r.vegan) || form.halal !== Boolean(r.halal_certificate) || form.pescetarian !== Boolean(r.pescetarian)

  const withdraw = async () => {
    setError('')
    try {
      await api.delete(`/suggestions/${waiting._id}`)
      setWaiting(null)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  if (sent || waiting) {
    return (
      <section className="wrap fade-in" style={{ maxWidth: 560 }}>
        <h1>{sent ? 'Merci !' : 'Correction en attente'}</h1>
        <p className="notice">
          {sent ? 'Ta correction est envoyée.' : `Tu as déjà proposé une correction pour ${r.name}.`}{' '}
          {r.has_owner ? 'Le restaurateur ou notre équipe va la vérifier' : 'Notre équipe va la vérifier'} avant qu’elle apparaisse. Tu seras prévenu.
        </p>
        {error && <p className="alert" role="alert">{error}</p>}
        <div className="prefs__actions">
          <Link to={`/restos/${r._id}`} className="btn btn--primary">Retour à la fiche</Link>
          {!sent && <button type="button" className="btn btn--link" onClick={withdraw}>Retirer ma correction</button>}
        </div>
      </section>
    )
  }

  const submit = async (e) => {
    e.preventDefault()
    if (!suggest && !DIETS.some(([k]) => form[k])) {
      setDietError(true)
      document.getElementById('diet')?.scrollIntoView({ block: 'center' })
      return
    }
    setBusy(true)
    setError('')
    try {
      const social = Object.fromEntries(
        Object.entries({ ...(r.social_networks || {}), instagram: asUrl(form.instagram), facebook: asUrl(form.facebook) }).filter(([, v]) => v),
      )
      const body = {
        name: form.name.trim(),
        location: { street: form.street.trim(), zip: form.zip.trim(), city: form.city.trim(), state: form.state.trim(), country: form.country },
        cuisines: form.cuisines,
        meal_types: form.meals,
        price_range: form.price,
        vegan: form.vegan,
        halal_certificate: form.halal,
        pescetarian: form.pescetarian,
        phone_numbers: [form.phone.trim(), ...(r.phone_numbers || []).slice(1)].filter(Boolean),
        website: form.website.trim() && (/^https?:\/\//i.test(form.website.trim()) ? form.website.trim() : `https://${form.website.trim()}`),
        social_networks: social,
        description: form.description.trim(),
        tags: tagList(form.tags),
      }
      const moved = ['street', 'zip', 'city'].some((k) => form[k].trim() !== r.location[k])
      if (moved) {
        const geo = await locate(api, form)
        if (geo) body.geo = geo
      }
      if (suggest) {
        const { geo, description: _description, social_networks: _social, ...changes } = body
        await api.post(`/restos/${r._id}/suggestions`, { changes: { ...changes, website: changes.website || '', ...(hoursDirty && { weekly: week }) }, geo, note: note.trim() || undefined })
        setSent(true)
        window.scrollTo(0, 0)
        return
      }
      await api.patch(`/restos/${r._id}`, body)
      if (hoursDirty) {
        await api.put(`/restos/${r._id}/open-hours`, { timezone: r.open_hours?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris', weekly: week })
      }
      navigate(`/restos/${r._id}`)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <section className="wrap fade-in">
      <div className="feed-head">
        <h1>{suggest ? `Corriger ${r.name}` : `Modifier ${r.name}`}</h1>
        {suggest && <p>Change ce qui est faux ou complète ce qui manque. Tout est vérifié avant d’être publié.</p>}
        {!suggest && r.verified && <p>Cette fiche est vérifiée : tes modifications sont publiées tout de suite.</p>}
      </div>
      <form data-guard className="form" onSubmit={submit}>
        <Field label="Nom du resto">{(fid) => <input id={fid} value={form.name} onChange={set('name')} required maxLength={120} autoComplete="off" />}</Field>

        <RestoFields form={form} set={set} setForm={setForm} cuisines={cuisines} dietError={dietError} suggest={suggest} />

        <fieldset className="fieldset">
          <legend>Horaires</legend>
          <HoursEditor
            value={week}
            onChange={(w) => {
              setWeek(w)
              setHoursDirty(true)
            }}
          />
        </fieldset>

        {suggest && (
          <Field label={dietChanged ? 'Comment le sais-tu ? (obligatoire pour le régime)' : 'Comment le sais-tu ? (facultatif)'} hint="Par exemple : vu sur place, écrit sur la carte, demandé au serveur…">
            {(fid) => <textarea id={fid} rows={2} maxLength={500} minLength={dietChanged ? 5 : undefined} required={dietChanged} value={note} onChange={(e) => setNote(e.target.value)} />}
          </Field>
        )}

        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        <div className="prefs__actions">
          <button className="btn btn--primary" disabled={busy}>
            {busy ? 'Envoi…' : suggest ? 'Proposer la correction' : 'Enregistrer'}
          </button>
          <Link to={`/restos/${r._id}`} className="btn btn--link">
            Annuler
          </Link>
        </div>
      </form>
    </section>
  )
}
