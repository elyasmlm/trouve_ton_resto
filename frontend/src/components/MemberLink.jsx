import { Link } from 'react-router-dom'
import { memberPath } from '../utils/members.js'
import Avatar from './Avatar.jsx'
import Showcase from './Showcase.jsx'

// Un membre : photo, pseudo et badges, avec un lien vers son profil
export default function MemberLink({ member, size = 34 }) {
  return (
    <span className="member-link">
      <Link to={memberPath(member.username)}>
        <Avatar member={member} size={size} /> <b>{member.username}</b>
      </Link>
      <Showcase badges={member.badges} size={26} />
    </span>
  )
}
