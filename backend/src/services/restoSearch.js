const mongoose = require('mongoose');
const Resto = require('../models/Resto');
const Cuisine = require('../models/Cuisine');
const OpenHours = require('../models/OpenHours');
const Photo = require('../models/Photo');
const { openState, openFilter } = require('../utils/openHours');
const { httpError } = require('../middleware/auth');
const { normalize } = require('./placeMapping');
const { parseIntent, synonymsOf, closestWord } = require('./searchIntent');
const { scoreOf } = require('./ranking');
const { tastesOf } = require('./tastes');
const vocabulary = require('./vocabulary');

const CLUSTER_ABOVE = 60; // carte : au-delà, les points proches sont regroupés
const CLUSTER_PX = 64;
const RATING_AVG = { $avg: ['$rating.google_rating', '$rating.tripadvisor_rating', '$rating.inside_rating'] };
const SORTS = ['for_you', 'distance', 'rating', 'recent', 'name', 'price_asc', 'price_desc'];

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const list = (v) =>
  v === undefined || v === '' ? [] : [].concat(v).join(',').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 50);
const bool = (v) => (v === 'true' || v === '1' ? true : v === 'false' || v === '0' ? false : undefined);

function num(v, name, min, max) {
  if (v === undefined || v === '') return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw httpError(400, `${name} is invalid`);
  return n;
}

// "2" -> "€€", "€€" -> "€€"
const normalizePrice = (p) => (/^[1-4]$/.test(p) ? '€'.repeat(Number(p)) : p);

async function resolveCuisines(values) {
  const ids = [];
  const names = [];
  values.forEach((v) => (mongoose.isValidObjectId(v) ? ids.push(new mongoose.Types.ObjectId(v)) : names.push(v)));
  if (names.length) {
    const found = await Cuisine.find({
      $or: names.map((n) => ({ cuisine_name: new RegExp(`^${escapeRegex(n)}$`, 'i') })),
    }).lean();
    ids.push(...found.map((c) => c._id));
  }
  return ids;
}

// Condition pour un mot : il commence un mot de la fiche, désigne une cuisine, ou a un synonyme connu (« pizzeria » / « pizza »)
async function wordCondition(token) {
  const synonyms = synonymsOf(token);
  const ids = vocabulary.cuisinesFor(token, await vocabulary.cuisines());
  const starts = [token, ...(token.length > 3 && token.endsWith('s') ? [token.slice(0, -1)] : []), ...(synonyms?.words || [])];
  const known = ids.length > 0 || Boolean(synonyms);
  return { known, condition: { $or: [...starts.map((w) => ({ search_words: new RegExp(`^${escapeRegex(w)}`) })), ...(ids.length ? [{ cuisines: { $in: ids } }] : [])] } };
}

/**
 * Traduit la saisie en conditions. Un mot que rien ne contient est corrigé s'il ressemble à un mot connu, sinon ignoré :
 * mieux vaut montrer des restos proches de l'envie, en le disant, que rien du tout.
 */
async function readQuery(q) {
  const intent = parseIntent(q);
  const conditions = [];
  const corrected = [];
  const ignored = [];
  for (const token of intent.tokens) {
    let { known, condition } = await wordCondition(token);
    if (!known && !(await Resto.exists(condition))) {
      const better = closestWord(token, await vocabulary.words());
      if (better) {
        corrected.push({ from: token, to: better });
        condition = (await wordCondition(better)).condition;
      } else {
        ignored.push(token);
        condition = null;
      }
    }
    if (condition) conditions.push(condition);
  }
  // rien de compris du tout : aucun résultat, plutôt que tout le catalogue
  const nothing = intent.empty || (ignored.length > 0 && !conditions.length && !intent.labels.length);
  return { intent, conditions, corrected, ignored, nothing, text: normalize(q) };
}

/**
 * Traduit les paramètres en conditions MongoDB (recherche et fil).
 * Paramètres : q (texte libre, voir searchIntent.js), city, country, cuisine (noms ou ids, séparés par des virgules),
 * price (1-4 ou €…), meal, tags, vegan, pescetarian, halal, verified, minRating (0-5),
 * lat + lng (+ radius en km) pour la proximité, open (now | date ISO), bbox.
 */
async function readFilters(query) {
  const filter = { status: { $ne: 'rejected' } }; // les fiches refusées par la modération n'apparaissent pas

  const q = typeof query.q === 'string' ? query.q.trim().slice(0, 100) : '';
  const read = q ? await readQuery(q) : null;
  const intent = read?.intent || {};
  const and = read ? [...read.conditions] : [];
  if (read?.nothing) filter._id = { $in: [] };
  if (intent.halal) filter.halal_certificate = true;
  if (intent.vegan) filter.vegan = true;
  if (intent.pescetarian) filter.pescetarian = true;
  // « pas cher » écarte les adresses chères sans cacher celles dont on ignore le prix (les moins chères passent devant)
  if (intent.cheap) and.push({ price_range: { $nin: ['€€€', '€€€€'] } });
  if (intent.prices) and.push({ price_range: { $in: intent.prices } });
  if (query.city) filter['location.city'] = new RegExp(`^${escapeRegex(String(query.city).trim())}$`, 'i');
  if (query.country) filter['location.country'] = String(query.country).trim().toUpperCase();

  const cuisineValues = list(query.cuisine);
  if (cuisineValues.length) {
    const ids = await resolveCuisines(cuisineValues);
    filter.cuisines = { $in: ids }; // aucun id trouvé => aucun résultat
  }
  const prices = list(query.price).map(normalizePrice);
  if (prices.length) filter.price_range = { $in: prices };
  const meals = list(query.meal);
  if (meals.length) filter.meal_types = { $in: meals };
  const tags = list(query.tags);
  if (tags.length) filter.tags = { $in: tags.map((t) => new RegExp(`^${escapeRegex(t)}$`, 'i')) };
  for (const [param, field] of [['vegan', 'vegan'], ['pescetarian', 'pescetarian'], ['halal', 'halal_certificate'], ['verified', 'verified']]) {
    const b = bool(query[param]);
    if (b !== undefined) filter[field] = b;
  }

  // Zone de carte : bbox=ouest,sud,est,nord
  if (query.bbox !== undefined && query.bbox !== '') {
    const b = String(query.bbox).split(',').map(Number);
    const [w, s, e, n] = b;
    if (b.length !== 4 || b.some((v) => !Number.isFinite(v))) throw httpError(400, 'bbox must be west,south,east,north');
    if (!(w < e && s < n) || w < -180 || e > 180 || s < -90 || n > 90) throw httpError(400, 'bbox is out of range');
    if (e - w > 170 || n - s > 170) throw httpError(400, 'bbox is too large');
    filter.geo = { $geoWithin: { $geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } } };
  }
  const minRating = num(query.minRating, 'minRating', 0, 5);
  const lat = num(query.lat, 'lat', -90, 90);
  const lng = num(query.lng, 'lng', -180, 180);
  const radius = num(query.radius, 'radius', 0, 20000);
  if ((lat === undefined) !== (lng === undefined)) throw httpError(400, 'lat and lng must be given together');
  const hasGeo = lat !== undefined;

  let openAt = intent.openAt;
  if (query.open !== undefined && query.open !== '') {
    openAt = query.open === 'now' ? new Date() : new Date(query.open);
    if (Number.isNaN(openAt.getTime())) throw httpError(400, 'open must be "now" or an ISO date');
  }
  if (openAt) {
    const timezones = (await Resto.distinct('open_index.tz')).filter(Boolean); // null : les fiches sans horaires
    and.push(timezones.length ? openFilter(openAt, timezones) : { _id: { $in: [] } });
  }
  if (minRating !== undefined) and.push({ $expr: { $gte: [RATING_AVG, minRating] } });
  if (and.length) filter.$and = and;

  // Même condition sans $geoNear : pour compter et pour regrouper les points de la carte
  const plain = { ...filter };
  if (hasGeo) {
    const area = radius === undefined ? { geo: { $exists: true } } : { geo: { $geoWithin: { $centerSphere: [[lng, lat], radius / 6378.1] } } };
    plain.$and = [...and, area];
  }
  const start = hasGeo
    ? { $geoNear: { near: { type: 'Point', coordinates: [lng, lat] }, distanceField: 'distance', spherical: true, query: filter, ...(radius !== undefined && { maxDistance: radius * 1000 }) } }
    : { $match: filter };
  return { read, intent, plain, start, hasGeo, openAt };
}

// Complète les restos d'une page : horaires, photos, note moyenne. Les horaires ne sont lus que pour eux.
const PAGE_DETAILS = [
  { $lookup: { from: 'open_hours', localField: '_id', foreignField: 'resto', as: '_hours' } },
  { $addFields: { _hours: { $first: '$_hours' } } },
  { $project: { search_words: 0, search_norm: 0, open_index: 0, siret: 0, added_by: 0, __v: 0, sponsored: 0, sponsored_until: 0 } },
];
function present({ _hours, price_level: _level, for_you_score: _score, ...resto }, openAt) {
  Object.assign(resto, openState(_hours, openAt || new Date()));
  if (resto.rating_avg != null) resto.rating_avg = Math.round(resto.rating_avg * 10) / 10;
  return resto;
}

/** Restos prêts à afficher, dans l'ordre demandé (pour le fil, qui choisit ses restos lui-même). */
async function restosByIds(ids) {
  const found = await Resto.aggregate([{ $match: { _id: { $in: ids }, status: { $ne: 'rejected' } } }, { $addFields: { rating_avg: RATING_AVG } }, ...PAGE_DETAILS]);
  const items = found.map((r) => present(r));
  await attachPhotos(items);
  return new Map(items.map((r) => [String(r._id), r]));
}

/** Paramètres : ceux de readFilters, plus sort, page, limit, et view=map (+ zoom, pour regrouper les points proches). */
async function searchRestos(query, user, groupTastes) {
  const { read, intent, plain, start, hasGeo, openAt } = await readFilters(query);
  const mapView = query.view === 'map'; // réponse allégée pour afficher beaucoup de points sur la carte

  let sort = query.sort || (hasGeo ? 'distance' : 'recent');
  if (!SORTS.includes(sort)) throw httpError(400, `sort must be one of ${SORTS.join(', ')}`);
  if (sort === 'distance' && !hasGeo) throw httpError(400, 'sort=distance requires lat and lng');
  if (sort === 'for_you' && intent.near && hasGeo) sort = 'distance';
  if (sort === 'for_you' && intent.best) sort = 'rating';

  const limit = Math.min(Math.max(parseInt(query.limit, 10) || (mapView ? 200 : 20), 1), mapView ? 200 : 50);
  const page = Math.max(parseInt(query.page, 10) || 1, 1);

  const about = read && { understood: intent.labels, corrected: read.corrected, ignored: read.ignored, ...(intent.near && { near: true }) };
  const counting = Resto.countDocuments(plain).exec();
  counting.catch(() => {}); // attendu plus bas, en même temps que la page

  const zoom = num(query.zoom, 'zoom', 0, 22);
  if (mapView && zoom !== undefined && (await counting) > CLUSTER_ABOVE) {
    const total = await counting;
    return { ...(await clusterPoints(plain, zoom)), page: 1, limit, total, pages: 1, ...about };
  }

  const details = { $addFields: { rating_avg: RATING_AVG, price_level: { $strLenCP: { $ifNull: ['$price_range', ''] } } } };
  const cut = [{ $skip: (page - 1) * limit }, { $limit: limit }];
  const pipeline = [start];
  const quick = sort === 'distance' || (sort === 'recent' && !hasGeo);
  // $geoNear rend déjà les plus proches d'abord, et un index donne les plus récents : pas besoin de lire tout le catalogue
  if (quick) pipeline.push(...(sort === 'recent' ? [{ $sort: { created_at: -1, _id: 1 } }] : []), ...cut);
  pipeline.push(details);
  if (sort === 'for_you') pipeline.push({ $addFields: { for_you_score: scoreOf(groupTastes || (await tastesOf(user)), { hasGeo, text: read?.text, cheap: intent.cheap }) } });
  const sortStage = {
    rating: { rating_avg: -1 },
    recent: { created_at: -1 },
    name: { name: 1 },
    price_asc: { price_level: 1 },
    price_desc: { price_level: -1 },
    for_you: { for_you_score: -1 },
  }[sort];
  if (!quick) pipeline.push({ $sort: { ...sortStage, _id: 1 } }, ...cut);
  pipeline.push(...PAGE_DETAILS);

  const [found, total] = await Promise.all([Resto.aggregate(pipeline), counting]);
  let items = found.map((r) => present(r, openAt));

  if (mapView) {
    items = items.map(mapPoint);
    await attachThumbs(items);
  } else {
    await attachPhotos(items);
  }
  return { items, page, limit, total, pages: Math.ceil(total / limit), ...about };
}

const mapPoint = (r) => ({
  _id: r._id, name: r.name, geo: r.geo, price_range: r.price_range, rating_avg: r.rating_avg, is_open: r.is_open, open_change: r.open_change,
  verified: r.verified, vegan: r.vegan, vegan_likely: r.vegan_likely, pescetarian: r.pescetarian, pescetarian_likely: r.pescetarian_likely, halal_certificate: r.halal_certificate, halal_note: r.halal_note, cuisines: r.cuisines, distance: r.distance,
  location: r.location && { street: r.location.street, city: r.location.city, zip: r.location.zip },
});

// Regroupe les restos par case d'une grille dont la taille suit le zoom ; un resto seul dans sa case reste un vrai point
async function clusterPoints(filter, zoom) {
  const cell = (360 / 2 ** zoom / 256) * CLUSTER_PX;
  const axis = (i) => ({ $floor: { $divide: [{ $arrayElemAt: ['$geo.coordinates', i] }, i ? cell * 0.7 : cell] } }); // 0,7 : les degrés de latitude sont plus « hauts » à nos latitudes
  const groups = await Resto.aggregate([
    { $match: { ...filter, $and: [...(filter.$and || []), { geo: { $exists: true } }] } },
    { $group: { _id: { x: axis(0), y: axis(1) }, count: { $sum: 1 }, lng: { $avg: { $arrayElemAt: ['$geo.coordinates', 0] } }, lat: { $avg: { $arrayElemAt: ['$geo.coordinates', 1] } }, first: { $first: '$_id' } } },
    { $sort: { count: -1 } },
    { $limit: 600 },
  ]);
  const alone = groups.filter((g) => g.count === 1).map((g) => g.first);
  const restos = alone.length ? await Resto.find({ _id: { $in: alone } }).lean() : [];
  const hours = new Map((alone.length ? await OpenHours.find({ resto: { $in: alone } }).lean() : []).map((h) => [String(h.resto), h]));
  const items = restos.map((r) => mapPoint({ ...r, ...openState(hours.get(String(r._id))) }));
  await attachThumbs(items);
  return {
    items,
    clusters: groups.filter((g) => g.count > 1).map((g) => ({ lng: g.lng, lat: g.lat, count: g.count })),
  };
}

// Carte : une petite photo par point, la plus récente
async function attachThumbs(items) {
  if (!items.length) return;
  const rows = await Photo.aggregate([
    { $match: { resto: { $in: items.map((r) => r._id) }, thumb: { $exists: true } } },
    { $sort: { created_at: -1 } },
    { $group: { _id: '$resto', thumb: { $first: '$thumb' } } },
  ]);
  const thumbs = new Map(rows.map((r) => [String(r._id), r.thumb]));
  for (const r of items) r.thumb = thumbs.get(String(r._id));
}

// Joint à chaque resto de la page ses 5 photos les plus récentes (une seule requête pour toute la page)
async function attachPhotos(items) {
  if (!items.length) return;
  const photos = await Photo.find({ resto: { $in: items.map((r) => r._id) } }).sort({ created_at: -1 }).lean();
  const byResto = new Map();
  for (const p of photos) {
    const key = String(p.resto);
    const list = byResto.get(key) || [];
    if (list.length < 5) list.push({ _id: p._id, url: p.url, thumb: p.thumb, caption: p.caption });
    byResto.set(key, list);
  }
  for (const r of items) r.photos = byResto.get(String(r._id)) || [];
}

module.exports = { searchRestos, readFilters, restosByIds };