// Image du bilan à partager, dessinée sur l'appareil : rien n'est envoyé au serveur
export async function recapImage(recap, username) {
  await Promise.all(['900 90px', '700 40px'].map((f) => document.fonts.load(`${f} 'Rubik Variable'`)))
  const [w, h] = [1080, 1350]
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
  const c = canvas.getContext('2d')
  const fill = c.createLinearGradient(0, 0, 0, h)
  fill.addColorStop(0, '#F9DC7F')
  fill.addColorStop(1, '#F4C94A')
  c.fillStyle = fill
  c.fillRect(0, 0, w, h)
  c.fillStyle = '#432D25'
  const text = (value, x, y, size, weight = 700, max = w - 160) => {
    c.font = `${weight} ${size}px 'Rubik Variable'`
    c.fillText(value, x, y, max)
  }
  text(`Mon année ${recap.year}`, 80, 170, 92, 900)
  text(username, 80, 235, 42, 600)
  const facts = [[recap.meals, 'repas'], [recap.restos, 'restos'], [recap.cities, recap.cities > 1 ? 'villes' : 'ville'], [recap.average ? String(recap.average).replace('.', ',') : '–', 'de moyenne']]
  facts.forEach(([value, label], i) => {
    const [x, y] = [80 + (i % 2) * 480, 330 + Math.floor(i / 2) * 230]
    c.fillStyle = '#FFFCF3'
    c.beginPath()
    c.roundRect(x, y, 440, 200, 28)
    c.fill()
    c.fillStyle = '#432D25'
    text(String(value), x + 36, y + 110, 88, 900, 370)
    text(label, x + 36, y + 162, 36, 600, 370)
  })
  let y = 870
  if (recap.cuisine) {
    text(`Cuisine préférée : ${recap.cuisine}`, 80, y, 44)
    y += 80
  }
  const best = recap.details?.best.slice(0, 3) || []
  if (best.length) text('Mes meilleurs restos', 80, y, 44)
  best.forEach((b, i) => text(`${i + 1}. ${b.resto.name}, ${b.resto.city}`, 80, y + 64 + i * 58, 38, 500))
  text('Trouve Ton Resto', 80, h - 70, 38, 900)
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
}
