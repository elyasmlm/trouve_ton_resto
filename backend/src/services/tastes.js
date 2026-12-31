// Les goûts d'un membre : ce qu'il a coché, corrigé par ce qu'il fait vraiment (repas, avis, listes, votes, fiches ouvertes, recherches).
// Tout s'explique avec une phrase simple (« parce que tu as aimé X ») : pas de boîte noire.
const Follow = require('../models/Follow');
const List = require('../models/List');
const Outing = require('../models/Outing');
const Resto = require('../models/Resto');
const RestoFollow = require('../models/RestoFollow');
const Review = require('../models/Review');
const Signal = require('../models/Signal');
const User = require('../models/User');
const Visit = require('../models/Visit');
const { canSeeJournal } = require('./members');
const { normalize } = require('./placeMapping');
const { learns, PRIVATE_TAG } = require('./signals');

const DAY = 86_400_000;
const TTL_MS = 2 * 60 * 1000;
const LIKED = 1.5; // à partir de ce total, on considère que le resto a plu
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const age = (date, halfLife) => 0.5 ** (Math.max(0, Date.now() - new Date(date || Date.now()).getTime()) / DAY / halfLife);
const zone = (resto) => (resto.location?.zip || '').slice(0, 2); // le département : assez large pour couvrir une agglomération

const EMPTY = () => ({ cuisines: new Map(), tags: new Map(), prices: new Map(), zones: new Map(), liked: new Set(), disliked: new Set(), known: new Set(), seen: new Map(), friends: new Map(), similar: new Set(), actions: 0 });

/** Tout ce que la personne a fait avec des restos, avec un poids : positif si ça lui a plu, négatif sinon. */
async function restoEvents(user) {
  const id = user._id;
  const [reviews, visits, lists, outings, signals, follows] = await Promise.all([
    Review.find({ user: id }).select('resto rating date').lean(),
    Visit.find({ user: id }).select('resto rating again created_at').sort({ created_at: -1 }).limit(500).lean(),
    List.find({ user: id }).select('type restos').lean(),
    Outing.find({ [`choices.votes.${id}`]: { $exists: true } }).select('choices created_at').sort({ created_at: -1 }).limit(100).lean(),
    Signal.find({ user: id, kind: { $in: ['resto', 'cuisine', 'tag'] } }).sort({ at: -1 }).limit(1500).lean(),
    RestoFollow.distinct('resto', { user: id }),
  ]);
  const events = [];
  const known = new Set();
  const add = (resto, w) => events.push([String(resto), w]);
  const meal = (r) => (r - 3) * 1.5; // 5 étoiles : +3 ; 3 étoiles : ni oui ni non ; 1 étoile : -3
  for (const r of reviews) add(r.resto, meal(r.rating) * age(r.date, 365));
  for (const v of visits) add(v.resto, ((v.rating ? meal(v.rating) : 0.8) + (v.again === true ? 1 : v.again === false ? -1 : 0)) * age(v.created_at, 365));
  for (const r of user.profile?.favorites || []) add(r, 4);
  for (const r of follows) add(r, 1.5);
  for (const l of lists) for (const r of l.restos) add(r, { wishlist: 2, eatenlist: 0.4, custom: 1.5 }[l.type]);
  // un « non » dans un groupe dépend souvent du moment : il compte peu
  for (const o of outings) for (const c of o.choices) if (c.votes?.[id]) add(c.resto, { yes: 1, maybe: 0.3, no: -0.7 }[c.votes[id]] * age(o.created_at, 90));
  for (const s of signals) {
    if (s.kind !== 'resto') continue;
    const interest = 0.35 * Math.min(s.opens || 0, 4) + 0.9 * Math.min(s.contacts || 0, 3) + 0.2 * Math.min(s.lingers || 0, 3);
    const ignored = !s.opens && !s.contacts && !s.lingers && s.seen >= 3 ? -0.2 : 0;
    if (interest || ignored) add(s.ref, (interest + ignored) * age(s.at, 45));
  }
  for (const x of [...reviews, ...visits]) known.add(String(x.resto));
  for (const l of lists) for (const r of l.restos) known.add(String(r));
  return { events, known, signals };
}

/** Restos aimés par au moins deux membres qui aiment les mêmes restos que moi. */
async function likedByAlike(user, liked) {
  if (liked.length < 2) return [];
  const good = { $or: [{ rating: { $gte: 4 } }, { again: true }] };
  const fans = async (restos) => {
    const [reviews, visits, lists] = await Promise.all([
      Review.find({ resto: restos, rating: { $gte: 4 }, user: { $ne: user._id } }).select('user resto').limit(5000).lean(),
      Visit.find({ resto: restos, ...good, user: { $ne: user._id } }).select('user resto').limit(5000).lean(),
      List.find({ restos, type: 'wishlist', user: { $ne: user._id } }).select('user restos').limit(2000).lean(),
    ]);
    return [...reviews, ...visits, ...lists.flatMap((l) => l.restos.map((resto) => ({ user: l.user, resto })))];
  };
  const mine = new Set(liked.map(String));
  const shared = new Map();
  for (const { user: u, resto } of await fans({ $in: liked })) {
    if (!mine.has(String(resto))) continue;
    if (!shared.has(String(u))) shared.set(String(u), new Set());
    shared.get(String(u)).add(String(resto));
  }
  const close = [...shared].filter(([, set]) => set.size >= 2).sort((a, b) => b[1].size - a[1].size).slice(0, 50).map(([u]) => u);
  if (close.length < 2) return [];
  // qui a coupé l'apprentissage ne sert pas non plus à conseiller les autres
  const alike = await User.distinct('_id', { _id: { $in: close }, learning: { $ne: false } });
  const [reviews, visits] = await Promise.all([
    Review.find({ user: { $in: alike }, rating: { $gte: 4 } }).select('user resto').lean(),
    Visit.find({ user: { $in: alike }, ...good }).select('user resto').lean(),
  ]);
  const count = new Map();
  for (const { user: u, resto } of [...reviews, ...visits]) {
    if (mine.has(String(resto))) continue;
    if (!count.has(String(resto))) count.set(String(resto), new Set());
    count.get(String(resto)).add(String(u));
  }
  return [...count].filter(([, set]) => set.size >= 2).sort((a, b) => b[1].size - a[1].size).slice(0, 100).map(([r]) => r);
}

/** Restos adorés par les membres suivis, avec ce que chacun accepte de montrer. */
async function lovedByFriends(user) {
  const followed = await User.find({ _id: { $in: await Follow.distinct('member', { follower: user._id }) } }).select('username profile.journal_visibility').lean();
  if (!followed.length) return new Map();
  const back = new Set((await Follow.distinct('follower', { member: user._id })).map(String));
  const open = followed.filter((u) => canSeeJournal(u, { me: false, friends: back.has(String(u._id)) }));
  const names = new Map(followed.map((u) => [String(u._id), u.username]));
  const [reviews, visits] = await Promise.all([
    Review.find({ user: { $in: followed.map((u) => u._id) }, rating: { $gte: 4 } }).select('user resto').sort({ date: -1 }).limit(100).lean(),
    Visit.find({ user: { $in: open.map((u) => u._id) }, rating: { $gte: 4 } }).select('user resto').sort({ created_at: -1 }).limit(100).lean(),
  ]);
  return new Map([...visits, ...reviews].map((x) => [String(x.resto), names.get(String(x.user))]));
}

async function learn(user) {
  const out = EMPTY();
  const { events, known, signals } = await restoEvents(user);
  const totals = new Map();
  for (const [resto, w] of events) totals.set(resto, clamp((totals.get(resto) || 0) + w, -4, 4));
  const restos = await Resto.find({ _id: { $in: [...totals.keys()] } }).select('name cuisines tags price_range location.zip').lean();

  const push = (map, key, w, extra) => {
    const row = map.get(key) || { w: 0, from: [] };
    row.w += w;
    if (extra?.from) row.from.push({ name: extra.from, w });
    if (extra?.searched) row.searched = true;
    map.set(key, row);
  };
  for (const r of restos) {
    const w = totals.get(String(r._id));
    const from = w >= LIKED ? r.name : undefined;
    const cuisines = r.cuisines || [];
    for (const c of cuisines) push(out.cuisines, String(c), w / Math.sqrt(cuisines.length), { from });
    for (const t of r.tags || []) if (!PRIVATE_TAG.test(normalize(t))) push(out.tags, t.toLowerCase(), w * 0.5, { from });
    if (r.price_range && w > 0) push(out.prices, r.price_range, w);
    if (zone(r) && w > 0) push(out.zones, zone(r), w);
    if (w >= LIKED) out.liked.add(String(r._id));
    if (w <= -LIKED) out.disliked.add(String(r._id));
  }
  for (const s of signals) {
    if (s.kind === 'resto') {
      // déjà montré (ou déjà ouvert) récemment : on laisse la place aux autres, et il revient quelques jours plus tard
      const tired = Math.min(2.5, 0.7 * (s.seen || 0)) * age(s.seen_at, 4) + (s.opened_at ? 1 * age(s.opened_at, 4) : 0);
      if (tired > 0.1) out.seen.set(String(s.ref), tired);
    } else {
      push(s.kind === 'cuisine' ? out.cuisines : out.tags, String(s.ref), 0.8 * Math.min(s.searches || 0, 5) * age(s.at, 45), { searched: true });
    }
  }
  for (const map of [out.cuisines, out.tags]) for (const row of map.values()) row.from = row.from.sort((a, b) => b.w - a.w).slice(0, 4).map((f) => f.name);
  out.known = known;
  out.actions = totals.size + signals.filter((s) => s.kind !== 'resto').length;
  [out.friends, out.similar] = await Promise.all([lovedByFriends(user), likedByAlike(user, [...out.liked]).then((l) => new Set(l))]);
  return out;
}

const cache = new Map(); // identifiant -> { at, value } ; recalculé toutes les deux minutes, pas à chaque frappe
const forgetTastes = (userId) => (userId ? cache.delete(String(userId)) : cache.clear());

function learned(user) {
  if (!learns(user)) return EMPTY();
  const key = String(user._id);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  if (cache.size > 2000) cache.clear();
  const value = learn(user).catch((err) => {
    cache.delete(key);
    throw err;
  });
  cache.set(key, { at: Date.now(), value });
  return value;
}

/**
 * Goûts prêts à classer : pour chaque cuisine, mot-clé et budget, une affinité de -1 (à éviter) à 1 (adoré).
 * `source` dit d'où elle vient : 'chosen' (coché), 'liked' (déduit de restos aimés, `from` cite les préférés), 'searched'.
 */
async function tastesOf(user) {
  if (!user) return combine({}, EMPTY(), []);
  const [known, choices] = await Promise.all([learned(user), Signal.find({ user: user._id, kind: { $in: ['hidden', 'muted_cuisine', 'muted_tag', 'hidden_ad'] } }).lean()]);
  return combine(user.preferences || {}, known, choices);
}

function combine(prefs, known, choices) {
  // qui coche tout n'a rien dit de ses goûts : chaque case pèse moins quand il y en a beaucoup
  const chosenWeight = (list, max) => 0.8 * Math.min(1, max / Math.max(1, list.length));
  const merge = (rows, chosen, max, scale, muted) => {
    const map = new Map();
    for (const [key, row] of rows) map.set(key, { w: Math.tanh(row.w / scale), source: row.from?.length ? 'liked' : row.searched && row.w > 0 ? 'searched' : 'seen', from: row.from });
    for (const key of chosen.map(String)) {
      const row = map.get(key) || { w: 0 };
      map.set(key, { ...row, w: clamp(row.w + chosenWeight(chosen, max), -1, 1), source: row.from?.length ? 'liked' : 'chosen' });
    }
    for (const key of muted) map.set(key, { w: -1, source: 'muted' });
    return map;
  };
  const picked = (kind) => choices.filter((c) => c.kind === kind).map((c) => String(c.ref));
  const top = Math.max(1, ...[...known.zones.values()].map((z) => z.w));
  const cuisines = merge(known.cuisines, prefs.cuisines || [], 8, 4, picked('muted_cuisine'));
  return {
    cuisines,
    tags: merge(known.tags, (prefs.tags || []).map((t) => t.toLowerCase()), 8, 4, picked('muted_tag')),
    prices: merge(known.prices, prefs.price_ranges || [], 4, 6, []),
    zones: new Map([...known.zones].map(([z, row]) => [z, Math.min(1, row.w / 3) * (row.w / top)])),
    liked: known.liked, disliked: known.disliked, known: known.known, seen: known.seen, friends: known.friends, similar: known.similar,
    hidden: new Set(picked('hidden')),
    ads: new Set(picked('hidden_ad')), // restos sponsorisés masqués
    actions: known.actions,
    sure: [...cuisines.values()].some((c) => c.w >= 0.3), // assez de goûts connus pour oser autre chose de temps en temps
  };
}

/** Les goûts d'un groupe : la moyenne de tous, mais ce qu'un seul membre évite pèse sur tout le monde. */
function mergeTastes(list) {
  const blend = (key) => {
    const out = new Map();
    for (const id of new Set(list.flatMap((t) => [...t[key].keys()]))) {
      const weights = list.map((t) => t[key].get(id)?.w || 0);
      out.set(id, { w: Math.min(0, ...weights) + weights.reduce((n, w) => n + Math.max(0, w), 0) / list.length, source: 'chosen' });
    }
    return out;
  };
  const union = (key) => new Set(list.flatMap((t) => [...t[key]]));
  return { ...combine({}, EMPTY(), []), cuisines: blend('cuisines'), tags: blend('tags'), prices: blend('prices'), disliked: new Set([...union('disliked'), ...union('hidden')]) };
}

module.exports = { tastesOf, mergeTastes, forgetTastes };
