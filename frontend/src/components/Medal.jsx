// Les plats de la page des visiteurs, en médaillons émaillés, dessinés comme les badges du site (public/badges)
const line = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' }

const Leaf = ({ at }) => (
  <g transform={at}>
    <path d="M0 30C-30 14-26-20 0-36C26-20 30 14 0 30Z" fill="#57B65A" />
    <path d="M0 30C30 14 26-20 0-36C8-12 8 10 0 30Z" fill="#3C9244" />
    <path d="M0 36V-18" {...line} stroke="#FBEAB0" strokeWidth="3.5" />
  </g>
)
const Steam = ({ xs, y = 62 }) => xs.map((x, i) => <path key={x} transform={`translate(${x} ${y - (i % 2) * 10})`} d="M0 24C-9 14 9 8 0-2S-4-16 2-22" {...line} stroke="#FFFCF3" strokeWidth="6" />)
const Ground = ({ rx = 66, y = 184 }) => <ellipse cx="128" cy={y} rx={rx} ry="8" fill="#432D25" opacity=".16" />
const Maki = ({ at }) => (
  <g transform={at}>
    <rect x="-22" y="-2" width="44" height="24" rx="10" fill="#432D25" />
    <ellipse cy="-2" rx="22" ry="14" fill="#2F4A3A" />
    <ellipse cy="-3" rx="17" ry="10.5" fill="#FFFCF3" />
    <ellipse cx="-3" cy="-3" rx="7" ry="5" fill="#F48A72" />
    <ellipse cx="6" cy="-2" rx="5" ry="4" fill="#57B65A" />
  </g>
)
const Falafel = ({ x, y }) => (
  <g transform={`translate(${x} ${y})`}>
    <circle r="23" fill="#A9692F" />
    <path d="M10-21A23 23 0 0 1-8 22C10 16 18-4 10-21Z" fill="#7F4A1E" />
    <path d="M-12-8h.1M-4 4h.1M-14 6h.1M0-12h.1" {...line} stroke="#D99A5B" strokeWidth="6" />
  </g>
)

const peach = ['#F7C9A0', '#FBDDBB']
const mint = ['#BFE3BD', '#D9F0D5']
const sky = ['#BBD9EE', '#D6E9F6']
const rose = ['#F3BFC0', '#F9DAD8']
const sun = ['#F9DC7F', '#FBEAB0']

const ART = {
  pizza: [peach, (
    <g transform="translate(122 108) rotate(28) scale(1.12)">
      <rect x="-9" y="40" width="18" height="46" rx="8" fill="#B9763F" />
      <circle cy="76" r="3.5" fill="#6B4132" />
      <rect x="-52" y="-52" width="104" height="100" rx="34" fill="#D99A5B" />
      <rect x="-52" y="-52" width="104" height="92" rx="34" fill="#E9B272" />
      <path d="M-38-30Q0-52 38-30L6 34Q0 42-6 34Z" fill="#F4C94A" />
      <path d="M-42-32Q0-62 42-32Q44-20 36-20Q0-46-36-20Q-44-22-42-32Z" fill="#D0812F" />
      <path d="M-32-34Q0-50 30-36" {...line} stroke="#FFCB82" strokeWidth="4" />
      <circle cx="-12" cy="-18" r="9" fill="#D8492F" />
      <circle cx="14" cy="-14" r="9" fill="#D8492F" />
      <circle cy="8" r="8" fill="#D8492F" />
      <Leaf at="translate(9 -30) rotate(60) scale(.28)" />
      <Leaf at="translate(-12 2) rotate(-40) scale(.26)" />
    </g>
  )],
  burger: [sky, (
    <g transform="translate(0 2)">
      <Ground />
      <path d="M66 162H190Q186 186 164 186H92Q70 186 66 162Z" fill="#E9A04B" />
      <path d="M68 171Q72 186 92 186H164Q184 186 188 171Q170 178 128 178T68 171Z" fill="#C97B2F" />
      <rect x="64" y="142" width="128" height="26" rx="13" fill="#6B4132" />
      <path d="M77 150Q92 146 108 148" {...line} stroke="#8F5C47" strokeWidth="6" />
      <path d="M68 138H188Q192 148 180 148H164L160 162Q156 170 150 162L146 148H104L101 154Q97 160 93 154L90 148H76Q64 148 68 138Z" fill="#F7C531" />
      <rect x="70" y="130" width="116" height="13" rx="6.5" fill="#D8492F" />
      <path d="M62 122Q64 112 78 116H178Q196 110 194 124Q194 136 181 132Q174 142 161 134Q150 143 139 134Q127 143 116 134Q104 143 94 134Q82 142 75 133Q62 136 62 122Z" fill="#57B65A" />
      <path d="M62 118C62 88 90 68 128 68S194 88 194 118Q194 126 184 126H72Q62 126 62 118Z" fill="#EFA64C" />
      <path d="M63 115Q70 120 128 120T193 115Q196 126 184 126H72Q60 126 63 115Z" fill="#D0812F" />
      <path d="M79 100Q88 81 112 76" {...line} stroke="#FFCB82" strokeWidth="9" />
      <path d="M130 86h2M152 94l2 1M128 104h2M168 108l1 2" {...line} stroke="#FFF1CF" strokeWidth="8" />
    </g>
  )],
  sushi: [mint, (
    <g transform="translate(0 6)">
      <path d="M62 76L180 44M66 92L190 62" {...line} stroke="#6B4132" strokeWidth="9" />
      <path d="M62 76L84 70M66 92L88 87" {...line} stroke="#D8492F" strokeWidth="9" />
      <rect x="56" y="156" width="144" height="16" rx="8" fill="#C98A52" />
      <rect x="70" y="170" width="18" height="14" rx="3" fill="#6B4132" />
      <rect x="168" y="170" width="18" height="14" rx="3" fill="#6B4132" />
      <g transform="translate(104 128) scale(1.05)">
        <rect x="-34" width="68" height="24" rx="12" fill="#FFFCF3" />
        <rect x="-34" y="14" width="68" height="10" rx="5" fill="#D9CEC8" />
        <path d="M-38 4C-36-20 30-24 38-4C40 8 30 8 22 6C4 0-14 2-30 10C-36 12-40 10-38 4Z" fill="#F5825A" />
        <path d="M-18-10Q-12-4-14 2M2-14Q8-8 6-1M20-12Q24-8 24 0" {...line} stroke="#FFCB82" strokeWidth="4" />
      </g>
      <Maki at="translate(171 132) scale(1.05)" />
      <Maki at="translate(150 98) scale(.9)" />
    </g>
  )],
  ramen: [peach, (
    <g transform="translate(8 -8)">
      <Ground rx={62} y={188} />
      <path d="M90 52L150 128M112 46L162 122" {...line} stroke="#6B4132" strokeWidth="7" />
      <path d="M56 126H184C182 166 154 186 120 186S58 166 56 126Z" fill="#8590E0" />
      <path d="M72 164Q94 186 120 186T168 164Q150 174 120 174T72 164Z" fill="#5F6BC0" />
      <path d="M68 145Q120 161 172 145" {...line} stroke="#FFFCF3" strokeWidth="5" strokeDasharray="10 9" />
      <ellipse cx="120" cy="126" rx="64" ry="15" fill="#C9772A" />
      <path d="M74 126q8-10 16 0t16 0t16 0M92 133q8-10 16 0t16 0t16 0" {...line} stroke="#FFE08A" strokeWidth="6" />
      <ellipse cx="150" cy="119" rx="17" ry="12" fill="#FFFCF3" />
      <circle cx="150" cy="119" r="6.5" fill="#F4C94A" />
      <Leaf at="translate(82 114) rotate(-50) scale(.4)" />
    </g>
  )],
  tajine: [sun, (
    <g transform="translate(0 2)">
      <Steam xs={[98, 128, 160]} y={52} />
      <Ground rx={72} y={188} />
      <path d="M60 146H196Q192 180 160 184H96Q64 180 60 146Z" fill="#B5563A" />
      <path d="M70 166Q90 182 128 182T186 166Q180 182 160 184H96Q76 182 70 166Z" fill="#8C2A1B" />
      <ellipse cx="128" cy="146" rx="70" ry="12" fill="#D9764F" />
      <path d="M70 144C96 134 106 104 112 80H144C150 104 160 134 186 144Q128 162 70 144Z" fill="#C8633F" />
      <path d="M144 80C150 104 160 134 186 144Q170 150 152 152C154 128 146 100 136 80Z" fill="#8C2A1B" />
      <rect x="108" y="68" width="40" height="16" rx="8" fill="#D9764F" />
      <path d="M92 138Q108 118 114 96" {...line} stroke="#E8936F" strokeWidth="7" />
      <path d="M80 140Q128 158 176 140" {...line} stroke="#F9DC7F" strokeWidth="6" strokeDasharray="3 13" />
      <path d="M86 164l10 7l10-5l11 7l11-6l11 6l11-7l10 5l10-7" {...line} stroke="#F9DC7F" strokeWidth="4" />
    </g>
  )],
  couscous: [rose, (
    <g>
      <Steam xs={[104, 128, 152]} y={50} />
      <Ground rx={64} y={188} />
      <path d="M64 138C66 102 98 80 128 80S190 102 192 138Z" fill="#F4C94A" />
      <path d="M150 84C178 94 191 114 192 138H158C164 118 162 98 150 84Z" fill="#D99A1E" />
      <path d="M92 112h.1M108 98h.1M124 90h.1M84 126h.1M172 118h.1M140 98h.1" {...line} stroke="#FFF3BF" strokeWidth="6" />
      <rect x="92" y="108" width="48" height="17" rx="8.5" fill="#E9782F" transform="rotate(-24 116 116)" />
      <path d="M100 118L130 104" {...line} stroke="#FFB277" strokeWidth="4" />
      <rect x="128" y="110" width="44" height="17" rx="8.5" fill="#3C9244" transform="rotate(22 150 118)" />
      <path d="M137 111L160 121" {...line} stroke="#8FD48A" strokeWidth="4" />
      <circle cx="104" cy="132" r="9" fill="#E9B272" />
      <circle cx="126" cy="130" r="9" fill="#D99A5B" />
      <circle cx="146" cy="134" r="9" fill="#E9B272" />
      <path d="M50 136H206C202 172 168 188 128 188S54 172 50 136Z" fill="#FFFCF3" />
      <path d="M62 162Q86 188 128 188T194 162Q172 176 128 176T62 162Z" fill="#D9CEC8" />
      <path d="M66 152Q128 170 190 152" {...line} stroke="#2F7F6B" strokeWidth="6" strokeDasharray="1 14" />
      <rect x="46" y="130" width="164" height="12" rx="6" fill="#FAF2DC" />
    </g>
  )],
  kebab: [sun, (
    <g transform="rotate(9 128 128)">
      <path d="M84 84Q92 56 128 56T172 84L166 122H90Z" fill="#E9B272" />
      <path d="M150 60Q168 68 172 84L166 122H146Q156 88 150 60Z" fill="#C98A52" />
      <path d="M78 104Q76 88 92 92Q96 76 112 84Q122 70 136 82Q150 72 160 86Q180 84 178 104Q176 120 160 118H96Q80 120 78 104Z" fill="#57B65A" />
      <path d="M90 104L122 88M104 114L140 92M126 114L160 96" {...line} stroke="#8F4B2A" strokeWidth="12" />
      <path d="M94 101L116 90M110 110L134 96" {...line} stroke="#C97B4F" strokeWidth="4" />
      <circle cx="160" cy="108" r="12" fill="#D8492F" />
      <circle cx="94" cy="114" r="10" fill="#D8492F" />
      <path d="M82 116L106 124L128 114L150 124L174 116L158 200Q156 206 150 206H106Q100 206 98 200Z" fill="#FFFCF3" />
      <path d="M150 124L174 116L158 200Q156 206 150 206H138Z" fill="#D9CEC8" />
      <path d="M92 142L166 132M96 164L161 156M101 186L156 180" {...line} stroke="#B23A26" strokeWidth="7" />
    </g>
  )],
  curry: [mint, (
    <g>
      <Ground rx={62} y={188} />
      <path d="M134 62Q176 58 196 92Q200 104 190 110L150 128Z" fill="#E9B272" />
      <path d="M150 74h.1M170 84h.1M162 98h.1M182 96h.1" {...line} stroke="#B9763F" strokeWidth="9" />
      <path d="M54 130H202C200 170 168 188 128 188S56 170 54 130Z" fill="#B23A26" />
      <path d="M66 160Q88 188 128 188T190 160Q170 176 128 176T66 160Z" fill="#8C2A1B" />
      <ellipse cx="128" cy="130" rx="74" ry="17" fill="#E9863B" />
      <path d="M66 126C70 104 88 96 104 98S128 112 128 132Q92 140 66 126Z" fill="#FFFCF3" />
      <path d="M82 112h.1M98 108h.1M92 122h.1M110 120h.1" {...line} stroke="#D9CEC8" strokeWidth="5" />
      <ellipse cx="150" cy="126" rx="13" ry="8" fill="#C05F22" />
      <ellipse cx="174" cy="131" rx="11" ry="7" fill="#C05F22" />
      <path d="M134 136Q150 142 166 138" {...line} stroke="#FBDDBB" strokeWidth="5" />
      <Leaf at="translate(154 112) rotate(40) scale(.44)" />
      <path d="M76 152Q128 172 180 152" {...line} stroke="#F4C94A" strokeWidth="5" strokeDasharray="1 13" />
    </g>
  )],
  tacos: [peach, (
    <g transform="rotate(-14 128 124)">
      <Ground rx={64} y={180} />
      <path d="M62 100Q62 82 82 82H152V170H82Q62 170 62 152Z" fill="#E9B272" />
      <path d="M62 142Q66 158 84 158H152V170H82Q62 170 62 152Z" fill="#C98A52" />
      <path d="M78 94L96 156M100 90L118 158M122 90L140 158" {...line} stroke="#9A5B2C" strokeWidth="7" />
      <rect x="140" y="80" width="56" height="92" rx="26" fill="#F3C88F" />
      <rect x="149" y="90" width="38" height="72" rx="18" fill="#F7C531" />
      <path d="M158 104L176 112M156 122L178 124M160 142L176 138" {...line} stroke="#8F4B2A" strokeWidth="11" />
      <path d="M170 98L160 114M176 132L162 132M172 152L164 148" {...line} stroke="#FFE9A8" strokeWidth="6" />
      <circle cx="175" cy="146" r="5" fill="#D8492F" />
    </g>
  )],
  brunch: [sky, (
    <g>
      <Ground rx={70} y={190} />
      <ellipse cx="128" cy="178" rx="76" ry="13" fill="#FFFCF3" />
      <path d="M54 180Q72 194 128 194T202 180Q190 190 128 190T54 180Z" fill="#D9CEC8" />
      {[158, 136, 114].map((y) => (
        <g key={y}>
          <rect x="70" y={y} width="116" height="24" rx="12" fill="#C97B2F" />
          <rect x="70" y={y - 3} width="116" height="18" rx="9" fill="#F0B765" />
        </g>
      ))}
      <ellipse cx="128" cy="113" rx="57" ry="12" fill="#E9A04B" />
      <path d="M80 112Q82 100 128 101T176 112Q180 122 170 124L168 144Q163 152 158 144L156 126H116L114 156Q108 165 103 156L101 126Q80 124 80 112Z" fill="#9A4F1D" />
      <path d="M110 92L142 86L148 104L116 110Z" fill="#FFF3BF" />
      <path d="M116 110L148 104V111L117 117Z" fill="#F4C94A" />
      <circle cx="98" cy="96" r="13" fill="#D8492F" />
      <path d="M94 92h.1M102 99h.1" {...line} stroke="#FFCB82" strokeWidth="4" />
      <Leaf at="translate(98 78) rotate(30) scale(.28)" />
      <circle cx="160" cy="96" r="10" fill="#5F6BC0" />
      <circle cx="172" cy="104" r="8" fill="#8590E0" />
    </g>
  )],
  falafel: [rose, (
    <g>
      <Ground rx={68} y={186} />
      <Leaf at="translate(74 112) rotate(-46) scale(.9)" />
      <Leaf at="translate(184 112) rotate(46) scale(.9)" />
      <Falafel x={128} y={92} />
      <Falafel x={100} y={126} />
      <Falafel x={154} y={126} />
      <path d="M50 142H206Q200 184 160 186H96Q56 184 50 142Z" fill="#2F7F6B" />
      <path d="M58 164Q72 186 96 186H160Q186 186 198 164Q176 176 128 176T58 164Z" fill="#1F5B4C" />
      <path d="M84 142Q92 128 106 136Q122 126 136 136Q152 126 170 142Z" fill="#FFFCF3" />
      <rect x="46" y="137" width="164" height="12" rx="6" fill="#469C86" />
      <path d="M78 162h.1M103 167h.1M128 168h.1M153 167h.1M178 162h.1" {...line} stroke="#F9DC7F" strokeWidth="7" />
    </g>
  )],
  grillades: [sun, (
    <g transform="rotate(-32 128 124)">
      {[98, 148].map((y, row) => (
        <g key={y}>
          <path d={`M40 ${y}H216`} {...line} stroke="#C98A52" strokeWidth="7" />
          {[70, 99, 128, 157, 186].map((x, i) => {
            const kind = (i + row) % 3
            return (
              <g key={x}>
                <rect x={x - 14} y={y - 20} width="28" height="40" rx="9" fill={['#8F4B2A', '#D8492F', '#57B65A'][kind]} />
                <path d={`M${x - 6} ${y - 12}V${y + 4}`} {...line} stroke={['#C97B4F', '#F07A5C', '#8FD48A'][kind]} strokeWidth="5" />
              </g>
            )
          })}
        </g>
      ))}
    </g>
  )],
}

/** Le fond émaillé et le plat, sans cadre. */
export function Art({ dish }) {
  const [[field, glow], art] = ART[dish]
  return (
    <>
      <circle cx="128" cy="124" r="101" fill={field} />
      <circle cx="128" cy="104" r="78" fill={glow} />
      {art}
      <circle cx="128" cy="124" r="99" fill="none" stroke="#fff" strokeWidth="3.5" opacity=".7" />
    </>
  )
}

/** Un plat en médaillon : cadre brun épais comme celui de la boussole, émail de couleur, reflet. */
export default function Medal({ dish }) {
  return (
    <svg viewBox="0 0 256 256" aria-hidden="true">
      <circle cx="128" cy="132" r="121" fill="#2B1913" />
      <circle cx="128" cy="124" r="121" fill="#5B4035" />
      <circle cx="128" cy="124" r="113" fill="none" stroke="#7A5646" strokeWidth="3" />
      <circle cx="128" cy="121" r="103" fill="#33201A" />
      <Art dish={dish} />
    </svg>
  )
}
