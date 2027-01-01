// Quel plat dessiner pour un resto sans photo : d'après son nom s'il est clair, ses cuisines, puis ses mots-clés
const KINDS = [
  ['pizza', /pizz/],
  ['burger', /burger|americain|fast.?food/],
  ['sushi', /japon|sushi/],
  ['noodles', /ramen|chinois|vietnam|thai|coree|asiat|nouille|pho\b|wok/],
  ['tajine', /maroc|alger|tunis|maghreb|couscous|tajine|oriental/],
  ['wrap', /kebab|turc|taco|mexic|liban|grec|syrien|falafel|chawarma|wrap|durum|sandwich/],
  ['curry', /indien|pakistan|bangla|sri.?lank|curry|africain|senegal|ivoir|ethiop|creole|antill|caraib/],
  ['pasta', /ital|pates|pasta/],
  ['cake', /cafe|patiss|boulang|dessert|glac|crep|salon de the|brunch|petit.?dej|coffee|gauf/],
  ['salad', /vegan|veget|salad|healthy|bio\b|poke|bowl/],
  ['fish', /poisson|fruits? de mer|seafood/],
]
const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

const VAGUE = ['cake', 'salad', 'pasta', 'fish'] // « Café de la Gare » n'est pas forcément un salon de thé

export function dishOf({ name = '', tags = [] }, cuisines = []) {
  for (const words of [[name], cuisines, tags]) {
    for (const word of words) {
      const kind = KINDS.find(([key, re]) => re.test(plain(word)) && !(words[0] === name && VAGUE.includes(key)))
      if (kind) return kind[0]
    }
  }
  return 'plate'
}
