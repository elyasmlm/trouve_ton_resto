// La boussole du site, à plat : son aiguille montre la direction du resto (`bearing`, 0 = nord en haut)
export default function Dial({ bearing = 30, ...props }) {
  return (
    <svg viewBox="0 0 48 48" className="dial" style={{ '--b': `${bearing}deg` }} aria-hidden="true" {...props}>
      <circle cx="24" cy="24" r="22" fill="#5B4035" stroke="#432D25" strokeWidth="2" />
      <circle cx="24" cy="24" r="16.5" fill="#F4C94A" stroke="#432D25" strokeWidth="2" />
      <g className="dial__needle" strokeLinejoin="round">
        <path d="M24 10l4.2 14H24z" fill="#FFFCF3" />
        <path d="M24 10l-4.2 14H24z" fill="#E3D6BC" />
        <path d="M24 38l4.2-14H24z" fill="#432D25" />
        <path d="M24 38l-4.2-14H24z" fill="#7A5646" />
        <path d="M24 10l4.2 14L24 38l-4.2-14z" fill="none" stroke="#432D25" strokeWidth="1.8" />
      </g>
      <circle cx="24" cy="24" r="2.6" fill="#F4C94A" stroke="#432D25" strokeWidth="1.5" />
    </svg>
  )
}
