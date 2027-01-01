import { useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import { ago, POST_LABEL, postDay } from '../utils/posts.js'
import { dishOf } from '../utils/dish.js'
import DishArt from './DishArt.jsx'
import PostForm from './PostForm.jsx'
import ReportButton from './ReportButton.jsx'
import { ask } from '../utils/ask.js'
import LongText from './LongText.jsx'
import Picture from './Picture.jsx'

function Like({ post }) {
  const { user } = useAuth()
  const [state, setState] = useState({ likes: post.likes, liked: post.liked })
  const [busy, setBusy] = useState(false)
  const label = `J’aime${state.likes ? ` (${state.likes})` : ''}`
  if (!user) return state.likes ? <span className="detail__muted">{label}</span> : null
  const toggle = async () => {
    setBusy(true)
    await api[state.liked ? 'delete' : 'put'](`/restos/${post.resto._id}/posts/${post._id}/like`).then((res) => setState(res.data)).catch(() => {})
    setBusy(false)
  }
  return <button type="button" className="pill review__useful" aria-pressed={state.liked} disabled={busy} onClick={toggle}>{label}</button>
}

// Une publication d'un resto. `showResto` : dans la page Communauté, on dit de qui elle vient.
export default function PostCard({ post, showResto = false, onChanged, onRemoved }) {
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  const when = postDay(post)
  const remove = async () => {
    if (!(await ask('Supprimer cette publication ?', { action: 'Supprimer', danger: true }))) return
    try {
      await api.delete(`/restos/${post.resto._id}/posts/${post._id}`)
      onRemoved(post._id)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <article className={`post ${post.over ? 'post--over' : ''}`}>
      {showResto && (
        <Link to={`/restos/${post.resto._id}?onglet=actus`} className="post__resto">
          <span><Picture src={post.resto.thumb} fallback={<DishArt kind={dishOf(post.resto)} />} /></span>
          <b>{post.resto.name}</b>
          <small>{post.resto.city}</small>
        </Link>
      )}
      <div className="post__head">
        <span className="tag">{POST_LABEL[post.type]}</span>
        {when && <b>{when}</b>}
        <time dateTime={post.created_at}>{ago(post.created_at)}</time>
      </div>
      {editing ? (
        <PostForm restoId={post.resto._id} post={post} onCancel={() => setEditing(false)} onSaved={(next) => { setEditing(false); onChanged(next) }} />
      ) : (
        <>
          <LongText>{post.text}</LongText>
          {post.photo && <Picture className="post__photo" src={post.photo.url} alt={`Photo publiée par ${post.resto.name}`} />}
          <div className="post__actions">
            <Like key={`${post._id}${post.liked}`} post={post} />
            {post.can_edit && onChanged ? (
              <>
                <button type="button" className="btn btn--link" onClick={() => setEditing(true)}>Modifier</button>
                <button type="button" className="btn btn--link" onClick={remove}>Supprimer</button>
              </>
            ) : (
              !post.can_edit && <ReportButton content={{ type: 'post', _id: post._id, title: 'Signaler cette publication', who: post.resto.name }} />
            )}
          </div>
        </>
      )}
      {error && <p className="alert" role="alert">{error}</p>}
    </article>
  )
}
