// Applique les couleurs choisies avant l'affichage, pour éviter un éclair clair au chargement (voir src/utils/theme.js)
try {
  var t = localStorage.getItem('ttr_theme') || 'clair'
  if (t === 'auto') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'sombre' : 'clair'
  document.documentElement.dataset.theme = t
} catch {
  /* stockage indisponible : thème clair */
}
