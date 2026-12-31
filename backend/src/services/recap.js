const Cuisine = require('../models/Cuisine');
const Resto = require('../models/Resto');
const Visit = require('../models/Visit');
const { restoCards } = require('./members');
const { thisYear } = require('./stats');

const round = (n) => Math.round(n * 10) / 10;
const top = (map, n) => [...map].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).slice(0, n);
const count = (values) => values.reduce((m, v) => m.set(v, (m.get(v) || 0) + 1), new Map());

/** Bilan d'une année de journal. `detailed` (premium) ajoute le détail mois par mois, les classements et les compagnons de table. */
async function yearRecap(userId, year, detailed) {
  const visits = await Visit.find({ user: userId, day: { $gte: `${year}-01-01`, $lte: `${year}-12-31` } }).sort({ day: 1 }).lean();
  const years = (await Visit.distinct('day', { user: userId })).map((d) => Number(d.slice(0, 4)));
  const restos = await Resto.find({ _id: { $in: visits.map((v) => v.resto) } }).select('cuisines location.city').lean();
  const byId = new Map(restos.map((r) => [String(r._id), r]));
  const names = new Map((await Cuisine.find().lean()).map((c) => [String(c._id), c.cuisine_name]));
  const seen = visits.map((v) => byId.get(String(v.resto))).filter(Boolean);
  const cuisines = count(seen.flatMap((r) => (r.cuisines || []).map((c) => names.get(String(c))).filter(Boolean)));
  const rated = visits.filter((v) => v.rating);

  const recap = {
    year,
    years: [...new Set([...years, thisYear()])].sort((a, b) => b - a),
    meals: visits.length,
    restos: new Set(visits.map((v) => String(v.resto))).size,
    cities: new Set(seen.map((r) => r.location?.city?.trim().toLowerCase()).filter(Boolean)).size,
    average: rated.length ? round(rated.reduce((n, v) => n + v.rating, 0) / rated.length) : null,
    cuisine: top(cuisines, 1)[0]?.[0] || null,
  };
  if (!detailed) return recap;

  const cards = await restoCards(visits.map((v) => v.resto));
  const best = new Map();
  for (const v of rated) best.set(String(v.resto), Math.max(best.get(String(v.resto)) || 0, v.rating));
  const list = (pairs, key) => pairs.map(([id, value]) => ({ resto: cards.get(id), [key]: value })).filter((x) => x.resto);
  return {
    ...recap,
    details: {
      months: Array.from({ length: 12 }, (_, i) => visits.filter((v) => Number(v.day.slice(5, 7)) === i + 1).length),
      best: list(top(best, 5), 'rating'),
      often: list(top(count(visits.map((v) => String(v.resto))), 3).filter(([, n]) => n > 1), 'times'),
      cuisines: top(cuisines, 5).map(([name, n]) => ({ name, count: n })),
      company: top(count(visits.flatMap((v) => v.with || [])), 5).map(([name, n]) => ({ name, count: n })),
      again: visits.filter((v) => v.again).length,
    },
  };
}

module.exports = { yearRecap };
