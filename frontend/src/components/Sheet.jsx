import { useEffect, useId, useImperativeHandle, useRef } from 'react'
import { CloseIcon } from './Icons.jsx'
import { onDrag, scrolledIn } from '../utils/drag.js'

const CLOSE_MS = 240
const FLICK = 0.5 // px par ms : un geste vif ferme, même court

const calm = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches
const onPhone = () => typeof matchMedia === 'function' && matchMedia('(max-width: 879px)').matches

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
    let y = 0
    return onDrag(el, {
      // à la souris, seulement par le haut de la feuille : le contenu reste sélectionnable
      skip: (target, mouse) => !onPhone() || timer.current || (mouse && (!target.closest('.sheet__top') || target.closest('button'))),
      take: (dx, dy, { target }) => dy > Math.abs(dx) && !scrolledIn(target, el) && (el.classList.add('is-dragged'), true),
      move: (dx, dy) => {
        y = dy
        el.style.translate = `0 ${dy > 0 ? dy : dy / 6}px` // vers le haut, elle résiste
      },
      end: (vx, vy) => {
        el.classList.remove('is-dragged')
        if (y > el.offsetHeight * 0.35 || vy > FLICK) close()
        else el.style.translate = ''
      },
    })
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
              <CloseIcon />
            </button>
          </div>
        </div>
        <div className="sheet__body">{children}</div>
      </div>
    </dialog>
  )
}
