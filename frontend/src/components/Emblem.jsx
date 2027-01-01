import { useId, useRef } from 'react'
import { Art } from './Medal.jsx'

// L'emblème du site : sa boussole en relief, montée dans le cadre doré à perles des badges d'or, avec leur ruban brique
const C = 160
const PEARLS = 16
const turn = (deg, r) => [C + Math.sin((deg * Math.PI) / 180) * r, C - Math.cos((deg * Math.PI) / 180) * r]
const ROSETTE = `M${Array.from({ length: 240 }, (_, i) => turn(i * 1.5, 150 + 7 * Math.cos((i * 1.5 * PEARLS * Math.PI) / 180)).map((n) => n.toFixed(1)).join(' ')).join('L')}Z`
const NEEDLE = 'M160 84L183 160L160 236L137 160Z'

const Layer = ({ z, children }) => <svg className="c3d__l" viewBox="0 0 320 320" style={{ '--z': `${z}px` }} aria-hidden="true">{children}</svg>

const Gold = () => {
  const id = useId()
  return (
    <>
      <defs><linearGradient id={id} x2="0" y2="1"><stop stopColor="#FFE79A" /><stop offset="1" stopColor="#C98A08" /></linearGradient></defs>
      <path d={ROSETTE} fill={`url(#${id})`} stroke="#9C6C05" strokeWidth="2.5" />
      {Array.from({ length: PEARLS }, (_, i) => turn((i * 360) / PEARLS, 146)).map(([x, y], i) => <circle key={i} cx={x} cy={y} r="4.6" fill="#FFF6CF" />)}
      <circle cx={C} cy={C - 2} r="135" fill="#9C6C05" opacity=".55" />
    </>
  )
}

const Ribbon = ({ children }) => (
  <g>
    <path d="M62 268H28l13 18-13 18h46zM258 268h34l-13 18 13 18h-46z" fill="#8C2A1B" />
    <rect x="52" y="256" width="216" height="46" rx="15" fill="#B23A26" />
    <path d="M70 265.5H250" stroke="#D8604A" strokeWidth="5" strokeLinecap="round" />
    <text x={C} y="290" fill="#FFF6E3" fontFamily="Rubik Variable, sans-serif" fontWeight="800" fontSize="25" letterSpacing="-.3" textAnchor="middle">{children}</text>
  </g>
)

/** La boussole : son aiguille suit `--needle`, le ruban porte `label`. Elle s'incline avec la souris. */
export default function Emblem({ label }) {
  const inner = useRef(null)
  const onMove = (e) => {
    if (e.pointerType === 'touch') return
    const r = e.currentTarget.getBoundingClientRect()
    inner.current.style.setProperty('--rx', `${((0.5 - (e.clientY - r.top) / r.height) * 26).toFixed(1)}deg`)
    inner.current.style.setProperty('--ry', `${(((e.clientX - r.left) / r.width - 0.5) * 30).toFixed(1)}deg`)
  }
  const onLeave = () => ['--rx', '--ry'].forEach((name) => inner.current.style.removeProperty(name))
  return (
    <div className="c3d-wrap" onPointerMove={onMove} onPointerLeave={onLeave}>
      <div ref={inner} className="c3d">
        <Layer z={-22}><path d={ROSETTE} fill="#432D25" opacity=".22" transform="translate(0 16)" /><path d={ROSETTE} fill="#6F4B02" transform="translate(0 9)" /></Layer>
        <Layer z={-11}><path d={ROSETTE} fill="#9C6C05" transform="translate(0 5)" /></Layer>
        <Layer z={0}><Gold /></Layer>
        <Layer z={6}>
          <circle cx={C} cy={C} r="132" fill="#5B4035" />
          <circle cx={C} cy={C} r="130" fill="none" stroke="#7A5646" strokeWidth="3" />
          <circle cx={C} cy={C} r="107" fill="#33201A" />
          <g fill="#FFE79A" fontFamily="Rubik Variable, sans-serif" fontWeight="800" fontSize="17" textAnchor="middle">
            <text x={C} y="46.5">N</text><text x="279.5" y="166">E</text><text x="40.5" y="166">O</text>
          </g>
          {[45, 135, 225, 315].map((deg) => <path key={deg} d="M160 34l4.5 6.5-4.5 6.5-4.5-6.5z" fill="#F4C94A" transform={`rotate(${deg} 160 160)`} />)}
        </Layer>
        <Layer z={8}>
          <circle cx={C} cy={C + 2} r="103" fill="#F4C94A" />
          <circle cx={C} cy={C - 14} r="84" fill="#F9DC7F" />
          <circle cx={C} cy={C} r="101" fill="none" stroke="#FFF6CF" strokeWidth="3" opacity=".8" />
          {Array.from({ length: 36 }, (_, i) => i * 10).map((deg) => <path key={deg} d={deg % 90 ? (deg % 30 ? 'M160 69v6' : 'M160 69v11') : 'M150 66h20l-10 21z'} fill="#5B4035" stroke="#5B4035" strokeWidth={deg % 90 ? 3 : 1} strokeLinecap="round" strokeLinejoin="round" transform={`rotate(${deg} 160 160)`} />)}
        </Layer>
        <Layer z={12}><path className="c3d__needle" d={NEEDLE} fill="#432D25" opacity=".24" /></Layer>
        <Layer z={26}>
          <g className="c3d__needle" strokeLinejoin="round">
            <path d="M160 84L137 160H160Z" fill="#D8492F" />
            <path d="M160 84L183 160H160Z" fill="#8C2A1B" />
            <path d="M160 236L137 160H160Z" fill="#FFFCF3" />
            <path d="M160 236L183 160H160Z" fill="#D9CEC8" />
          </g>
          <circle cx={C} cy={C + 2} r="14" fill="#9C6C05" />
          <circle cx={C} cy={C} r="14" fill="#F4C94A" />
          <circle cx="155.5" cy="155" r="4.5" fill="#FFF6CF" />
        </Layer>
        <Layer z={34}><Ribbon>{label}</Ribbon></Layer>
      </div>
    </div>
  )
}

/** Le plat avalé, devenu un grand badge d'or. */
export const Trophy = ({ dish, name }) => (
  <svg className="trophy" viewBox="0 0 320 320" aria-hidden="true">
    <path d={ROSETTE} fill="#9C6C05" transform="translate(0 10)" />
    <Gold />
    <circle cx={C} cy={C} r="132" fill="#5B4035" />
    <circle cx={C} cy={C} r="130" fill="none" stroke="#7A5646" strokeWidth="3" />
    <svg x="10" y="14" width="300" height="300" viewBox="0 0 256 256"><Art dish={dish} /></svg>
    <Ribbon>{name}</Ribbon>
  </svg>
)
