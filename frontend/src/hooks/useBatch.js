import { useState } from 'react'

const STEP = 30

/** Une longue liste déjà chargée, montrée par paquets : { shown, rest, more }. `key` : repart du début quand la liste change. */
export function useBatch(items, key) {
  const [state, setState] = useState({ key, count: STEP })
  const count = state.key === key ? state.count : STEP
  return { shown: items.slice(0, count), rest: Math.max(0, items.length - count), more: () => setState({ key, count: count + STEP }) }
}
