import { useRef } from 'react'

// Bouton qui ouvre le choix d'une image et la rend aussitôt
export default function ImageInput({ label, onPick, disabled, animated = false }) {
  const input = useRef(null)
  return (
    <>
      <button type="button" className="btn btn--secondary btn--small" disabled={disabled} onClick={() => input.current.click()}>{label}</button>
      <input
        ref={input}
        type="file"
        hidden
        aria-label={label}
        accept={`image/jpeg,image/png,image/webp${animated ? ',image/gif' : ''}`}
        onChange={(e) => {
          const [file] = e.target.files
          e.target.value = ''
          if (file) onPick(file)
        }}
      />
    </>
  )
}
