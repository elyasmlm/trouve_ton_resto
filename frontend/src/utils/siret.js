export const cleanSiret = (value) => String(value ?? '').replace(/[\s.-]/g, '')

// 14 chiffres + clé de Luhn (exception : La Poste, SIREN 356000000) ; même règle que côté API
export function isValidSiret(value) {
  const s = cleanSiret(value)
  if (!/^\d{14}$/.test(s)) return false
  const digits = [...s].map(Number)
  // le siège de La Poste suit Luhn, ses autres établissements la somme multiple de 5 : l'une ou l'autre suffit
  if (s.startsWith('356000000') && digits.reduce((a, b) => a + b, 0) % 5 === 0) return true
  const sum = digits.reduce((acc, d, i) => {
    const v = (digits.length - i) % 2 === 0 ? d * 2 : d
    return acc + (v > 9 ? v - 9 : v)
  }, 0)
  return sum % 10 === 0
}

// « 55203253400646 » -> « 552 032 534 00646 »
export const formatSiret = (value) => cleanSiret(value).replace(/^(\d{3})(\d{3})(\d{3})(\d{0,5}).*$/, (_, a, b, c, d) => [a, b, c, d].filter(Boolean).join(' '))

export const SIRET_HINT = 'Les 14 chiffres, sur ton Kbis ou sur annuaire-entreprises.data.gouv.fr.'
