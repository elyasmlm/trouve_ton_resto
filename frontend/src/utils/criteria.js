export const CRITERIA = [
  ['food', 'Cuisine'],
  ['ingredients', 'Qualité des ingrédients'],
  ['service', 'Service'],
  ['place', 'Lieu'],
  ['price', 'Rapport qualité-prix'],
]

// Note générale proposée d'après les critères remplis : leur moyenne, au demi-point
export function suggestedRating(scores) {
  const values = Object.values(scores).filter(Boolean)
  return values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 2) / 2 : 0
}
