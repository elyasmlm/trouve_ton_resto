import { useSearchParams } from 'react-router-dom'
import BadgePicker from '../components/BadgePicker.jsx'
import ProfileForm from '../components/ProfileForm.jsx'
import StyleForm from '../components/StyleForm.jsx'

const TABS = [
  ['profil', 'Profil', ProfileForm],
  ['apparence', 'Apparence', StyleForm],
  ['badges', 'Badges', BadgePicker],
]

export default function ProfileEdit() {
  const [params, setParams] = useSearchParams()
  const [tab, , Content] = TABS.find(([key]) => key === params.get('onglet')) || TABS[0]
  return (
    <section className="wrap fade-in" style={{ maxWidth: 560 }}>
      <div className="feed-head">
        <span className="eyebrow">Mon compte</span>
        <h1>Modifier mon profil</h1>
      </div>
      <div className="authtabs authtabs--3" role="tablist" aria-label="Personnalisation du profil">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setParams(key === 'profil' ? {} : { onglet: key }, { replace: true })}>
            {label}
          </button>
        ))}
      </div>
      <Content />
    </section>
  )
}
