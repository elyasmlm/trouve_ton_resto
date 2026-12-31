const Cuisine = require('../models/Cuisine');
const Resto = require('../models/Resto');
const { normalize } = require('./placeMapping');
const { SYNONYMS, synonymsOf } = require('./searchIntent');

// Listes calculées sur tout le catalogue, gardées quelques minutes : les recalculer à chaque frappe serait trop lent.
const TTL_MS = 5 * 60 * 1000;
function cached(load) {
  let value;
  let at = 0;
  const get = () => {
    if (!value || Date.now() - at > TTL_MS) {
      at = Date.now();
      value = load().catch((err) => {
        value = undefined;
        throw err;
      });
    }
    return value;
  };
  get.clear = () => (value = undefined);
  return get;
}

const visible = { status: { $ne: 'rejected' } };

const cuisines = cached(async () => (await Cuisine.find().select('cuisine_name').lean()).map((c) => ({ id: c._id, name: c.cuisine_name, norm: normalize(c.cuisine_name) })));

const tagCounts = cached(async () =>
  (await Resto.aggregate([{ $match: visible }, { $unwind: '$tags' }, { $group: { _id: { $toLower: '$tags' }, count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }])).map((t) => ({ tag: t._id, count: t.count, norm: normalize(t._id) }))
);

const cuisineCounts = cached(async () => {
  const [names, counts] = await Promise.all([cuisines(), Resto.aggregate([{ $match: visible }, { $unwind: '$cuisines' }, { $group: { _id: '$cuisines', count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }])]);
  const byId = new Map(names.map((c) => [String(c.id), c.name]));
  return counts.filter((c) => byId.has(String(c._id))).map((c) => ({ _id: c._id, name: byId.get(String(c._id)), count: c.count }));
});

// Tous les mots du catalogue, pour corriger les fautes de frappe
const words = cached(async () => {
  const rows = await Resto.aggregate([{ $match: visible }, { $unwind: '$search_words' }, { $group: { _id: '$search_words', n: { $sum: 1 } } }]);
  const map = new Map(rows.map((r) => [r._id, r.n]));
  for (const c of await cuisines()) for (const w of c.norm.split(' ')) map.set(w, (map.get(w) || 0) + 50);
  for (const w of Object.keys(SYNONYMS)) map.set(w, (map.get(w) || 0) + 50);
  return map;
});

/** Cuisines désignées par un mot : son début (« itali »), ou un plat connu (« ramen »). `known` : la liste renvoyée par cuisines(). */
function cuisinesFor(token, known) {
  const wanted = (synonymsOf(token)?.cuisines || []).map(normalize);
  return known.filter((c) => wanted.includes(c.norm) || (token.length >= 3 && c.norm.startsWith(token.replace(/s$/, '')))).map((c) => c.id);
}

const clearVocabulary = () => [cuisines, tagCounts, cuisineCounts, words].forEach((f) => f.clear());

module.exports = { cuisines, cuisinesFor, tagCounts, cuisineCounts, words, clearVocabulary };
