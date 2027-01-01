// Direction et temps de marche jusqu'à un resto, à vol d'oiseau : assez pour se décider, pas pour se guider
const RAD = Math.PI / 180
const DETOUR = 1.25 // les rues ne vont pas tout droit
const METERS_PER_MIN = 80
const WALK_MAX_MIN = 40

/** { meters, bearing } de `from` ({ lat, lng }) au resto ; bearing en degrés, 0 = nord. */
export function wayTo(from, resto) {
  const [lng, lat] = resto?.geo?.coordinates || []
  if (!from || lat === undefined) return null
  const y = (lat - from.lat) * 111_320
  const x = (lng - from.lng) * 111_320 * Math.cos(from.lat * RAD)
  return { meters: Math.hypot(x, y), bearing: Math.round(Math.atan2(x, y) / RAD) }
}

export function walkText(meters) {
  const minutes = Math.max(1, Math.round((meters * DETOUR) / METERS_PER_MIN))
  return minutes <= WALK_MAX_MIN ? `${minutes} min à pied` : null
}
