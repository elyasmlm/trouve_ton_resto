// Comprend une envie écrite normalement : « pizza pas cher ouverte ce soir à Lyon ».
// Les expressions connues (prix, moment, régime, proximité...) deviennent des filtres ; ce qui reste est cherché mot par mot.
// Fonctions pures : aucun accès à la base (voir restoSearch.js et vocabulary.js).
const { normalize } = require('./placeMapping');

const DAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const TZ = 'Europe/Paris';

// Date réelle correspondant à une heure de Paris, `offset` jours après aujourd'hui
function parisTime(now, offset, hours, minutes) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(now.getTime() + offset * 86_400_000));
  const guess = new Date(`${day}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00Z`);
  const shown = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(guess);
  const [h, m] = shown.split(':').map(Number);
  let shift = h * 60 + m - (hours * 60 + minutes); // décalage de Paris, heure d'été comprise
  if (shift < 0) shift += 1440;
  return new Date(guess.getTime() - shift * 60_000);
}
const weekday = (now) => (new Date(`${new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(now)}T12:00:00Z`).getUTCDay() + 6) % 7;

const MOMENTS = { midi: [12, 30], soir: [20, 0], matin: [9, 0] };
const at = (now, offset, moment) => parisTime(now, offset, ...MOMENTS[moment]);

const RULES = [
  [/\b(pas (?:trop )?chere?s?|petits? prix|petit budget|economiques?|bon marche|abordables?|budget etudiant)\b/, () => ({ cheap: true, label: 'pas cher' })],
  [/\b(gastronomiques?|gastro|haut de gamme|grande table)\b/, () => ({ prices: ['€€€', '€€€€'], label: 'haut de gamme' })],
  [new RegExp(`\\b(?:ouverte?s? )?(?:le |ce )?(${DAYS.join('|')})(?: (midi|soir|matin))?\\b`), (m, now) => ({
    openAt: at(now, (DAYS.indexOf(m[1]) - weekday(now) + 7) % 7, m[2] || 'midi'), label: `ouvert ${m[1]}${m[2] ? ` ${m[2]}` : ''}` })],
  [/\b(?:ouverte?s? )?demain(?: (midi|soir|matin))?\b/, (m, now) => ({ openAt: at(now, 1, m[1] || 'midi'), label: `ouvert demain${m[1] ? ` ${m[1]}` : ''}` })],
  [/\b(?:ouverte?s? )?(?:ce|cet) (midi|soir|matin)\b/, (m, now) => ({ openAt: at(now, 0, m[1]), label: `ouvert ce ${m[1]}` })],
  [/\b(?:ouverte?s? )?(?:tard(?: le soir)?|apres minuit|toute la nuit)\b/, (m, now) => ({ openAt: parisTime(now, 0, 23, 30), label: 'ouvert tard' })],
  [/\b(?:ouverte?s?(?: (?:maintenant|en ce moment))?|maintenant|en ce moment|tout de suite)\b/, (m, now) => ({ openAt: now, label: 'ouvert maintenant' })],
  [/\bhalal\b/, () => ({ halal: true, label: 'halal' })],
  [/\b(pesc[eo] ?(?:vege)?tari(?:en|enne|an)s?)\b/, () => ({ pescetarian: true, label: 'pescétarien' })],
  [/\b(vegetarien(?:ne)?s?|vege|veggie|vegan(?:e)?s?|sans viande)\b/, () => ({ vegan: true, label: 'végé' })],
  [/\b((?:pres|proches?|autour|a cote) de (?:moi|chez moi|ici)|a proximite|dans le coin|a cote|les? plus proches?)\b/, () => ({ near: true, label: 'près de toi' })],
  [/\b((?:les? |la )?(?:meilleure?s?|mieux notee?s?|bien notee?s?)|top)\b/, () => ({ best: true, label: 'les mieux notés' })],
];

// Mots qui n'apportent rien à la recherche (« j'ai envie d'un bon resto avec... »)
const STOP = new Set(('a ai aime aller au aussi aux avec bien bon bonne bonnes bons c ce cet cette chercher cherche chose chouette d dans de des du elle en endroit entre envie est et faim il ils ici j je l la le les lieu '
  + 'manger me mieux moi mon n ne nous on ou par petit petite plat pour pourquoi qu que quelque quelqu qui resto restos restaurant restaurants s sans se si soit son sur sympa t ta te ton trouve trouver truc trucs tu un une veut veux voudrais y').split(' '));

// Mots courants -> ce qu'ils désignent dans l'appli (cuisines et mots-clés). `pizzeria` trouve aussi une « pizza » en mot-clé.
const SYNONYMS = {
  pizzeria: { words: ['pizza'] },
  pizza: { words: ['pizzeria'] },
  sushi: { cuisines: ['Japonaise'] }, maki: { cuisines: ['Japonaise'] }, ramen: { words: ['ramen'], cuisines: ['Japonaise'] }, jap: { cuisines: ['Japonaise'] },
  pate: { cuisines: ['Italienne'] }, pasta: { cuisines: ['Italienne'] }, lasagne: { cuisines: ['Italienne'] },
  kebab: { cuisines: ['Turque'] }, doner: { words: ['kebab'], cuisines: ['Turque'] }, grec: { words: ['kebab'], cuisines: ['Grecque', 'Turque'] },
  tacos: { cuisines: ['Mexicaine'] }, burrito: { cuisines: ['Mexicaine'] },
  couscous: { cuisines: ['Marocaine', 'Algérienne', 'Tunisienne'] }, tajine: { cuisines: ['Marocaine'] }, maghrebin: { cuisines: ['Marocaine', 'Algérienne', 'Tunisienne'] },
  curry: { cuisines: ['Indienne', 'Thaïlandaise'] }, naan: { cuisines: ['Indienne'] }, tandoori: { cuisines: ['Indienne'] },
  pho: { cuisines: ['Vietnamienne'] }, bobun: { cuisines: ['Vietnamienne'] }, wok: { cuisines: ['Chinoise'] }, bibimbap: { cuisines: ['Coréenne'] },
  asiatique: { cuisines: ['Chinoise', 'Japonaise', 'Thaïlandaise', 'Vietnamienne', 'Coréenne'] },
  steak: { words: ['grillades'], cuisines: ['Américaine'] }, viande: { words: ['grillades'], cuisines: ['Américaine'] }, grillade: { words: ['grillades'] },
  smash: { cuisines: ['Burger'] }, hamburger: { cuisines: ['Burger'] }, poisson: { cuisines: ['Fruits de mer'] },
  mezze: { cuisines: ['Libanaise'] }, falafel: { cuisines: ['Libanaise'] }, galette: { cuisines: ['Crêperie'] },
  glace: { words: ['glacier'] }, emporter: { words: ['emporter'] }, livre: { words: ['livraison'] },
};
const singular = (w) => (w.length > 3 && w.endsWith('s') && !SYNONYMS[w] ? w.slice(0, -1) : w);
const synonymsOf = (word) => SYNONYMS[word] || SYNONYMS[singular(word)] || null;

/**
 * @returns {{ tokens: string[], empty: boolean, labels: string[], cheap?, prices?, openAt?, halal?, vegan?, pescetarian?, near?, best? }}
 * `empty` : la saisie ne contient aucun mot exploitable (par exemple « .* »)
 */
function parseIntent(q, now = new Date()) {
  let text = normalize(String(q || '').slice(0, 100));
  const out = { tokens: [], labels: [], empty: !text };
  for (const [re, build] of RULES) {
    const m = text.match(re);
    if (!m) continue;
    const { label, ...found } = build(m, now);
    if (found.openAt && out.openAt) continue; // « ouvert ce soir » : le premier moment compris l'emporte
    Object.assign(out, found);
    out.labels.push(label);
    text = text.replace(re, ' ');
  }
  const words = text.split(' ').filter(Boolean);
  const useful = words.filter((w) => !STOP.has(w));
  // « le » ou « a » seuls : on est sans doute en train de taper un nom
  out.tokens = (useful.length || out.labels.length || words.length > 2 ? useful : words).slice(0, 8);
  return out;
}

// Distance entre deux mots, en comptant une inversion de lettres comme une seule faute ; s'arrête au-delà de `max`
function typoDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let [before, prev] = [null, Array.from({ length: b.length + 1 }, (_, i) => i)];
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const same = a[i - 1] === b[j - 1];
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    if (Math.min(...row) > max) return max + 1;
    [before, prev] = [prev, row];
  }
  return prev[b.length];
}

// Le mot connu le plus proche d'un mot inconnu, ou null. `words` : Map mot -> nombre d'apparitions.
function closestWord(word, words) {
  if (word.length < 4 || /\d/.test(word)) return null;
  const max = word.length >= 8 ? 2 : 1;
  let best = null;
  for (const [candidate, count] of words) {
    if (candidate.length < 4) continue;
    const d = typoDistance(word, candidate, max);
    if (d > max) continue;
    const score = d * 1000 + (candidate[0] === word[0] ? 0 : 500) - Math.min(count, 400);
    if (!best || score < best.score) best = { candidate, score };
  }
  return best?.candidate ?? null;
}

module.exports = { parseIntent, synonymsOf, closestWord, typoDistance, SYNONYMS };
