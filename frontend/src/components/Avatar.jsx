import { avatarUrl, frameOf } from '../utils/style.js'

// Photo de profil (ou première lettre du pseudo), avec son cadre éventuel
export default function Avatar({ member, size = 40 }) {
  const url = avatarUrl(member)
  const frame = frameOf(member)
  const face = (
    <span className="ava" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {url ? <img src={url} alt="" /> : member.username.charAt(0).toUpperCase()}
    </span>
  )
  return (
    <span className={frame ? `ava-frame ava-frame--${frame}` : 'ava-plain'} style={{ '--ring': `${Math.max(3, Math.round(size * 0.09))}px` }} aria-hidden="true">
      {face}
    </span>
  )
}
