// Dessins de plats, dans le trait de la boussole : pour les restos qui n'ont pas encore de photo
const INK = '#432D25'
const line = { fill: 'none', stroke: INK, strokeWidth: 5, strokeLinecap: 'round', strokeLinejoin: 'round' }
const shape = { stroke: INK, strokeWidth: 5, strokeLinejoin: 'round', strokeLinecap: 'round' }

const Steam = ({ y = 0 }) => <path d={`M78 ${46 + y}c-7-9 7-14 0-24M100 ${42 + y}c-7-9 7-14 0-24M122 ${46 + y}c-7-9 7-14 0-24`} {...line} opacity="0.55" />
const Bowl = ({ fill, band }) => (
  <>
    <path d="M28 100h144c0 42-28 70-72 70s-72-28-72-70z" fill={fill} {...shape} />
    <path d="M37 126c30 10 96 10 126 0" {...line} stroke={band} strokeWidth="8" />
    <path d="M28 100h144c0 42-28 70-72 70s-72-28-72-70z" {...line} />
  </>
)

const DISHES = {
  plate: (
    <>
      <circle cx="100" cy="100" r="64" fill="#FFFCF3" {...shape} />
      <circle cx="100" cy="100" r="42" fill="#F4C94A" {...shape} />
      <path d="M82 104c8 12 28 12 36 0M88 88h.1M112 88h.1" {...line} strokeWidth="7" />
      <path d="M20 52v34M10 52v16a10 10 0 0 0 20 0V52M20 86v62M182 148V52c-14 8-16 40-4 54h4" {...line} />
    </>
  ),
  pizza: (
    <>
      <path d="M100 182 42 66c30-20 86-20 116 0z" fill="#F4C94A" {...shape} />
      <path d="M36 70c-8-10-2-20 8-26 36-18 76-18 112 0 10 6 16 16 8 26-34-22-94-22-128 0z" fill="#C98A08" {...shape} />
      <circle cx="82" cy="92" r="11" fill="#E0704A" {...shape} />
      <circle cx="116" cy="104" r="11" fill="#E0704A" {...shape} />
      <circle cx="98" cy="138" r="9" fill="#E0704A" {...shape} />
      <path d="M108 78c8-6 16-4 20 2-6 6-14 6-20-2zM82 118c6-6 12-6 16-2-4 6-10 8-16 2z" fill="#6FA35B" {...shape} strokeWidth="3.5" />
    </>
  ),
  burger: (
    <>
      <path d="M34 92c0-34 28-52 66-52s66 18 66 52z" fill="#E9A93A" {...shape} />
      <path d="M72 62h.1M98 54h.1M124 62h.1M86 76h.1M114 76h.1" {...line} stroke="#FFF3C4" strokeWidth="7" />
      <path d="M30 94c10 14 20 14 28 2 10 14 22 14 30 0 10 14 22 14 30 0 8 14 20 12 26 0 8 10 18 10 26-2v14H30z" fill="#7FB069" {...shape} />
      <path d="M36 110h128l-22 16-20-14z" fill="#F4C94A" {...shape} />
      <rect x="32" y="112" width="136" height="20" rx="10" fill="#7A5646" {...shape} />
      <path d="M36 134h128v10c0 12-8 18-20 18H56c-12 0-20-6-20-18z" fill="#E9A93A" {...shape} />
    </>
  ),
  noodles: (
    <>
      <Steam />
      <path d="M42 100c0-26 26-36 58-36s58 10 58 36z" fill="#F9DC7F" {...shape} />
      <path d="M58 98c0-16 14-20 14-6M82 98c0-22 18-22 18-4M108 98c0-20 18-20 18-2" {...line} stroke="#C98A08" />
      <circle cx="132" cy="84" r="13" fill="#FFFCF3" {...shape} />
      <circle cx="132" cy="84" r="5" fill="#F4C94A" />
      <path d="m150 74 34-46M162 80l30-40" {...line} stroke="#7A5646" strokeWidth="7" />
      <Bowl fill="#E0704A" band="#FFF3C4" />
    </>
  ),
  tajine: (
    <>
      <path d="M100 34c-6 34-38 46-54 80h108c-16-34-48-46-54-80z" fill="#E0704A" {...shape} />
      <circle cx="100" cy="32" r="11" fill="#F4C94A" {...shape} />
      <path d="M62 100l12-12 12 12 14-12 14 12 12-12 12 12" {...line} stroke="#FFF3C4" />
      <path d="M22 116h156c-4 28-30 44-78 44s-74-16-78-44z" fill="#C9562F" {...shape} />
      <path d="M44 138h112" {...line} stroke="#F4C94A" strokeDasharray="1 14" strokeWidth="8" />
    </>
  ),
  wrap: (
    <>
      <path d="M66 74c-2-22 12-34 24-28 6-16 30-14 32 2 16-4 26 12 16 28z" fill="#7FB069" {...shape} />
      <circle cx="86" cy="66" r="11" fill="#E0704A" {...shape} />
      <circle cx="118" cy="62" r="10" fill="#7A5646" {...shape} />
      <path d="M54 72c30-10 64-10 92 0l-24 100c-2 8-42 8-44 0z" fill="#F9DC7F" {...shape} />
      <path d="M62 108c28 14 54 10 76-4l-16 68c-2 8-42 8-44 0z" fill="#FFFCF3" {...shape} />
      <path d="M78 132l12 10M82 152l34-26M104 160l18-14" {...line} stroke="#E0704A" />
    </>
  ),
  curry: (
    <>
      <Steam />
      <path d="M42 100c4-22 28-32 58-32s54 10 58 32z" fill="#E9A93A" {...shape} />
      <circle cx="78" cy="88" r="9" fill="#C9562F" {...shape} />
      <circle cx="122" cy="86" r="9" fill="#C9562F" {...shape} />
      <path d="M92 84c6-12 18-12 20-4-4 10-14 12-20 4z" fill="#6FA35B" {...shape} strokeWidth="3.5" />
      <Bowl fill="#F4C94A" band="#5B4035" />
    </>
  ),
  sushi: (
    <>
      <path d="M18 146h164v10H18z" fill="#7A5646" {...shape} />
      <path d="M40 156v12M160 156v12" {...line} />
      <path d="M30 122c0-14 10-20 24-20h30c14 0 24 6 24 20s-6 22-16 22H46c-10 0-16-8-16-22z" fill="#FFFCF3" {...shape} />
      <path d="M22 112c6-22 26-32 48-32s40 10 46 30c-30 10-62 12-94 2z" fill="#F08A5D" {...shape} />
      <path d="M48 104l8-20M72 104l6-22M94 100l4-14" {...line} stroke="#FFF3C4" />
      <circle cx="148" cy="116" r="27" fill="#3E5B45" {...shape} />
      <circle cx="148" cy="116" r="18" fill="#FFFCF3" />
      <circle cx="148" cy="116" r="8" fill="#F4C94A" {...shape} strokeWidth="3.5" />
    </>
  ),
  pasta: (
    <>
      <Steam />
      <ellipse cx="100" cy="132" rx="82" ry="30" fill="#FFFCF3" {...shape} />
      <path d="M46 126c0-34 24-54 54-54s54 20 54 54c-20 16-88 16-108 0z" fill="#F9DC7F" {...shape} />
      <path d="M58 120c8-26 34-32 48-12M80 128c4-30 36-34 48-6M104 128c8-14 24-14 32-4" {...line} stroke="#C98A08" />
      <path d="M78 82c4-16 40-16 44 0-6 14-38 14-44 0z" fill="#E0704A" {...shape} />
      <path d="M98 72c4-12 16-14 20-8-2 10-12 14-20 8z" fill="#6FA35B" {...shape} strokeWidth="3.5" />
    </>
  ),
  cake: (
    <>
      <Steam y={14} />
      <path d="M52 78h84v44c0 24-16 38-42 38s-42-14-42-38z" fill="#FFFCF3" {...shape} />
      <path d="M136 90c28-6 30 38-2 36" {...line} strokeWidth="9" />
      <path d="M54 92h80" {...line} stroke="#F4C94A" strokeWidth="8" />
      <path d="M94 142c-22-14-12-28 0-18 12-10 22 4 0 18z" fill="#E0704A" {...shape} strokeWidth="3.5" />
      <path d="M30 168h130" {...line} strokeWidth="9" />
    </>
  ),
  salad: (
    <>
      <path d="M44 100c-8-30 18-44 32-30 4-24 38-26 44-2 20-10 44 6 36 32z" fill="#7FB069" {...shape} />
      <path d="M76 94c0-10 2-16 0-24M120 94c0-10 2-16 0-26" {...line} stroke="#4E7F42" />
      <circle cx="98" cy="86" r="14" fill="#E0704A" {...shape} />
      <circle cx="136" cy="90" r="10" fill="#F4C94A" {...shape} />
      <Bowl fill="#FFFCF3" band="#F4C94A" />
    </>
  ),
  fish: (
    <>
      <ellipse cx="100" cy="122" rx="86" ry="36" fill="#FFFCF3" {...shape} />
      <path d="M36 112c24-34 72-36 98-4l28-18c-4 18-4 28 2 44l-32-14c-28 30-72 26-96-8z" fill="#8FB8BD" {...shape} />
      <path d="M78 96c8 12 8 22 0 34M98 100l10 6M98 116l10 4" {...line} stroke="#432D25" />
      <circle cx="58" cy="108" r="4" fill={INK} />
      <path d="M126 146c4-16 28-16 32 0z" fill="#F4C94A" {...shape} />
    </>
  ),
}

/** Les mêmes dessins à réutiliser par leur nom (<use href="#dish-pizza">) : les repères de la carte sont du HTML, pas du React. */
export function DishSymbols() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      {Object.entries(DISHES).map(([kind, art]) => <symbol key={kind} id={`dish-${kind}`} viewBox="0 0 200 200">{art}</symbol>)}
    </svg>
  )
}

export default function DishArt({ kind = 'plate', ...props }) {
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true" {...props}>
      {DISHES[kind] || DISHES.plate}
    </svg>
  )
}
