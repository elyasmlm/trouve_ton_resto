import { useState } from 'react'
import { ShareIcon } from './Icons.jsx'

// Partage natif du téléphone, ou copie du lien sur ordinateur. `path` : page de l'appli à partager.
export default function ShareButton({ path, title, text, className = 'btn btn--secondary btn--small', children }) {
  const [copied, setCopied] = useState(false)
  const url = `${window.location.origin}${path}`

  const share = async () => {
    try {
      if (navigator.share) return await navigator.share({ title, text, url })
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      /* partage annulé, ou presse-papiers refusé */
    }
  }

  return (
    <button type="button" className={className} onClick={share} aria-label={`Partager ${title}`}>
      {children ? children(copied) : (
        <>
          <ShareIcon /> {copied ? 'Lien copié !' : 'Partager'}
        </>
      )}
    </button>
  )
}
