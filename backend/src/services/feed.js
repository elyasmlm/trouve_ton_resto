// Le fil « Pour toi ». MongoDB note tous les restos possibles (voir ranking.js) ; ici on choisit l'ordre final parmi les meilleurs :
// ouvert maintenant, pas déjà montré dix fois, varié, avec de temps en temps une cuisine que la personne n'essaie pas d'habitude.
const crypto = require('crypto');
const { ObjectId } = require('mongoose').Types;
const OpenHours = require('../models/OpenHours');
const Resto = require('../models/Resto');
const { isOpenAt } = require('../utils/openHours');
const { normalize } = require('./placeMapping');
const { scoreOf } = require('./ranking');
const { withFeedAds } = require('./ads');
const { readFilters, restosByIds } = require('./restoSearch');
const { tastesOf } = require('./tastes');
const { trends } = require('./trends');
const vocabulary = require('./vocabulary');

const DEPTH = 300; // au-delà, on arrive au bout du fil
const DISCOVERY_EVERY = 8;
const DISCOVERY_AT = 5; // le 6e, puis le 14e...
const TTL_MS = 30 * 60 * 1000;

const LIGHT = { name: 1, cuisines: 1, tags: 1, distance: 1, score: 1, rating: 1 };

/** Les meilleurs candidats, et à part les meilleurs restos de cuisines que la personne ne choisit pas d'habitude. */
async function candidates({ start, hasGeo }, tastes, hot, trendingOnly) {
  const hidden = [...tastes.hidden].map((id) => new ObjectId(id));
  const usual = [...tastes.cuisines].filter(([, t]) => Math.abs(t.w) >= 0.15).map(([id]) => new ObjectId(id));
  const top = (match, n) => [...(match ? [{ $match: match }] : []), { $sort: { score: -1, _id: 1 } }, { $limit: n }];
  const only = { ...(hidden.length && { $nin: hidden }), ...(trendingOnly && { $in: hot }) };
  const [found] = await Resto.aggregate([
    start,
    ...(Object.keys(only).length ? [{ $match: { _id: only } }] : []),
    { $addFields: { score: scoreOf(tastes, { hasGeo, feed: true, trending: hot }) } },
    { $project: LIGHT },
    { $facet: { best: top(null, DEPTH), other: tastes.sure ? top({ 'cuisines.0': { $exists: true }, cuisines: { $nin: usual } }, 40) : [{ $match: { _id: null } }] } },
  ]);
  return found;
}

/** Pourquoi ce resto est là, en une raison : la plus parlante. `turn` : on ne cite pas toujours le même resto aimé. */
function reasonFor(r, tastes, hot, names, turn = 0) {
  const id = String(r._id);
  if (tastes.friends.has(id)) return { type: 'friend', name: tastes.friends.get(id) };
  if (tastes.similar.has(id)) return { type: 'similar' };
  const best = (rows) => rows.filter(([, t]) => t && t.w >= 0.25).sort((a, b) => b[1].w - a[1].w)[0];
  const cuisine = best((r.cuisines || []).map((c) => [names.get(String(c)), tastes.cuisines.get(String(c))]));
  if (cuisine) {
    const [name, { source, from }] = cuisine;
    const others = source === 'liked' ? from.filter((x) => x !== r.name) : [];
    if (others.length && turn % 2 === 0) return { type: 'liked', name: others[(turn / 2) % others.length] };
    return { type: source === 'searched' ? 'searched' : 'taste', name };
  }
  const tag = best((r.tags || []).map((t) => [t, tastes.tags.get(t.toLowerCase())]));
  if (tag) return { type: 'taste', name: tag[0] };
  if (hot.has(id)) return { type: 'trending' };
  if (r.distance !== undefined && r.distance <= 800) return { type: 'near' };
  const { inside_rating: inside, inside_count: count = 1, google_rating: google } = r.rating || {};
  if ((inside >= 4.3 && count >= 3) || google >= 4.4) return { type: 'rated' };
  return null;
}

/** Met en ordre en variant : une même cuisine ou une même enseigne ne s'enchaîne pas. */
function arrange(best, other) {
  const placed = [];
  const recent = [];
  const brands = new Map();
  const pool = [...best];
  const spare = [...other];
  const cost = (r) => {
    const repeats = recent.filter((c) => c.some((x) => r.kinds.includes(x))).length;
    return r.score - 0.9 * repeats - 3 * (brands.get(r.brand) || 0);
  };
  const take = (list) => {
    let [index, top] = [0, -Infinity];
    // la liste est triée : au-delà de quelques dizaines, plus personne ne peut rattraper le premier
    for (let i = 0; i < Math.min(list.length, 60); i += 1) {
      const value = cost(list[i]);
      if (value > top) [index, top] = [i, value];
    }
    return list.splice(index, 1)[0];
  };
  const used = new Set();
  while (pool.length || spare.length) {
    const discover = spare.length > 0 && placed.length % DISCOVERY_EVERY === DISCOVERY_AT;
    if (!discover && !pool.length) break;
    const r = take(discover ? spare : pool);
    if (used.has(String(r._id))) continue;
    used.add(String(r._id));
    placed.push(discover ? { ...r, discover: true } : r);
    recent.push(r.kinds);
    if (recent.length > 3) recent.shift();
    brands.set(r.brand, (brands.get(r.brand) || 0) + 1);
  }
  return placed;
}

async function build(query, user) {
  const [filters, tastes, { hot }, cuisines] = await Promise.all([readFilters(query), tastesOf(user), trends(), vocabulary.cuisines()]);
  const names = new Map(cuisines.map((c) => [String(c.id), c.name]));
  const { best, other } = await candidates(filters, tastes, hot, query.trending === '1');
  const all = [...best, ...other];
  const hours = new Map((await OpenHours.find({ resto: { $in: all.map((r) => r._id) } }).lean()).map((h) => [String(h.resto), h]));
  const prepare = (r) => {
    const open = isOpenAt(hours.get(String(r._id)));
    return { ...r, brand: normalize(r.name), kinds: (r.cuisines || []).map(String), score: r.score + (open === true ? 0.8 : open === false ? -0.8 : 0) - (tastes.seen.get(String(r._id)) || 0) };
  };
  const ready = (rows) => rows.map(prepare).sort((a, b) => b.score - a.score);
  const hotSet = new Set(hot.map(String));
  return arrange(ready(best), ready(other)).map((r, i) => {
    const why = r.discover ? { type: 'discover' } : reasonFor(r, tastes, hotSet, names, i);
    return { _id: r._id, distance: r.distance, ...(why && { why }) };
  });
}

// L'ordre est décidé une fois, à l'ouverture du fil : la suite ne se mélange pas pendant qu'on défile
const opened = new Map(); // jeton -> { at, owner, list }

async function feedPage(query, user, ip) {
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || 8, 1), 30);
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  const owner = user ? String(user._id) : '';
  let token = String(query.feed || '');
  let session = opened.get(token);
  if (page === 1 || !session || session.owner !== owner || Date.now() - session.at > TTL_MS) {
    for (const [key, s] of opened) if (Date.now() - s.at > TTL_MS || opened.size > 1000) opened.delete(key);
    token = crypto.randomUUID();
    session = { at: Date.now(), owner, list: await withFeedAds(await build(query, user), query, { user, ip }) };
    opened.set(token, session);
  }
  const slice = session.list.slice((page - 1) * limit, page * limit);
  const restos = await restosByIds(slice.map((r) => r._id));
  return {
    items: slice.filter((r) => restos.has(String(r._id))).map((r) => ({ ...restos.get(String(r._id)), ...(r.distance !== undefined && { distance: r.distance }), ...(r.why && { why: r.why }), ...(r.ad && { ad: r.ad }) })),
    feed: token, page, limit, total: session.list.length, pages: Math.ceil(session.list.length / limit),
  };
}

module.exports = { feedPage, arrange, reasonFor };
