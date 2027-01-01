// Quel plat dessiner pour un resto sans photo : d'après ses cuisines, puis ses mots-clés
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

export function dishOf(names = [], tags = []) {
  for (const words of [names, tags]) {
    for (const word of words) {
      const kind = KINDS.find(([, re]) => re.test(plain(word)))
      if (kind) return kind[0]
    }
  }
  return 'plate'
}
