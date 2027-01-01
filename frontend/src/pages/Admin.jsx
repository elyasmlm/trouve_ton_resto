import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import CampaignQueue from '../components/CampaignQueue.jsx'
import FindQueue from '../components/FindQueue.jsx'
import SuggestionQueue from '../components/SuggestionQueue.jsx'
import { useAuth } from '../auth/useAuth.js'
import Loader from '../components/Loader.jsx'
import { diet } from '../utils/resto.js'
import { REASON_LABEL, TYPE_LABEL } from '../utils/reports.js'
import { formatSiret } from '../utils/siret.js'
import { WHY_LABELS } from '../utils/why.js'
import { ask } from '../utils/ask.js'

const REFUSAL_PRESETS = ['Adresse introuvable', 'Doublon d’un resto déjà présent', 'Ce n’est pas un restaurant', 'Informations insuffisantes', 'Contenu inapproprié']
const date = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })

function Empty({ children }) {
  return (
    <div className="state">
      <p>{children}</p>
    </div>
  )
}

// ---------- fiches de restos ----------
function RestoCard({ resto: r, refused, onDone }) {
  const [refusing, setRefusing] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const act = async (path, body) => {
    setBusy(true)
    setError('')
    try {
      await api.post(`/admin/restos/${r._id}/${path}`, body)
      onDone(r._id)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  const address = [r.location.street, [r.location.zip, r.location.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
  return (
    <article className="mod">
      <header>
        <h3>{r.name}</h3>
        <span className="tag">{date(r.created_at)}</span>
      </header>
      <p className="mod__line">{address}</p>
      <p className="mod__line mod__meta">
        par <b>{r.added_by?.username || 'inconnu'}</b>
        {r.cuisines?.length > 0 && ` · ${r.cuisines.map((c) => c.cuisine_name).join(', ')}`}
        {r.price_range && ` · ${r.price_range}`}
      </p>
      <p className="mod__line mod__meta">
        {[...diet(r), r.phone_numbers?.[0], r.website, r.geo ? 'Position GPS' : 'Sans position GPS'].filter(Boolean).join(' · ')}
      </p>
      {r.tags?.length > 0 && <p className="mod__line mod__meta">{r.tags.map((t) => `#${t}`).join(' ')}</p>}
      {r.photos?.length > 0 && (
        <ul className="mod__photos">
          {r.photos.map((p) => (
            <li key={p._id}>
              <a href={p.url} target="_blank" rel="noopener noreferrer">
                <img src={p.thumb || p.url} alt="" loading="lazy" />
              </a>
            </li>
          ))}
        </ul>
      )}
      {refused && r.rejection_reason && <p className="alert">Refusé : {r.rejection_reason}</p>}

      {refusing ? (
        <form
          className="mod__refuse"
          onSubmit={(e) => {
            e.preventDefault()
            act('reject', { reason })
          }}
        >
          <ul className="pills">
            {REFUSAL_PRESETS.map((p) => (
              <li key={p}>
                <button type="button" className="pill" aria-pressed={reason === p} onClick={() => setReason(p)}>
                  {p}
                </button>
              </li>
            ))}
          </ul>
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Motif du refus" aria-label="Motif du refus" required minLength={3} />
          <div className="mod__actions">
            <button className="btn btn--primary btn--small" disabled={busy || reason.trim().length < 3}>
              Confirmer le refus
            </button>
            <button type="button" className="btn btn--link" onClick={() => setRefusing(false)}>
              Annuler
            </button>
          </div>
        </form>
      ) : (
        <div className="mod__actions">
          {refused ? (
            <button type="button" className="btn btn--secondary btn--small" disabled={busy} onClick={() => act('restore')}>
              Remettre dans la file
            </button>
          ) : (
            <>
              <button type="button" className="btn btn--primary btn--small" disabled={busy} onClick={() => act('verify')}>
                Valider
              </button>
              <button type="button" className="btn btn--secondary btn--small" disabled={busy} onClick={() => setRefusing(true)}>
                Refuser…
              </button>
            </>
          )}
        </div>
      )}
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
    </article>
  )
}

function RestoQueue({ filter, onChange }) {
  const [state, setState] = useState({ status: 'loading', items: [], total: 0 })

  const load = useCallback(() => {
    setState((s) => ({ ...s, status: 'loading' }))
    api
      .get('/admin/restos', { params: { filter, limit: 20 } })
      .then((res) => setState({ status: 'ok', items: res.data.items, total: res.data.total }))
      .catch(() => setState((s) => ({ ...s, status: 'error' })))
  }, [filter])

  useEffect(() => {
    load()
  }, [load])

  const done = (id) => {
    if (state.items.length === 1 && state.total > 1) load() // la page est traitée : voici la suite
    setState((s) => ({ ...s, items: s.items.filter((r) => r._id !== id), total: s.total - 1 }))
    onChange()
  }

  if (state.status === 'loading' && !state.items.length) return <Loader />
  if (state.status === 'error')
    return (
      <div className="state">
        <p>Impossible de charger la liste.</p>
        <button type="button" className="btn btn--primary" onClick={load}>
          Réessayer
        </button>
      </div>
    )
  if (!state.items.length) return <Empty>{filter === 'rejected' ? 'Aucune fiche refusée.' : 'Rien à vérifier : tout est à jour.'}</Empty>
  return (
    <div className="mod__list">
      {state.items.map((r) => (
        <RestoCard key={r._id} resto={r} refused={filter === 'rejected'} onDone={done} />
      ))}
      {state.total > state.items.length && <p className="side__hint">Il en reste {state.total - state.items.length} après celles-ci.</p>}
    </div>
  )
}

// ---------- signalements ----------
function ReportItem({ item, onDone }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const c = item.content

  const resolve = async (action) => {
    if (action === 'remove' && !(await ask('Supprimer ce contenu ?', { text: 'On ne peut pas revenir en arrière.', action: 'Supprimer', danger: true }))) return
    setBusy(true)
    setError('')
    try {
      await api.post(`/admin/reports/${item.id}/resolve`, { action })
      onDone(item.id)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <article className="mod">
      <header>
        <h3>
          {TYPE_LABEL[item.type]} · {item.type === 'message' ? item.content?.user?.username || 'message supprimé' : item.type === 'user' ? item.content?.username || 'compte supprimé' : item.resto?.name || 'resto supprimé'}
        </h3>
        <span className="tag">
          {item.count} signalement{item.count > 1 ? 's' : ''}
        </span>
      </header>
      <p className="mod__line mod__meta">{item.reasons.map((r) => REASON_LABEL[r] || r).join(' · ')}</p>
      {item.type === 'photo' && c && (
        <a href={c.url} target="_blank" rel="noopener noreferrer" className="mod__preview">
          <img src={c.thumb || c.url} alt="Photo signalée" />
        </a>
      )}
      {item.type === 'review' && c && (
        <blockquote className="mod__quote">
          {'★'.repeat(Math.round(c.rating))} {c.comment || <i>(sans commentaire)</i>}
        </blockquote>
      )}
      {item.type === 'resto' && c && (
        <p className="mod__line">
          {c.name}, {c.location?.city} {c.status === 'rejected' && <b>(déjà refusé)</b>}
        </p>
      )}
      {item.type === 'user' && [c?.profile?.style?.avatar, c?.profile?.style?.banner].filter((i) => i?.thumb).map((i) => (
        <span className="mod__preview" key={i.thumb}><img src={i.thumb} alt="Image du profil signalé" /></span>
      ))}
      {['message', 'post', 'question', 'answer'].includes(item.type) && c && <blockquote className="mod__quote">{c.question && <><i>{c.question}</i><br /></>}{c.text}</blockquote>}
      {item.type === 'post' && c?.photo?.thumb && <span className="mod__preview"><img src={c.photo.thumb} alt="Photo de la publication signalée" /></span>}
      {item.type === 'user' && c && (
        <blockquote className="mod__quote">{[c.profile?.bio, c.profile?.city, ...(c.profile?.links || [])].filter(Boolean).join(' · ') || <i>(profil vide)</i>}</blockquote>
      )}
      {!c && <p className="side__hint">Ce contenu a déjà été supprimé.</p>}
      {item.details.map((d, i) => (
        <blockquote key={i} className="mod__quote">
          {d}
        </blockquote>
      ))}
      <p className="mod__line mod__meta">Signalé par {item.reporters.join(', ')}</p>
      <div className="mod__actions">
        {c && (
          <button type="button" className="btn btn--primary btn--small" disabled={busy} onClick={() => resolve('remove')}>
            {item.type === 'resto' ? 'Refuser la fiche' : item.type === 'user' ? 'Effacer le contenu du profil' : 'Supprimer'}
          </button>
        )}
        <button type="button" className="btn btn--secondary btn--small" disabled={busy} onClick={() => resolve('dismiss')}>
          {c ? 'Ignorer' : 'Classer'}
        </button>
      </div>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
    </article>
  )
}

function ReportQueue({ onChange }) {
  const [state, setState] = useState({ status: 'loading', items: [] })

  const load = useCallback(() => {
    setState((s) => ({ ...s, status: 'loading' }))
    api
      .get('/admin/reports')
      .then((res) => setState({ status: 'ok', items: res.data.items }))
      .catch(() => setState((s) => ({ ...s, status: 'error' })))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const done = (id) => {
    if (state.items.length === 1) load() // au-delà de cent, voici la suite
    setState((s) => ({ ...s, items: s.items.filter((i) => i.id !== id) }))
    onChange()
  }

  if (state.status === 'loading' && !state.items.length) return <Loader />
  if (state.status === 'error')
    return (
      <div className="state">
        <p>Impossible de charger les signalements.</p>
        <button type="button" className="btn btn--primary" onClick={load}>
          Réessayer
        </button>
      </div>
    )
  if (!state.items.length) return <Empty>Aucun signalement en attente.</Empty>
  return (
    <div className="mod__list">
      {state.items.map((item) => (
        <ReportItem key={item.id} item={item} onDone={done} />
      ))}
    </div>
  )
}

// ---------- demandes de rattachement des restaurateurs ----------
const CLAIM_REFUSALS = ['Impossible de vérifier que tu es du restaurant', 'Ce restaurant a déjà un responsable', 'Informations insuffisantes']

// Résultat de la comparaison automatique avec la base Sirene : ✓ concordant, ⚠ à vérifier à la main
function SireneChecks({ checks }) {
  if (!checks || checks.status === 'unavailable') {
    return <p className="alert">La base Sirene n’était pas joignable au moment de la demande : vérifie le SIRET à la main avec le lien ci-dessous.</p>
  }
  const rows = [
    [checks.company_name_match, 'Nom d’entreprise', `déclaré ≈ « ${checks.legal_name} »`, `ne correspond pas à « ${checks.legal_name} »`],
    [checks.zip_match && checks.street_match ? true : checks.zip_match ? 'partial' : false, 'Adresse', checks.address, `${checks.address} (autre que la fiche)`],
    [checks.restaurant_activity, 'Activité', `restauration (${checks.naf})`, `pas de la restauration (${checks.naf})`],
    [checks.resto_name_match, 'Nom du resto', 'proche du nom légal ou de l’enseigne', 'différent du nom légal et des enseignes (normal pour un groupe)'],
  ]
  return (
    <ul className="checks">
      {rows.map(([ok, label, good, bad]) => (
        <li key={label} className={ok === true ? 'is-ok' : 'is-warn'}>
          <span aria-hidden="true">{ok === true ? '✓' : '⚠'}</span> <b>{label}</b> · {ok === true ? good : ok === 'partial' ? `même code postal, rue différente (${checks.address})` : bad}
        </li>
      ))}
      {checks.directors?.length > 0 && <li className="is-info">Dirigeants : {checks.directors.slice(0, 4).join(', ')}</li>}
    </ul>
  )
}

function ClaimItem({ claim, onDone }) {
  const [refusing, setRefusing] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const r = claim.resto

  const act = async (path, body) => {
    setBusy(true)
    setError('')
    try {
      await api.post(`/admin/claims/${claim._id}/${path}`, body)
      onDone(claim._id)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <article className="mod">
      <header>
        <h3>{r?.name || 'resto supprimé'}</h3>
        <span className="tag">{date(claim.created_at)}</span>
      </header>
      <p className="mod__line">{[r?.location?.street, r?.location?.city].filter(Boolean).join(', ')}</p>
      <p className="mod__line mod__meta">
        Demandé par <b>{claim.user?.username}</b> ({claim.user?.mail})
        {r && !r.verified && ' · fiche non vérifiée'}
        {claim.owners > 0 && ` · ${claim.owners} compte${claim.owners > 1 ? 's' : ''} déjà rattaché${claim.owners > 1 ? 's' : ''}`}
      </p>
      <p className="mod__line">
        SIRET <b>{formatSiret(claim.siret)}</b> · entreprise déclarée : <b>{claim.company_name}</b>
      </p>
      <SireneChecks checks={claim.checks} />
      {claim.proof?.verified_at ? (
        <p className="checks is-ok" style={{ padding: '6px 10px', borderRadius: 8 }}>
          ✓ <b>Contact vérifié par code</b> · {claim.proof.channel === 'email' ? 'e-mail' : 'SMS'} <b>{claim.proof.challenge?.target || claim.proof.masked}</b>
          {claim.proof.source === 'known' ? ' (connu de l’appli)' : ' (saisi par le demandeur : à confirmer)'}
          {claim.proof.channel === 'email' && (claim.proof.same_domain ? ' · même domaine que le site du resto' : ' · domaine différent du site du resto')}
        </p>
      ) : (
        <p className="mod__line mod__meta">Aucune preuve par code pour l’instant.</p>
      )}
      <p className="mod__line mod__meta">
        {r && (
          <>
            <Link to={`/restos/${r._id}`} target="_blank" rel="noopener noreferrer">Voir la fiche</Link>
            {' · '}
          </>
        )}
        <a href={`https://annuaire-entreprises.data.gouv.fr/etablissement/${claim.siret}`} target="_blank" rel="noopener noreferrer">Voir sur l’Annuaire des entreprises</a>
      </p>
      {refusing ? (
        <form
          className="mod__refuse"
          onSubmit={(e) => {
            e.preventDefault()
            act('reject', { reason })
          }}
        >
          <ul className="pills">
            {CLAIM_REFUSALS.map((p) => (
              <li key={p}>
                <button type="button" className="pill" aria-pressed={reason === p} onClick={() => setReason(p)}>
                  {p}
                </button>
              </li>
            ))}
          </ul>
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Motif du refus" aria-label="Motif du refus" required minLength={3} />
          <div className="mod__actions">
            <button className="btn btn--primary btn--small" disabled={busy || reason.trim().length < 3}>
              Confirmer le refus
            </button>
            <button type="button" className="btn btn--link" onClick={() => setRefusing(false)}>
              Annuler
            </button>
          </div>
        </form>
      ) : (
        <div className="mod__actions">
          <button type="button" className="btn btn--primary btn--small" disabled={busy || !r} onClick={() => act('approve')}>
            Accepter et certifier
          </button>
          <button type="button" className="btn btn--secondary btn--small" disabled={busy} onClick={() => setRefusing(true)}>
            Refuser…
          </button>
        </div>
      )}
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
    </article>
  )
}

function ClaimQueue({ onChange }) {
  const [state, setState] = useState({ status: 'loading', items: [], total: 0 })

  const load = useCallback(() => {
    setState((s) => ({ ...s, status: 'loading' }))
    api
      .get('/admin/claims', { params: { limit: 20 } })
      .then((res) => setState({ status: 'ok', items: res.data.items, total: res.data.total }))
      .catch(() => setState((s) => ({ ...s, status: 'error' })))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const done = (id) => {
    if (state.items.length === 1 && state.total > 1) load()
    setState((s) => ({ ...s, items: s.items.filter((c) => c._id !== id), total: s.total - 1 }))
    onChange()
  }

  if (state.status === 'loading' && !state.items.length) return <Loader />
  if (state.status === 'error')
    return (
      <div className="state">
        <p>Impossible de charger les demandes.</p>
        <button type="button" className="btn btn--primary" onClick={load}>
          Réessayer
        </button>
      </div>
    )
  if (!state.items.length) return <Empty>Aucune demande de rattachement en attente.</Empty>
  return (
    <div className="mod__list">
      {state.items.map((c) => (
        <ClaimItem key={c._id} claim={c} onDone={done} />
      ))}
      {state.total > state.items.length && <p className="side__hint">Il en reste {state.total - state.items.length} après celles-ci.</p>}
    </div>
  )
}

// ---------- litiges d'usurpation ----------
function DisputeItem({ dispute: d, channels, onDone, onChanged }) {
  const [channel, setChannel] = useState('email')
  const [target, setTarget] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const r = d.resto
  const ch = d.challenge

  const run = async (call) => {
    setBusy(true)
    setError('')
    try {
      await call()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }
  const sendCode = (e) => {
    e.preventDefault()
    run(async () => {
      await api.post(`/admin/disputes/${d._id}/verification`, { channel, target: target.trim() })
      setTarget('')
      onChanged()
    })
  }
  const resolve = (outcome) =>
    run(async () => {
      await api.post(`/admin/disputes/${d._id}/resolve`, { outcome, note })
      onDone(d._id)
    })

  return (
    <article className="mod">
      <header>
        <h3>{r?.name || 'resto supprimé'}</h3>
        <span className="tag">{date(d.created_at)}</span>
      </header>
      <p className="mod__line">{[r?.location?.street, r?.location?.city].filter(Boolean).join(', ')}</p>
      <p className="mod__line mod__meta">
        Rattaché à : <b>{d.against.map((u) => `${u.username} (${u.mail})`).join(', ') || 'plus personne'}</b>
        {r?.siret && ` · SIRET de la fiche ${formatSiret(r.siret)}`}
      </p>
      <p className="mod__line">
        Signalé par <b>{d.challenger?.username}</b> ({d.challenger?.mail}) · SIRET <b>{formatSiret(d.siret)}</b>
        {d.same_siret_as_resto ? ' (identique à la fiche)' : ' (différent de la fiche)'} · entreprise : <b>{d.company_name}</b>
      </p>
      <blockquote className="mod__quote">{d.message}</blockquote>
      <SireneChecks checks={d.checks} />
      <p className="mod__line mod__meta">
        {r && <><Link to={`/restos/${r._id}`} target="_blank" rel="noopener noreferrer">Voir la fiche</Link>{' · '}</>}
        <a href={`https://annuaire-entreprises.data.gouv.fr/etablissement/${d.siret}`} target="_blank" rel="noopener noreferrer">SIRET du signalant</a>
        {r?.website && <>{' · '}<a href={r.website} target="_blank" rel="noopener noreferrer">Site du resto</a></>}
        {r?.phone_numbers?.[0] && ` · tél. de la fiche ${r.phone_numbers[0]}`}
      </p>

      {ch && (
        <p className={`checks ${d.status === 'verified' ? 'is-ok' : 'is-info'}`} style={{ padding: '6px 10px', borderRadius: 8 }}>
          Code envoyé à <b>{ch.target}</b> ({ch.channel === 'email' ? 'e-mail' : 'SMS'}).{' '}
          {d.status === 'verified'
            ? `✓ Le bon code a été saisi par ${d.verified_role === 'challenger' ? 'le signalant' : 'le compte rattaché'}.`
            : `En attente de saisie (${ch.attempts} mauvais essai${ch.attempts > 1 ? 's' : ''}).`}
        </p>
      )}

      {d.status !== 'verified' && (
        <form className="mod__refuse" onSubmit={sendCode}>
          <p className="side__hint">
            Trouve toi-même un contact fiable du restaurant (appelle le numéro public, consulte son site officiel) : ne reprends pas celui d’une des parties.
          </p>
          <div className="form-grid">
            <select value={channel} onChange={(e) => setChannel(e.target.value)} aria-label="Type de contact">
              <option value="email">E-mail</option>
              {channels.sms && <option value="sms">SMS</option>}
            </select>
            <input value={target} onChange={(e) => setTarget(e.target.value)} type={channel === 'email' ? 'email' : 'tel'} placeholder={channel === 'email' ? 'contact@restaurant.fr' : '06 12 34 56 78'} aria-label="Contact du restaurant" required />
          </div>
          <button className="btn btn--secondary btn--small" disabled={busy || !target.trim()}>
            {ch ? 'Renvoyer à ce contact' : 'Envoyer un code à ce contact'}
          </button>
        </form>
      )}

      <div className="mod__refuse">
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Motif de la décision (visible par les deux parties)" aria-label="Motif de la décision" />
        <div className="mod__actions">
          <button type="button" className="btn btn--primary btn--small" disabled={busy || note.trim().length < 3} onClick={() => resolve('transfer')}>
            Rattacher au signalant
          </button>
          <button type="button" className="btn btn--secondary btn--small" disabled={busy || note.trim().length < 3} onClick={() => resolve('keep')}>
            Garder le compte actuel
          </button>
        </div>
      </div>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
    </article>
  )
}

function DisputeQueue({ onChange }) {
  const [state, setState] = useState({ status: 'loading', items: [], total: 0 })
  const [channels, setChannels] = useState({ email: true, sms: false })

  const load = useCallback(() => {
    api
      .get('/admin/disputes', { params: { limit: 20 } })
      .then((res) => setState({ status: 'ok', items: res.data.items, total: res.data.total }))
      .catch(() => setState((s) => ({ ...s, status: 'error' })))
  }, [])

  useEffect(() => {
    load()
    api.get('/claims/channels').then((res) => setChannels(res.data)).catch(() => {})
  }, [load])

  const done = (id) => {
    if (state.items.length === 1 && state.total > 1) load()
    setState((s) => ({ ...s, items: s.items.filter((d) => d._id !== id), total: s.total - 1 }))
    onChange()
  }

  if (state.status === 'loading') return <Loader />
  if (state.status === 'error')
    return (
      <div className="state">
        <p>Impossible de charger les litiges.</p>
        <button type="button" className="btn btn--primary" onClick={load}>
          Réessayer
        </button>
      </div>
    )
  if (!state.items.length) return <Empty>Aucun litige en cours.</Empty>
  return (
    <div className="mod__list">
      {state.items.map((d) => (
        <DisputeItem key={d._id} dispute={d} channels={channels} onDone={done} onChanged={load} />
      ))}
      {state.total > state.items.length && <p className="side__hint">Il en reste {state.total - state.items.length} après ceux-ci.</p>}
    </div>
  )
}

// Le fil propose-t-il de bons restos ? Sur 30 jours, la part des restos montrés qui ont été ouverts, par raison affichée
function FeedQuality() {
  const [items, setItems] = useState(null)
  useEffect(() => {
    api.get('/admin/feed').then((res) => setItems(res.data.items)).catch(() => setItems([]))
  }, [])
  if (!items) return <Loader />
  if (!items.length) return <Empty>Pas encore de chiffres : ils arrivent quand des membres font défiler leur fil.</Empty>
  return (
    <table className="feedstats">
      <caption>Restos montrés dans le fil, 30 derniers jours</caption>
      <thead><tr><th scope="col">Pourquoi</th><th scope="col">Montrés</th><th scope="col">Ouverts</th><th scope="col">Part</th></tr></thead>
      <tbody>
        {items.map((r) => (
          <tr key={r.why}><th scope="row">{WHY_LABELS[r.why] || r.why}</th><td>{r.shown}</td><td>{r.opened}</td><td>{Math.round((r.opened / r.shown) * 100)} %</td></tr>
        ))}
      </tbody>
    </table>
  )
}

export default function Admin() {
  const { user } = useAuth()
  const [tab, setTab] = useState('pending')
  const [stats, setStats] = useState({ pending: 0, reports: 0, claims: 0, disputes: 0, suggestions: 0, campaigns: 0, finds: 0 })
  const isAdmin = user?.role === 'admin'

  const refreshStats = useCallback(() => {
    api.get('/admin/stats').then((res) => setStats(res.data)).catch(() => {})
  }, [])

  useEffect(() => {
    if (isAdmin) refreshStats()
  }, [isAdmin, refreshStats])

  if (!isAdmin) {
    return (
      <section className="soon wrap fade-in">
        <span className="tag">Accès réservé</span>
        <h1 style={{ fontSize: 'clamp(1.8rem, 6vw, 2.4rem)' }}>Cet espace est réservé à notre équipe</h1>
        <p>Il sert à vérifier les fiches et les signalements.</p>
        <Link to="/" className="btn btn--primary">
          Retour à l’accueil
        </Link>
      </section>
    )
  }

  const tabs = [
    ['pending', 'À vérifier', stats.pending],
    ['finds', 'Repérés', stats.finds],
    ['claims', 'Rattachements', stats.claims],
    ['disputes', 'Litiges', stats.disputes],
    ['suggestions', 'Corrections', stats.suggestions],
    ['reports', 'Signalements', stats.reports],
    ['rejected', 'Refusées', null],
    ['campaigns', 'Mises en avant', stats.campaigns],
    ['feed', 'Fil', null],
  ]
  return (
    <section className="wrap admin fade-in">
      <h1>Espace admin</h1>
      <div className="admin__tabs" role="tablist">
        {tabs.map(([key, label, count]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>
            {label}
            {count > 0 && <b className="admin__badge">{count}</b>}
          </button>
        ))}
      </div>
      {tab === 'campaigns' ? (
        <CampaignQueue onChange={refreshStats} />
      ) : tab === 'finds' ? (
        <FindQueue onChange={refreshStats} />
      ) : tab === 'feed' ? (
        <FeedQuality />
      ) : tab === 'suggestions' ? (
        <SuggestionQueue key="suggestions" all onChange={refreshStats} empty={<Empty>Aucune correction à vérifier.</Empty>} />
      ) : tab === 'reports' ? (
        <ReportQueue key="reports" onChange={refreshStats} />
      ) : tab === 'claims' ? (
        <ClaimQueue key="claims" onChange={refreshStats} />
      ) : tab === 'disputes' ? (
        <DisputeQueue key="disputes" onChange={refreshStats} />
      ) : (
        <RestoQueue key={tab} filter={tab} onChange={refreshStats} />
      )}
    </section>
  )
}
