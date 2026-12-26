import { Field } from './FormField.jsx'
import { cleanSiret, formatSiret, isValidSiret, SIRET_HINT } from '../utils/siret.js'

// SIRET de l'établissement + nom de l'entreprise (qui peut différer du nom du resto) : demandés pour prouver qu'on est bien du restaurant
export default function CompanyFields({ siret, companyName, onChange }) {
  const filled = cleanSiret(siret).length > 0
  const invalid = filled && cleanSiret(siret).length >= 14 && !isValidSiret(siret)
  return (
    <>
      <Field label="SIRET de l’établissement" hint={invalid ? 'Ce SIRET ne semble pas valide, vérifie les chiffres.' : SIRET_HINT}>
        {(id) => (
          <input
            id={id}
            inputMode="numeric"
            autoComplete="off"
            value={siret}
            onChange={(e) => onChange({ siret: formatSiret(e.target.value) || e.target.value.replace(/\D/g, '') })}
            placeholder="552 032 534 00646"
            maxLength={17}
            aria-invalid={invalid || undefined}
            required
          />
        )}
      </Field>
      <Field label="Nom de l’entreprise" hint="La raison sociale, si elle est différente du nom du restaurant.">
        {(id) => <input id={id} value={companyName} onChange={(e) => onChange({ companyName: e.target.value })} maxLength={120} autoComplete="organization" required />}
      </Field>
    </>
  )
}
