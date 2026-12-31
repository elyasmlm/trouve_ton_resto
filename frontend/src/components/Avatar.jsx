// Photo de profil, ou première lettre du pseudo
export default function Avatar({ member, size = 40 }) {
  return (
    <span className="ava" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">
      {member.username.charAt(0).toUpperCase()}
    </span>
  )
}
