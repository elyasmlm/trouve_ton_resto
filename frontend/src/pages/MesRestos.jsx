import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import { BadgeCheckIcon } from '../components/Icons.jsx'
import ClaimProof from '../components/ClaimProof.jsx'
import CompanyFields from '../components/CompanyFields.jsx'
import DisputesSection from '../components/DisputesSection.jsx'
import SuggestionQueue from '../components/SuggestionQueue.jsx'
import Loader from '../components/Loader.jsx'
import { cleanSiret, isValidSiret } from '../utils/siret.js'

const where = (r) => [r.location?.street, r.location?.city].filter(Boolean).join(', ')

// Les restaurants d'un compte restaurateur : on cherche un resto déjà présent (plusieurs possibles), ou on crée le sien
export default function MesRestos() {
  const { user } = useAuth()
  const [params] = useSearchParams()
  const welcome = params.get('bienvenue') === '1'
  const [mine, setMine] = useState(null) // { restos, claims }
  const [q, setQ] = useState('')
  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [selected, setSelected] = useState({}) // id -> resto, conservé d'une recherche à l'autre
  const [proofs, setProofs] = useState({}) // id -> { siret, companyName } : la preuve demandée pour chaque resto choisi
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState('')

  const load = useCallback(async () => {
    try {
      setMine((await api.get('/claims/mine')).data)
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) {
      setResults([])
      setSearching(false)
      return
    }
    setSearching(true)
    let cancelled = false
    const timer = setTimeout(() => {
      api
        .get('/restos', { params: { q: term, limit: 8 } })
        .then((res) => !cancelled && setResults(res.data.items))
        .catch(() => !cancelled && setResults([]))
        .finally(() => !cancelled && setSearching(false))
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [q])

  if (user?.role !== 'restaurateur') {
    return (
      <section className="wrap fade-in">
        <h1>Mes restaurants</h1>
        <p className="alert">Cette page est réservée aux comptes restaurateur.</p>
      </section>
    )
  }
  if (!mine) return error ? <p className="alert wrap">{error}</p> : <Loader />

  const taken = new Set([...mine.restos.map((r) => r._id), ...mine.claims.filter((c) => c.status === 'pending').map((c) => c.resto._id)])
  const chosen = Object.values(selected)
  const ready = chosen.length > 0 && chosen.every((r) => isValidSiret(proofs[r._id]?.siret) && (proofs[r._id]?.companyName || '').trim().length >= 2)

  const toggle = (r) =>
    setSelected((s) => {
      const next = { ...s }
      if (next[r._id]) delete next[r._id]
      else next[r._id] = r
      return next
    })

  const send = async () => {
    setBusy(true)
    setError('')
    setSent('')
    const failed = []
    for (const r of chosen) {
      try {
        await api.post('/claims', { resto: r._id, siret: cleanSiret(proofs[r._id].siret), company_name: proofs[r._id].companyName.trim() })
      } catch (err) {
        failed.push(`${r.name} : ${errorMessage(err)}`)
      }
    }
    setSelected({})
    setProofs({})
    setBusy(false)
    await load()
    if (failed.length) setError(failed.join(' · '))
    if (failed.length < chosen.length) setSent('Demande envoyée. Ton SIRET est comparé à la base officielle Sirene, puis notre équipe vérifie que tu es bien de ce restaurant.')
  }

  const cancel = async (claim) => {
    setError('')
    try {
      await api.delete(`/claims/${claim._id}`)
      await load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <section className="wrap fade-in" style={{ maxWidth: 720 }}>
      <div className="feed-head">
        <span className="eyebrow">{welcome ? 'Bienvenue' : 'Espace restaurateur'}</span>
        <h1>{welcome ? 'Quels sont tes restaurants ?' : 'Mes restaurants'}</h1>
        <p>Cherche ton restaurant par son nom. Tu peux en choisir plusieurs si tu as une chaîne ou plusieurs adresses.</p>
      </div>

      {mine.restos.length > 0 && (
        <section className="detail__sec" aria-labelledby="mes-restos">
          <h2 id="mes-restos">Rattachés à ton compte</h2>
          <ul className="mine">
            {mine.restos.map((r) => (
              <li key={r._id}>
                <div>
                  <b>{r.name}</b> {r.verified && <BadgeCheckIcon className="badge" role="img" aria-label="Resto certifié" />}
                  <small>{where(r)}</small>
                  {r.status === 'rejected' && <small className="mine__refused">Fiche refusée, elle n’est plus affichée{r.rejection_reason && ` : ${r.rejection_reason}`}</small>}
                </div>
                <div className="mine__actions">
                  <Link to={`/restos/${r._id}`} className="btn btn--link">Voir</Link>
                  <Link to={`/restos/${r._id}?onglet=actus`} className="btn btn--primary btn--small">Publier</Link>
                  <Link to={`/restos/${r._id}?onglet=faq`} className="btn btn--secondary btn--small">{r.questions ? `${r.questions} question${r.questions > 1 ? 's' : ''} en attente` : 'FAQ'}</Link>
                  <Link to={`/mes-restos/${r._id}/statistiques`} className="btn btn--secondary btn--small">Stats et conseils</Link>
                  <Link to={`/mes-restos/${r._id}/mise-en-avant`} className="btn btn--secondary btn--small">Mettre en avant</Link>
                  <Link to={`/restos/${r._id}/modifier`} className="btn btn--secondary btn--small">Modifier</Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {mine.restos.length > 0 && (
        <SuggestionQueue>
          <h2 id="corrections">Corrections proposées par des membres</h2>
          <p>Accepte ce qui est juste : la fiche est mise à jour tout de suite. Sans réponse de ta part sous 14 jours, notre équipe s’en occupe.</p>
        </SuggestionQueue>
      )}

      {mine.claims.length > 0 && (
        <section className="detail__sec" aria-labelledby="mes-demandes">
          <h2 id="mes-demandes">Tes demandes</h2>
          <ul className="mine">
            {mine.claims.map((c) => (
              <li key={c._id}>
                <div>
                  <b>{c.resto.name}</b>
                  <small>{where(c.resto)}</small>
                  {c.status === 'rejected' && <small className="mine__refused">Refusée : {c.rejection_reason}</small>}
                </div>
                {c.status === 'pending' ? (
                  <div className="mine__actions">
                    <span className="tag">En attente</span>
                    <button type="button" className="btn btn--link" onClick={() => cancel(c)}>Annuler</button>
                  </div>
                ) : (
                  <div className="mine__actions">
                    <span className="tag">Refusée</span>
                    {!selected[c.resto._id] && (
                      <button type="button" className="btn btn--link" onClick={() => toggle(c.resto)}>
                        Refaire ma demande
                      </button>
                    )}
                  </div>
                )}
                {c.status === 'pending' && (
                  <div className="mine__proof">
                    <ClaimProof claim={c} onChanged={load} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <DisputesSection />

      <section className="detail__sec" aria-labelledby="ajout">
        <h2 id="ajout">{mine.restos.length || mine.claims.length ? 'Ajouter un autre restaurant' : 'Trouve ton restaurant'}</h2>
        <div className="field">
          <label htmlFor="resto-q">Nom du restaurant</label>
          <input id="resto-q" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" placeholder="ex. Chez Marcel" />
        </div>

        {searching && <p className="detail__muted">Recherche…</p>}
        {!searching && q.trim().length >= 2 && results.length === 0 && <p className="detail__muted">Aucun restaurant trouvé avec ce nom.</p>}
        <ul className="mine">
          {results.map((r) => {
            const done = taken.has(r._id)
            return (
              <li key={r._id}>
                <div>
                  <b>{r.name}</b>
                  <small>{where(r)}</small>
                </div>
                {done ? (
                  <span className="tag">{mine.restos.some((m) => m._id === r._id) ? 'À toi' : 'En attente'}</span>
                ) : (
                  <button type="button" className="pill" aria-pressed={Boolean(selected[r._id])} onClick={() => toggle(r)}>
                    {selected[r._id] ? '✓ Sélectionné' : 'C’est le mien'}
                  </button>
                )}
              </li>
            )
          })}
        </ul>

        {chosen.length > 0 && (
          <form
            className="mine__send"
            onSubmit={(e) => {
              e.preventDefault()
              send()
            }}
          >
            <p>
              Pour prouver que {chosen.length > 1 ? 'ces restaurants sont les tiens' : 'ce restaurant est le tien'}, renseigne le SIRET de chaque établissement.
            </p>
            {chosen.map((r) => (
              <fieldset className="fieldset" key={r._id}>
                <legend>{r.name}</legend>
                <CompanyFields
                  siret={proofs[r._id]?.siret || ''}
                  companyName={proofs[r._id]?.companyName || ''}
                  onChange={(patch) => setProofs((p) => ({ ...p, [r._id]: { siret: '', companyName: '', ...p[r._id], ...patch } }))}
                />
                <button type="button" className="btn btn--link" onClick={() => toggle(r)}>
                  Retirer de la sélection
                </button>
              </fieldset>
            ))}
            <button className="btn btn--primary" disabled={busy || !ready}>
              {busy ? 'Envoi…' : `Envoyer ${chosen.length > 1 ? 'mes demandes' : 'ma demande'}`}
            </button>
          </form>
        )}

        <p className="mine__create">
          Ton restaurant n’est pas dans la liste ?{' '}
          <Link to="/ajouter?mon-resto=1" state={{ back: '/mes-restos' }}>Crée-le toi-même</Link>
        </p>
      </section>

      {sent && <p className="notice notice--soft" role="status">{sent}</p>}
      {error && <p className="alert" role="alert">{error}</p>}

      <div className="prefs__actions">
        <Link to="/compte" className="btn btn--secondary">{welcome ? 'Terminer' : 'Retour à mon compte'}</Link>
      </div>
    </section>
  )
}
