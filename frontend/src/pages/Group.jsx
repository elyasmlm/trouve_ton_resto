import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import Chat from '../components/Chat.jsx'
import GroupMembers from '../components/GroupMembers.jsx'
import Loader from '../components/Loader.jsx'
import Outing from '../components/Outing.jsx'
import { useGroup } from '../hooks/useGroup.js'
import { useMediaQuery } from '../hooks/useMediaQuery.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { useActive } from '../screens/ScreenContext.js'
import NotFound from './NotFound.jsx'

function NewOuting({ groupId, onCreated, start }) {
  const [open, setOpen] = useState(start)
  const [title, setTitle] = useState('')
  const [when, setWhen] = useState('')
  const [error, setError] = useState('')
  if (!open) return <button type="button" className="btn btn--primary" onClick={() => setOpen(true)}>Lancer une sortie</button>
  const submit = async (e) => {
    e.preventDefault()
    setError('')
    try {
      onCreated((await api.post(`/groups/${groupId}/outings`, { title: title.trim(), ...(when && { when: new Date(when).toISOString() }) })).data.outing)
      setOpen(false)
      setTitle('')
      setWhen('')
    } catch (err) {
      setError(errorMessage(err))
    }
  }
  return (
    <form className="form outing" onSubmit={submit}>
      <div className="field"><label htmlFor="o-title">Pour quoi ? (facultatif)</label><input id="o-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} placeholder="Ex. Anniversaire de Sam" /></div>
      <div className="field"><label htmlFor="o-when">Quand ? (facultatif)</label><input id="o-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /><span className="field__hint">On vous dira quels restos sont ouverts à cette heure-là.</span></div>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="manage"><button className="btn btn--primary btn--small">Lancer</button><button type="button" className="btn btn--link" onClick={() => setOpen(false)}>Annuler</button></div>
    </form>
  )
}

export default function Group() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const wide = useMediaQuery('(min-width: 900px)')
  const active = useActive()
  const [tab, setTab] = useState('sorties')
  const [settings, setSettings] = useState(false)
  const { status, data, error, reload, addMessage, setOuting, loadOlder } = useGroup(id, () => navigate('/groupes', { replace: true }))
  usePageTitle(data ? data.group.name : status === 'missing' ? 'Page introuvable' : undefined)

  // point sur l'onglet Discussion quand un message arrive pendant qu'on regarde les sorties
  const chatShown = wide || tab === 'chat'
  const last = data?.messages.filter((m) => m.user).at(-1)
  const seen = useRef(undefined)
  const [fresh, setFresh] = useState(false)
  useEffect(() => {
    if (!data) return
    if (seen.current === undefined || chatShown) seen.current = last?._id || null
    setFresh(!chatShown && Boolean(last) && last._id !== seen.current && last.user !== user._id)
  }, [data, last, chatShown, user._id])

  if (status === 'loading') return <Loader />
  if (status === 'missing') return <NotFound />
  if (status === 'error') return <p className="alert wrap">{error}</p>

  const { group, outings, messages, more } = data
  const open = outings.filter((o) => o.status === 'open')
  const past = outings.filter((o) => o.status === 'decided')
  return (
    <section className="wrap fade-in group">
      <Link to="/groupes" className="back">← Mes groupes</Link>
      <div className="group__head">
        <h1>{group.name}</h1>
        <button type="button" className="btn btn--secondary btn--small" aria-expanded={settings} onClick={() => setSettings((s) => !s)}>{group.members.length} membre{group.members.length > 1 ? 's' : ''}</button>
      </div>
      {settings && <GroupMembers key={group.name} group={group} me={user} onChange={reload} />}
      {!wide && (
        <div className="authtabs" role="tablist" aria-label="Groupe">
          <button type="button" role="tab" aria-selected={tab === 'sorties'} onClick={() => setTab('sorties')}>Sorties</button>
          <button type="button" role="tab" aria-selected={tab === 'chat'} onClick={() => setTab('chat')}>Discussion{fresh && <span className="dot" aria-label=", nouveaux messages" />}</button>
        </div>
      )}
      <div className="group__body">
        {(wide || tab === 'sorties') && (
          <div className="outings">
            <NewOuting start={params.has('sortie')} groupId={group._id} onCreated={setOuting} />
            {outings.length === 0 && <p className="detail__muted">{group.members.length === 1 ? 'Invite tes amis, puis lancez votre première sortie.' : 'Pas encore de sortie.'}</p>}
            {open.map((o) => <Outing key={o._id} group={group} outing={o} me={user} onChange={setOuting} onDeleted={reload} />)}
            {past.length > 0 && <h2>Déjà décidées</h2>}
            {past.map((o) => <Outing key={o._id} group={group} outing={o} me={user} onChange={setOuting} onDeleted={reload} />)}
          </div>
        )}
        {chatShown && <Chat group={group} me={user} messages={messages} more={more} visible={active} onSent={addMessage} onOlder={loadOlder} />}
      </div>
    </section>
  )
}
