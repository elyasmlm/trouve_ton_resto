import { useEffect } from 'react'

// Un formulaire <form data-guard> commencé et pas envoyé : le navigateur demande avant de fermer ou de recharger la page
export function useUnsaved() {
  useEffect(() => {
    const formOf = (e) => e.target.closest?.('form[data-guard]')
    const onInput = (e) => formOf(e) && (formOf(e).dataset.dirty = '1')
    const onSubmit = (e) => formOf(e) && delete formOf(e).dataset.dirty
    const onLeave = (e) => document.querySelector('form[data-dirty]') && e.preventDefault()
    document.addEventListener('input', onInput)
    document.addEventListener('submit', onSubmit)
    window.addEventListener('beforeunload', onLeave)
    return () => {
      document.removeEventListener('input', onInput)
      document.removeEventListener('submit', onSubmit)
      window.removeEventListener('beforeunload', onLeave)
    }
  }, [])
}
