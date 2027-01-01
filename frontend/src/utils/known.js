// Les derniers restos affichés, en petit : leur fiche s'ouvre avec le nom et la photo, avant même la réponse du serveur
const known = new Map()
const MAX = 300

export function remember(restos) {
  for (const r of restos) {
    known.delete(r._id)
    known.set(r._id, r)
  }
  for (const id of known.keys()) {
    if (known.size <= MAX) break
    known.delete(id)
  }
}
export const recall = (id) => known.get(id)
