// Ce qui marche en ce moment, d'après ce que font vraiment les gens : fiches vues, itinéraires et appels, listes, repas, recherches.
// Tant qu'il ne se passe pas grand-chose, on complète avec ce qui est le plus présent dans le catalogue.
const Resto = require('../models/Resto');
const RestoStat = require('../models/RestoStat');
const Review = require('../models/Review');
const SearchStat = require('../models/SearchStat');
const Visit = require('../models/Visit');
const { restoCards } = require('./members');
const { dayKey } = require('./stats');
const vocabulary = require('./vocabulary');

const DAY = 86_400_000;
const DAYS = 28;
const RECENT = 7;
const TTL_MS = 5 * 60 * 1000;
const HOT_POINTS = 10;
const RISING_POINTS = 10;

// Les vues comptent peu, et de moins en moins : recharger une page en boucle ne fait pas une tendance
const statPoints = (s) => 2 * Math.sqrt(s.views || 0) + 3 * Math.min(5, (s.phone || 0) + (s.website || 0) + (s.directions || 0)) + 4 * Math.min(5, s.saves || 0);

async function compute(now = Date.now()) {
  const since = new Date(now - DAYS * DAY);
  const [stats, visits, reviews, searches, tagRows, cuisineRows] = await Promise.all([
    RestoStat.find({ day: { $gte: dayKey(since) } }).lean(),
    Visit.find({ created_at: { $gte: since }, $or: [{ rating: { $gte: 3 } }, { rating: { $exists: false } }] }).select('user resto created_at').lean(),
    Review.find({ date: { $gte: since }, rating: { $gte: 3 } }).select('user resto date').lean(),
    SearchStat.find({ day: { $gte: dayKey(since) } }).lean(),
    vocabulary.tagCounts(),
    vocabulary.cuisineCounts(),
  ]);

  const restos = new Map(); // identifiant -> { hot, views, people, recent, before }
  const at = (id) => restos.get(String(id)) || restos.set(String(id), { hot: 0, views: 0, people: new Set(), recent: 0, before: 0 }).get(String(id));
  const add = (row, points, when) => {
    const days = Math.max(0, (now - when) / DAY);
    row.hot += points * 0.5 ** (days / 4);
    if (days < RECENT) row.recent += points;
    else row.before += points;
  };
  for (const s of stats) {
    const row = at(s.resto);
    row.views += s.views || 0;
    add(row, statPoints(s), new Date(`${s.day}T12:00:00Z`));
  }
  // un repas noté dans le journal et dans un avis ne compte qu'une fois par personne
  const meals = new Set();
  for (const m of [...visits, ...reviews]) {
    const key = `${m.user} ${m.resto}`;
    if (meals.has(key)) continue;
    meals.add(key);
    const row = at(m.resto);
    row.people.add(String(m.user));
    add(row, 6, m.created_at || m.date);
  }

  const docs = await Resto.find({ _id: { $in: [...restos.keys()] }, status: { $ne: 'rejected' } }).select('cuisines tags').lean();
  const heat = { cuisine: new Map(), tag: new Map() };
  const warm = (kind, key, recent, before) => {
    const row = heat[kind].get(key) || { recent: 0, before: 0 };
    row.recent += recent;
    row.before += before;
    heat[kind].set(key, row);
  };
  for (const d of docs) {
    const { recent, before } = restos.get(String(d._id));
    const share = Math.max(1, (d.cuisines || []).length);
    for (const c of d.cuisines || []) warm('cuisine', String(c), recent / share, before / share);
    for (const t of new Set((d.tags || []).map((x) => x.toLowerCase()))) warm('tag', t, recent / 2, before / 2);
  }
  const lastWeek = dayKey(new Date(now - (RECENT - 1) * DAY));
  for (const s of searches) warm(s.kind, String(s.ref), s.day >= lastWeek ? 2 * s.count : 0, s.day < lastWeek ? 2 * s.count : 0);

  // d'abord ce qui bouge, puis le catalogue. « En hausse » : a grandi au moins deux fois plus vite que l'ensemble ;
  // un jour où toute l'appli est plus fréquentée ne met donc pas tout en hausse.
  const rank = (rows, kind, key, max) => {
    const sum = (when) => [...heat[kind].values()].reduce((n, r) => n + r[when], 0);
    const growth = sum('before') ? sum('recent') / sum('before') : Infinity;
    return rows
      .map((r, i) => ({ r, i, ...(heat[kind].get(key(r)) || { recent: 0, before: 0 }) }))
      .sort((a, b) => (b.recent >= RISING_POINTS ? b.recent : 0) - (a.recent >= RISING_POINTS ? a.recent : 0) || a.i - b.i)
      .slice(0, max)
      .map(({ r, recent, before }) => ({ ...r, ...(recent >= RISING_POINTS && growth !== Infinity && recent >= 2 * before * growth && { rising: true }) }));
  };

  // un resto est « en vogue » s'il intéresse plusieurs personnes, pas une seule très active
  const shown = new Set(docs.map((d) => String(d._id)));
  const hot = [...restos].filter(([id, r]) => shown.has(id) && r.hot >= HOT_POINTS && (r.people.size >= 2 || r.views >= 10)).sort((a, b) => b[1].hot - a[1].hot).slice(0, 200).map(([id]) => id);
  return {
    tags: rank(tagRows, 'tag', (t) => t.tag, 10).map(({ tag, count, rising }) => ({ tag, count, ...(rising && { rising }) })),
    cuisines: rank(cuisineRows, 'cuisine', (c) => String(c._id), 6),
    hot: docs.length ? hot.map((id) => docs.find((d) => String(d._id) === id)._id) : [],
  };
}

let cache = { at: 0, value: null };
function trends() {
  if (!cache.value || Date.now() - cache.at > TTL_MS) {
    const value = compute().catch((err) => {
      cache = { at: 0, value: null };
      throw err;
    });
    cache = { at: Date.now(), value };
  }
  return cache.value;
}
const clearTrends = () => (cache = { at: 0, value: null });

/** Les restos en vogue, les plus proches d'abord connus : autour d'un point si on en a un. */
async function hotRestos({ lat, lng, radius = 25 } = {}, max = 5) {
  const { hot } = await trends();
  const near = lat === undefined ? hot : await Resto.distinct('_id', { _id: { $in: hot }, geo: { $geoWithin: { $centerSphere: [[lng, lat], radius / 6378.1] } } });
  const keep = new Set(near.map(String));
  const chosen = hot.filter((id) => keep.has(String(id))).slice(0, max);
  const cards = await restoCards(chosen);
  return chosen.map((id) => cards.get(String(id))).filter(Boolean);
}

module.exports = { trends, hotRestos, clearTrends };
