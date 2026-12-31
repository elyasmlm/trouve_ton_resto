import { useEffect, useId, useImperativeHandle, useRef } from 'react'

const CLOSE_MS = 240
const START_PX = 6 // en dessous, c'est un toucher, pas un geste
const FLICK = 0.5 // px par ms : un geste vif ferme, même court

const calm = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches
const onPhone = () => typeof matchMedia === 'function' && matchMedia('(max-width: 879px)').matches

// Un geste vers le bas doit-il tirer la feuille ? Pas si une zone peut encore remonter sous le doigt.
function atTop(target, panel) {
  for (let el = target; el && el !== panel.parentElement; el = el.parentElement) if (el.scrollTop > 0) return false
  return true
}

/**
 * Feuille qui monte du bas de l'écran sur téléphone (on la tire vers le bas pour la fermer), fenêtre centrée sur ordinateur.
 * `ref` : { close } pour la fermer depuis son contenu. `onClose` : elle est fermée, on peut la retirer.
 */
export default function Sheet({ title, subtitle, onClose, ref, children }) {
  const id = useId()
  const dialog = useRef(null)
  const panel = useRef(null)
  const timer = useRef(null)

  const close = () => {
    const el = dialog.current
    if (!el?.open || timer.current) return
    if (calm()) return el.close()
    el.classList.add('is-closing')
    panel.current.style.translate = onPhone() ? '0 100%' : ''
    timer.current = setTimeout(() => el.close(), CLOSE_MS)
  }
  useImperativeHandle(ref, () => ({ close }))

  useEffect(() => {
    const el = dialog.current
    if (el && !el.open) el.showModal()
    return () => clearTimeout(timer.current)
  }, [])

  useEffect(() => {
    const el = panel.current
    let drag = null // { x, y, on, last: [heure, y], speed }
    const begin = (x, y, target) => {
      if (onPhone() && !timer.current) drag = { x, y, target, on: false, last: [performance.now(), y], speed: 0 }
    }
    const move = (x, y, e) => {
      if (!drag) return
      const dx = x - drag.x
      const dy = y - drag.y
      if (!drag.on) {
        if (Math.hypot(dx, dy) < START_PX) return
        if (dy <= Math.abs(dx) || !atTop(drag.target, el)) return void (drag = null) // la page défile normalement
        drag.on = true
        el.classList.add('is-dragged')
      }
      if (e.cancelable) e.preventDefault()
      const now = performance.now()
      if (now > drag.last[0]) drag.speed = (y - drag.last[1]) / (now - drag.last[0])
      drag.last = [now, y]
      el.style.translate = `0 ${dy > 0 ? dy : dy / 6}px` // vers le haut, elle résiste
    }
    const end = () => {
      if (!drag) return
      const { on, y, last, speed } = drag
      drag = null
      if (!on) return
      el.classList.remove('is-dragged')
      const held = performance.now() - last[0] > 80 // doigt arrêté avant de lâcher : pas un geste vif
      if (last[1] - y > el.offsetHeight * 0.35 || (speed > FLICK && !held)) close()
      else el.style.translate = ''
    }
    const onStart = (e) => (e.touches.length === 1 ? begin(e.touches[0].clientX, e.touches[0].clientY, e.target) : end())
    const onMove = (e) => move(e.touches[0].clientX, e.touches[0].clientY, e)
    // à la souris, seulement par le haut de la feuille : le contenu reste sélectionnable
    const onDown = (e) => e.pointerType === 'mouse' && e.button === 0 && e.target.closest('.sheet__top') && !e.target.closest('button') && begin(e.clientX, e.clientY, e.target)
    const onPointer = (e) => e.pointerType === 'mouse' && move(e.clientX, e.clientY, e)
    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', end)
    el.addEventListener('touchcancel', end)
    el.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onPointer)
    window.addEventListener('pointerup', end)
    return () => {
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('pointerup', end)
    }
  }, [])

  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-labelledby={id}
      onClose={onClose}
      onCancel={(e) => {
        if (e.target !== dialog.current) return // annuler le choix d'un fichier ne ferme pas la feuille
        e.preventDefault()
        close()
      }}
      onClick={(e) => e.target === dialog.current && close()}
    >
      <div className="sheet__inner" ref={panel}>
        <div className="sheet__top">
          <div className="sheet__head">
            <div>
              <h2 id={id}>{title}</h2>
              {subtitle && <p>{subtitle}</p>}
            </div>
            <button type="button" className="icon-btn" onClick={close} aria-label="Fermer">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </div>
        </div>
        <div className="sheet__body">{children}</div>
      </div>
    </dialog>
  )
}
