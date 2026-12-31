// Conseils au restaurateur, tirés de ses propres chiffres. Chaque conseil dit sur quoi il s'appuie et mène à l'endroit où agir.
// En dessous d'un minimum de données, on se tait : trois visites ou deux avis ne prouvent rien.
const OpenHours = require('../models/OpenHours');
const Photo = require('../models/Photo');
const Post = require('../models/Post');
const Question = require('../models/Question');
const RestoFollow = require('../models/RestoFollow');
const RestoStat = require('../models/RestoStat');
const Review = require('../models/Review');
const SearchStat = require('../models/SearchStat');
const { normalize } = require('./placeMapping');
const { MIN_PEERS, dayKey, neighbours } = require('./stats');

const DAY = 86_400_000;
const MIN_NOTES = 5;
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_NAMES = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

const fmt = (n) => n.toFixed(1).replace('.', ',');
const many = (n, one, several = `${one}s`) => `${n} ${n > 1 ? several : one}`;
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const enumerate = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} et ${list.at(-1)}` : list[0]);

const CRITERION = {
  food: ['la cuisine', 'Relis les avis pour repérer les plats qui reviennent, et retravaille-les ou retire-les.'],
  service: ['le service', 'Regarde si les reproches tombent aux mêmes heures : il manque peut-être quelqu’un en salle à ce moment-là.'],
  place: ['le lieu', 'Bruit, place, propreté, lumière : relis les avis pour savoir ce qui gêne, puis montre les changements en photo.'],
  price: ['le rapport qualité-prix', 'Une formule du midi ou des portions mieux expliquées changent souvent cette impression, sans baisser tes prix.'],
  ingredients: ['la qualité des ingrédients', 'Si tes produits sont bons, dis d’où ils viennent dans ta description et ta FAQ.'],
};

/**
 * Règles, sans accès à la base. `level` : 'high' (à faire vite), 'medium', 'low', ou 'good' (ce qui marche).
 * @returns {{ key, level, title, text, action?: { label, to } }[]} du plus utile au moins utile
 */
function rules(f) {
  const out = [];
  const page = `/restos/${f.id}`;
  const edit = { label: 'Modifier ma fiche', to: `${page}/modifier` };
  const addPhotos = { label: 'Ajouter des photos', to: `${page}?photos=1` };
  const tip = (level, key, title, text, action) => out.push({ key, level, title, text, ...(action && { action }) });

  // ---------- des gens attendent ----------
  if (f.waiting) tip('high', 'questions', `Réponds à ${many(f.waiting, 'question')}`, 'Quelqu’un hésite peut-être à venir. Ta réponse reste dans ta FAQ et servira aux suivants.', { label: 'Répondre', to: `${page}?onglet=faq` });
  if (f.unansweredLow) {
    tip('high', 'bad_reviews', `Réponds à ${many(f.unansweredLow, 'avis mitigé', 'avis mitigés')}`, 'Une réponse calme rassure ceux qui lisent les avis avant de choisir. Remercie, explique, et dis ce que tu changes.', { label: 'Voir les avis', to: `${page}?onglet=avis` });
  } else if (f.unanswered >= 3) {
    tip('low', 'reviews', `${f.unanswered} avis attendent un mot de toi`, 'Un simple merci suffit pour un bon avis : il montre que tu lis ce qu’on t’écrit.', { label: 'Voir les avis', to: `${page}?onglet=avis` });
  }

  // ---------- la fiche ----------
  if (!f.hours) tip('high', 'hours', 'Ajoute tes horaires', 'Sans horaires, tu n’apparais pas quand quelqu’un cherche un resto « ouvert maintenant » ou « ouvert ce soir ».', edit);
  if (!f.photos) tip('high', 'photos', 'Ajoute tes premières photos', 'Ta fiche s’affiche avec un dessin d’assiette. Commence par la salle, la devanture et ton plat phare.', addPhotos);
  else if (f.photos < 3) tip('medium', 'photos', 'Ajoute encore quelques photos', `Tu n’en as ${f.photos > 1 ? 'que deux' : 'qu’une'}. Avec cinq, le fil d’accueil les fait défiler sur ta fiche.`, addPhotos);
  const missing = [[f.cuisines, 'le type de cuisine'], [f.price, 'le budget'], [f.phone || f.website, 'un téléphone ou un site'], [f.description, 'la description']].filter(([ok]) => !ok).map(([, name]) => name);
  if (missing.length) {
    const why = [!f.cuisines && 'par cuisine', !f.price && 'par budget'].filter(Boolean);
    tip(why.length ? 'medium' : 'low', 'details', 'Complète ta fiche', `Il manque ${enumerate(missing)}.${why.length ? ` Sans ça, tu disparais dès que quelqu’un filtre ${why.join(' ou ')}.` : ''}`, edit);
  }

  // ---------- les avis ----------
  const recent = f.ratings.filter((r) => r.age <= 90).map((r) => r.rating);
  const before = f.ratings.filter((r) => r.age > 90).map((r) => r.rating);
  if (recent.length >= MIN_NOTES && before.length >= MIN_NOTES) {
    const [now, then] = [mean(recent), mean(before)];
    if (now - then <= -0.5) tip('high', 'falling', 'Ta note baisse', `${fmt(now)} sur les trois derniers mois, contre ${fmt(then)} avant. Relis les avis récents : qu’est-ce qui a changé ?`, { label: 'Voir les avis', to: `${page}?onglet=avis` });
    else if (now - then >= 0.4) tip('good', 'rising', 'Ta note monte', `${fmt(now)} sur les trois derniers mois, contre ${fmt(then)} avant. Continue comme ça.`);
  }
  const noted = Object.entries(f.criteria).filter(([key, c]) => CRITERION[key] && c.count >= MIN_NOTES).sort((a, b) => a[1].average - b[1].average);
  const [weak] = noted;
  if (weak && weak[1].average <= 3.5) tip('medium', 'weak', `Point à travailler : ${CRITERION[weak[0]][0]}`, `${fmt(weak[1].average)} sur 5, d’après ${weak[1].count} avis. ${CRITERION[weak[0]][1]}`, { label: 'Voir les avis', to: `${page}?onglet=avis` });
  const strong = noted.at(-1);
  if (strong && strong[1].average >= 4.5) tip('good', 'strong', `Ton point fort : ${CRITERION[strong[0]][0]}`, `${fmt(strong[1].average)} sur 5, d’après ${strong[1].count} avis. Mets-le en avant dans ta description et tes actus.`);
  if (f.ratings.length < MIN_NOTES && (f.views >= 30 || f.eaten >= 3)) {
    tip('medium', 'few_reviews', 'Demande des avis à tes clients', `${f.views >= 30 ? `${f.views} visites sur ta fiche ce mois-ci` : `${f.eaten} membres disent être venus`}, mais ${f.ratings.length ? `seulement ${f.ratings.length} avis` : 'aucun avis'}. Propose-le en fin de repas, sans rien offrir en échange : un avis récompensé n’est plus sincère.`);
  }

  // ---------- la fréquentation ----------
  const rate = f.views >= 50 ? f.contacts / f.views : null;
  if (rate !== null && f.peerRates.length >= MIN_PEERS) {
    const usual = mean(f.peerRates);
    const percent = (n) => `${Math.round(n * 100)} %`;
    if (rate <= usual / 2) tip('medium', 'low_contact', 'On regarde ta fiche sans aller plus loin', `${percent(rate)} des visites finissent par un itinéraire, un appel ou ton site, contre ${percent(usual)} pour les restos de la même cuisine dans ta ville. De belles photos et un budget affiché aident à se décider.`, edit);
    else if (rate >= usual * 1.3) tip('good', 'high_contact', 'Ta fiche donne envie de venir', `${percent(rate)} des visites finissent par un itinéraire, un appel ou ton site, contre ${percent(usual)} pour les restos de la même cuisine dans ta ville.`);
  }
  if (f.views >= 100) {
    const top = f.byWeekday.indexOf(Math.max(...f.byWeekday));
    if (f.byWeekday[top] >= 1.6 * mean(f.byWeekday)) {
      const share = `${Math.round((f.byWeekday[top] / f.views) * 100)} % des visites de ta fiche ont lieu le ${DAY_NAMES[top]}`;
      if (f.hours && f.closedDays.includes(top)) tip('medium', 'closed_peak', `On te cherche le ${DAY_NAMES[top]}, et tu es fermé`, `${share}. Vérifie que tes horaires sont à jour, ou teste une ouverture ce jour-là.`, edit);
      else tip('low', 'peak', `Ton jour fort : le ${DAY_NAMES[top]}`, `${share}. Publie ton actu ou ton bon plan la veille.`, { label: 'Publier', to: `${page}?onglet=actus` });
    }
  }

  // ---------- la communauté ----------
  if (f.lastPost === null) tip(f.followers ? 'medium' : 'low', 'first_post', 'Publie ta première actu', f.followers ? `${f.followers > 1 ? `${f.followers} personnes suivent déjà ton resto et n’ont` : '1 personne suit déjà ton resto et n’a'} encore rien reçu.` : 'Un nouveau plat, une soirée, un bon plan : elle apparaît dans « La vie des restos », même sans abonné.', { label: 'Publier', to: `${page}?onglet=actus` });
  else if (f.lastPost > 30 && f.followers) tip('medium', 'quiet', 'Donne des nouvelles à tes abonnés', `${many(f.followers, 'personne suit', 'personnes suivent')} ton resto, et ta dernière actu a plus d’un mois.`, { label: 'Publier', to: `${page}?onglet=actus` });
  if (!f.waiting && f.faq < 3) tip('low', 'faq', 'Réponds d’avance aux questions', 'Réservation, terrasse, viande halal, livraison : ajoute deux ou trois réponses à ta FAQ, elles évitent des appels.', { label: 'Remplir ma FAQ', to: `${page}?onglet=faq` });
  if (f.wanted.length) tip('low', 'tags', 'Des mots-clés que les gens cherchent', `${enumerate(f.wanted.map((w) => `« ${w.tag} » (${w.count} recherches)`))} en un mois. Si c’est vrai chez toi, ajoute-${f.wanted.length > 1 ? 'les' : 'le'} à ta fiche.`, edit);

  const order = { high: 0, medium: 1, low: 2, good: 3 };
  return out.map((t, i) => ({ t, i })).sort((a, b) => order[a.t.level] - order[b.t.level] || a.i - b.i).map(({ t }) => t);
}

/** Rassemble les chiffres d'un resto. `stats` : ce que renvoie restoStats(). */
async function restoAdvice(resto, stats, now = new Date()) {
  const id = resto._id;
  const month = dayKey(new Date(now.getTime() - 29 * DAY));
  const [hours, photos, reviews, waiting, faq, followers, last, others, searches] = await Promise.all([
    OpenHours.findOne({ resto: id }).lean(),
    Photo.countDocuments({ resto: id }),
    Review.find({ resto: id }).select('rating date reply.text').lean(),
    Question.countDocuments({ resto: id, by_resto: false, 'answers.official': { $ne: true } }),
    Question.countDocuments({ resto: id, 'answers.official': true }),
    RestoFollow.countDocuments({ resto: id }),
    Post.findOne({ resto: id }).sort({ created_at: -1 }).select('created_at').lean(),
    neighbours(resto),
    SearchStat.aggregate([{ $match: { kind: 'tag', day: { $gte: month } } }, { $group: { _id: '$ref', count: { $sum: '$count' } } }, { $match: { count: { $gte: 10 } } }, { $sort: { count: -1, _id: 1 } }, { $limit: 20 }]),
  ]);
  const peers = await RestoStat.aggregate([
    { $match: { resto: { $in: others }, day: { $gte: month } } },
    { $group: { _id: '$resto', views: { $sum: '$views' }, contacts: { $sum: { $add: ['$phone', '$website', '$directions'] } } } },
    { $match: { views: { $gte: 30 } } },
  ]);
  const byWeekday = [0, 0, 0, 0, 0, 0, 0];
  for (const d of stats.days) byWeekday[(new Date(`${d.day}T12:00:00Z`).getUTCDay() + 6) % 7] += d.views;
  const slots = WEEKDAYS.map((d) => hours?.weekly?.[d]?.length || 0);
  const open = slots.some(Boolean);
  const sum = (...keys) => stats.days.reduce((n, d) => n + keys.reduce((m, k) => m + d[k], 0), 0);
  const mine = new Set((resto.tags || []).map(normalize));
  const unanswered = reviews.filter((r) => !r.reply?.text);
  return rules({
    id: String(id),
    hours: open,
    closedDays: open ? slots.flatMap((n, i) => (n ? [] : [i])) : [],
    photos,
    cuisines: (resto.cuisines || []).length, price: resto.price_range, phone: (resto.phone_numbers || []).length, website: resto.website, description: resto.description,
    ratings: reviews.map((r) => ({ rating: r.rating, age: (now - r.date) / DAY })),
    unanswered: unanswered.length,
    unansweredLow: unanswered.filter((r) => r.rating <= 3).length,
    criteria: resto.criteria || {},
    views: sum('views'), contacts: sum('phone', 'website', 'directions'), byWeekday,
    peerRates: peers.map((p) => p.contacts / p.views),
    eaten: stats.lists.eaten,
    waiting, faq, followers,
    lastPost: last ? (now - last.created_at) / DAY : null,
    wanted: searches.filter((s) => !mine.has(normalize(s._id))).slice(0, 3).map((s) => ({ tag: s._id, count: s.count })),
  });
}

module.exports = { restoAdvice, rules };
