import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'
import { changes } from '../api/client.js'
import { advance, start } from './stack.js'

/** Les écrans ouverts, mis à jour à chaque navigation. `who` : la personne connectée. */
export function useScreens(who) {
  const location = useLocation()
  const how = useNavigationType()
  const [state, setState] = useState(() => start(location, who))
  const [reloads, setReloads] = useState({})

  let shown = state
  if (state.location !== location || state.who !== who) {
    shown = advance(state, location, how, who, { changes: changes.count, time: Date.now() })
    setState(shown)
  }

  useEffect(() => {
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual'
  }, [])

  const reload = useCallback((id) => setReloads((r) => ({ ...r, [id]: (r[id] || 0) + 1 })), [])
  return { ...shown, reloads, reload }
}
