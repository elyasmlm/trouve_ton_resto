import { initialOf } from '../utils/members.js'
import { avatarUrl, frameOf } from '../utils/style.js'
import Picture from './Picture.jsx'

// Photo de profil (ou première lettre du pseudo), avec son cadre éventuel
export default function Avatar({ member, size = 40 }) {
  const url = avatarUrl(member)
  const frame = frameOf(member)
  const face = (
    <span className="ava" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      <Picture src={url} fallback={initialOf(member.username)} />
    </span>
  )
  return (
    <span className={frame ? `ava-frame ava-frame--${frame}` : 'ava-plain'} style={{ '--ring': `${Math.max(3, Math.round(size * 0.09))}px` }} aria-hidden="true">
      {face}
    </span>
  )
}
