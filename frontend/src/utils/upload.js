// Corps d'une requête qui envoie une image (champ « files »)
export function imageForm(file) {
  const form = new FormData()
  form.append('files', file)
  return form
}
