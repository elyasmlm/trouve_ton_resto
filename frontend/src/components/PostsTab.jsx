import { useCallback, useEffect, useState } from 'react'
import api from '../api/client.js'
import Loader from './Loader.jsx'
import PostCard from './PostCard.jsx'
import PostForm from './PostForm.jsx'

// Onglet « Actus » d'une fiche : les publications du resto, et de quoi publier pour son restaurateur
export default function PostsTab({ resto, isOwner, onChange }) {
  const [state, setState] = useState({ status: 'loading', items: [], page: 1, pages: 1 })
  const [formKey, setFormKey] = useState(0) // un formulaire neuf après chaque publication

  const load = useCallback(async (page) => {
    try {
      const { data } = await api.get(`/restos/${resto._id}/posts`, { params: { page } })
      setState((s) => ({ status: 'ok', items: page === 1 ? data.items : [...s.items, ...data.items], page, pages: data.pages, reach: data.reach }))
    } catch {
      setState((s) => ({ ...s, status: 'error' }))
    }
  }, [resto._id])
  useEffect(() => {
    load(1)
  }, [load])

  const { status, items, page, pages, reach } = state
  const edit = (change) => setState((s) => ({ ...s, items: change(s.items) }))
  return (
    <section className="detail__sec" aria-labelledby="actus">
      <h2 id="actus">Actus</h2>
      {resto.community?.followers > 0 && <p className="detail__muted">{resto.community.followers} abonné{resto.community.followers > 1 ? 's' : ''}</p>}
      {isOwner && <PostForm key={formKey} restoId={resto._id} reach={reach} onSaved={(post) => { edit((list) => [post, ...list]); setFormKey((k) => k + 1); onChange() }} />}
      {status === 'loading' && <Loader kind="rows" />}
      {status === 'error' && <p className="alert">Impossible de charger les actus.</p>}
      {status === 'ok' && items.length === 0 && (
        <p className="detail__muted">
          {isOwner ? 'Raconte ton resto : un nouveau plat, un bon plan, une soirée.' : resto.has_owner ? 'Rien pour l’instant. Suis ce resto pour ne rien rater.' : 'Ce resto n’a pas encore de restaurateur sur l’appli : les actus arriveront avec lui.'}
        </p>
      )}
      <div className="posts">
        {items.map((p) => (
          <PostCard key={p._id} post={p} onChanged={(next) => edit((list) => list.map((x) => (x._id === next._id ? next : x)))} onRemoved={(id) => { edit((list) => list.filter((x) => x._id !== id)); onChange() }} />
        ))}
      </div>
      {status === 'ok' && page < pages && <button type="button" className="btn btn--secondary btn--small" onClick={() => load(page + 1)}>Voir plus</button>}
    </section>
  )
}
