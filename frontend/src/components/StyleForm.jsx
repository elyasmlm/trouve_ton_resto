import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client.js'
import { errorMessage } from '../api/errors.js'
import { useAuth } from '../auth/useAuth.js'
import { memberPath } from '../utils/members.js'
import { APP_THEMES, BANNERS, FRAMES, THEMES, accentOf, isPremium } from '../utils/style.js'
import { applyTheme, currentTheme } from '../utils/theme.js'
import Avatar from './Avatar.jsx'
import ImageInput from './ImageInput.jsx'
import { imageForm } from '../utils/upload.js'

const Lock = () => <small className="lock">Premium</small>

// Apparence du profil et de l'appli. Chaque choix est enregistré tout de suite, avec un aperçu en haut.
export default function StyleForm() {
  const { user, updateUser } = useAuth()
  const style = user.profile?.style || {}
  const premium = isPremium(user)
  const [appTheme, setAppTheme] = useState(currentTheme())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const run = async (call) => {
    setBusy(true)
    setError('')
    try {
      updateUser((await call()).data.user)
      return true
    } catch (err) {
      setError(errorMessage(err))
      return false
    } finally {
      setBusy(false)
    }
  }
  const save = (body) => run(() => api.patch('/users/me/style', body))
  const chooseApp = async (key) => {
    const before = appTheme
    setAppTheme(key)
    applyTheme(key)
    if (!(await save({ app_theme: key }))) {
      setAppTheme(before)
      applyTheme(before)
    }
  }

  // le nuancier envoie chaque couleur traversée : on n'enregistre que celle où l'on s'arrête
  const [color, setColor] = useState(style.color || '#c98a08')
  const pause = useRef(null)
  const pickColor = (value) => {
    setColor(value)
    clearTimeout(pause.current)
    pause.current = setTimeout(() => save({ theme: 'perso', color: value }), 600)
  }

  const accent = accentOf(style)
  return (
    <div className="form">
      <div className="member preview" style={accent && { '--accent': accent }} data-accent={accent ? '' : undefined}>
        <Banner style={style} />
        <div className="member__head">
          <Avatar member={user} size={72} />
          <div><b>{user.username}</b><Link to={memberPath(user.username)}>Voir mon profil</Link></div>
        </div>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}

      <fieldset className="fieldset" disabled={busy}>
        <legend>Photo</legend>
        <div className="manage">
          <ImageInput label={style.avatar?.url ? 'Changer de photo' : 'Ajouter une photo'} animated={premium} onPick={(file) => run(() => api.put('/users/me/avatar', imageForm(file)))} />
          {style.avatar?.url && <button type="button" className="btn btn--link" onClick={() => run(() => api.delete('/users/me/avatar'))}>Retirer</button>}
        </div>
        <p className="field__hint">{premium ? 'Les GIF animés sont acceptés.' : <>Photo animée : <Lock /></>}</p>
      </fieldset>

      <fieldset className="fieldset" disabled={busy}>
        <legend>Bannière</legend>
        <div className="swatches">
          {BANNERS.map(([key, label]) => (
            <button key={key} type="button" className={`swatch swatch--wide banner--${key}`} aria-pressed={style.banner?.preset === key} onClick={() => save({ banner: style.banner?.preset === key ? null : key })}><span>{label}</span></button>
          ))}
        </div>
        <div className="manage">
          <ImageInput label="Ma propre image" disabled={!premium} onPick={(file) => run(() => api.put('/users/me/banner', imageForm(file)))} />
          {!premium && <Lock />}
          {style.banner?.url && <button type="button" className="btn btn--link" onClick={() => save({ banner: null })}>Retirer l’image</button>}
        </div>
      </fieldset>

      <fieldset className="fieldset" disabled={busy}>
        <legend>Couleurs du profil</legend>
        <div className="swatches">
          {THEMES.map(([key, label, color, paid]) => (
            <button key={key} type="button" className="swatch" style={{ background: color }} disabled={paid && !premium} aria-pressed={(style.theme || 'bistrot') === key} onClick={() => save({ theme: key })}><span>{label}{paid && !premium && <Lock />}</span></button>
          ))}
          <label className="swatch swatch--pick" style={{ background: style.color || '#ffffff' }} data-on={style.theme === 'perso' || undefined}>
            <input type="color" value={color} disabled={!premium} onChange={(e) => pickColor(e.target.value)} />
            <span>Ma couleur{!premium && <Lock />}</span>
          </label>
        </div>
      </fieldset>

      <fieldset className="fieldset" disabled={busy}>
        <legend>Cadre de la photo {!premium && <Lock />}</legend>
        <div className="manage">
          {FRAMES.map(([key, label]) => (
            <button key={key} type="button" className="pill" disabled={!premium} aria-pressed={style.frame === key} onClick={() => save({ frame: style.frame === key ? null : key })}>{label}</button>
          ))}
        </div>
      </fieldset>

      <fieldset className="fieldset" disabled={busy}>
        <legend>Couleurs de l’appli</legend>
        <div className="manage">
          {APP_THEMES.map(([key, label, paid]) => (
            <button key={key} type="button" className="pill" disabled={paid && !premium} aria-pressed={appTheme === key} onClick={() => chooseApp(key)}>{label}{paid && !premium && <Lock />}</button>
          ))}
        </div>
      </fieldset>
      {!premium && <p className="field__hint">Le premium n’est pas encore ouvert. Il ne changera jamais l’ordre des avis ni le poids des notes.</p>}
    </div>
  )
}

export function Banner({ style }) {
  if (style?.banner?.url) return <div className="member__banner"><img src={style.banner.url} alt="" /></div>
  return <div className={`member__banner banner--${style?.banner?.preset || 'nappe'}`} />
}
