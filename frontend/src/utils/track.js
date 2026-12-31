import api from '../api/client.js'

// Clic sur itinéraire, téléphone ou site web : compte dans la fréquentation du resto et, pour un membre, dans ses goûts. Jamais bloquant.
export const track = (restoId, type) => () => {
  api.post(`/restos/${restoId}/events`, { type }).catch(() => {})
}
