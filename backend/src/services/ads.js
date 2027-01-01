// Restos sponsorisés. Les règles :
//  1. le resto correspond à TOUTE la recherche, et il est dans la zone de la personne ;
//  2. un sur dix au maximum, jamais en premier, toujours marqué « Sponsorisé » ;
//  3. dans le fil : il correspond aux goûts, il est proche et bien noté ;
//  4. la même personne le voit deux fois par semaine au maximum, et « Masquer » l'arrête pour de bon ;
//  5. seule une vue utile est comptée au restaurateur.
// La publicité s'ajoute à côté des résultats : elle ne change jamais leur ordre (voir ranking.js, qui l'ignore).
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { ObjectId } = require('mongoose').Types;
const AdView = require('../models/AdView');
const Campaign = require('../models/Campaign');
const Resto = require('../models/Resto');
const { createLimiter } = require('../middleware/rateLimit');
const { notify } = require('./notifications');
const { normalize } = require('./placeMapping');
const { readFilters, restosByIds } = require('./restoSearch');
const { tastesOf } = require('./tastes');

const WEEK = 7 * 86_400_000;
const MAX_PER_WEEK = 2;
const NEAR_KM = 15;
const SEARCH_AT = 3; // quatrième résultat
const FEED_AT = 4; // cinquième resto du fil, puis le quinzième...
const EVERY = 10;
const MATCH = 0.3; // affinité à partir de laquelle une cuisine ou une envie « correspond aux goûts »

const guestViews = createLimiter({ max: MAX_PER_WEEK, windowMs: WEEK }); // visiteurs sans compte : en mémoire, par adresse IP
const guestKey = (ip, resto) => `${ip} ${resto}`;

const list = (v) => (v === undefined || v === '' ? [] : [].concat(v).join(',').split(',').filter(Boolean));
const CRITERIA = ['cuisine', 'tags', 'price', 'meal', 'halal', 'vegan', 'pescetarian', 'open', 'minRating'];

function km([lng1, lat1], [lng2, lat2]) {
  const rad = Math.PI / 180;
  const h = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** Le resto est-il là où la personne cherche ? Sans position, ni ville tapée, ni habitudes connues : on ne sait pas, donc non. */
function isNear(resto, query, tokens, tastes) {
  if (query.lat !== undefined && query.lat !== '') return Boolean(resto.geo) && km([Number(query.lng), Number(query.lat)], resto.geo.coordinates) <= NEAR_KM;
  const { city = '', zip = '' } = resto.location || {};
  if (query.city) return normalize(query.city) === normalize(city);
  const words = normalize(city).split(' ').filter((w) => w.length > 2);
  if (tokens.includes(zip) || (words.length && words.every((w) => tokens.includes(w)))) return true;
  return (tastes.zones.get(zip.slice(0, 2)) || 0) >= MATCH;
}

const MAX_CUISINES = 4; // une fiche qui coche toutes les cuisines correspondrait à tout le monde
const isFocused = (resto) => resto.cuisines?.length > 0 && resto.cuisines.length <= MAX_CUISINES;
/** Ce que la personne pense de ce genre de resto. Un mot-clé (« terrasse ») ne suffit que si elle l'a choisi elle-même. */
function opinion(resto, tastes) {
  const cuisines = resto.cuisines.map((c) => tastes.cuisines.get(String(c))).filter(Boolean);
  const tags = (resto.tags || []).map((t) => tastes.tags.get(t.toLowerCase())).filter(Boolean);
  if ([...cuisines, ...tags].some((t) => t.w <= -MATCH)) return 'avoid';
  return cuisines.some((t) => t.w >= MATCH) || tags.some((t) => t.source === 'chosen' && t.w >= MATCH) ? 'like' : 'none';
}
/** 4 sur 5 en moyenne, toutes sources réunies. Les avis du site ne comptent qu'à partir de trois. */
function wellRated({ rating = {} }) {
  const notes = [rating.google_rating, rating.tripadvisor_rating, rating.inside_count >= 3 ? rating.inside_rating : null].filter((n) => typeof n === 'number');
  return notes.length > 0 && notes.reduce((a, b) => a + b, 0) / notes.length >= 4;
}

/** Ceux que la personne a déjà assez vus cette semaine. */
async function wornOut(user, ip, ids) {
  if (!user) return new Set(ids.filter((id) => guestViews.isFull(guestKey(ip, id))).map(String));
  const rows = await AdView.aggregate([{ $match: { user: user._id, resto: { $in: ids }, at: { $gt: new Date(Date.now() - WEEK) } } }, { $group: { _id: '$resto', n: { $sum: 1 } } }, { $match: { n: { $gte: MAX_PER_WEEK } } }]);
  return new Set(rows.map((r) => String(r._id)));
}

/** Restos sponsorisés qu'on a le droit de montrer ici, dans un ordre au hasard : aucun annonceur ne passe avant un autre. */
async function eligible(query, { user, ip, feed }) {
  const campaigns = await Campaign.find({ status: 'active', $expr: { $lt: ['$used', '$views'] } }).select('resto').lean();
  if (!campaigns.length) return [];
  const [{ read, plain }, tastes] = await Promise.all([readFilters(query), tastesOf(user)]);
  // une recherche mal comprise ne prouve pas que le resto correspond
  if (read && (read.nothing || read.ignored.length)) return [];

  const own = new Set((user?.restos || []).map(String));
  const guestHidden = new Set(user ? [] : list(query.ads_hidden).slice(0, 100));
  const ids = campaigns.map((c) => c.resto).filter((id) => ![own, guestHidden, tastes.ads, tastes.hidden, tastes.disliked].some((set) => set.has(String(id))));
  const [docs, worn] = await Promise.all([
    Resto.find({ $and: [plain, { _id: { $in: ids }, verified: true }] }).select('cuisines tags rating geo location').lean(),
    wornOut(user, ip, ids),
  ]);
  const asked = Boolean(read) || CRITERIA.some((key) => query[key]);
  const kept = docs.filter((r) => {
    if (worn.has(String(r._id)) || !isFocused(r) || !isNear(r, query, read?.intent.tokens.map(normalize) || [], tastes)) return false;
    const view = opinion(r, tastes);
    if (view === 'avoid') return false;
    return feed ? (view === 'like' || Boolean(query.cuisine || query.tags)) && wellRated(r) : asked || view === 'like';
  });
  const campaignOf = new Map(campaigns.map((c) => [String(c.resto), c._id]));
  for (let i = kept.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [kept[i], kept[j]] = [kept[j], kept[i]];
  }
  const here = query.lat ? [Number(query.lng), Number(query.lat)] : null;
  return kept.map((r) => ({ resto: r._id, campaign: campaignOf.get(String(r._id)), ...(here && { distance: km(here, r.geo.coordinates) * 1000 }) }));
}

// Preuve que ce resto a bien été servi à cette personne : sans elle, aucune vue n'est comptée
const sign = ({ resto, campaign }, user) => jwt.sign({ ad: String(campaign), resto: String(resto), viewer: user ? String(user._id) : '', jti: crypto.randomUUID() }, process.env.JWT_SECRET, { expiresIn: '2h' });

function readToken(token, user) {
  try {
    const p = jwt.verify(String(token || ''), process.env.JWT_SECRET);
    return p.ad && p.viewer === (user ? String(user._id) : '') ? p : null;
  } catch {
    return null;
  }
}

/** Au plus un resto sponsorisé par recherche, à côté des résultats. `result` : ce que renvoie searchRestos(). */
async function searchAd(query, result, viewer) {
  const plainOrder = query.sort === 'for_you' && !result.near && !(result.understood || []).includes('les mieux notés'); // un tri choisi est respecté à la lettre
  if (query.ads !== '1' || !plainOrder || query.view === 'map' || result.page !== 1 || result.items.length < EVERY) return null;
  const shown = new Set(result.items.map((r) => String(r._id)));
  const pick = (await eligible(query, viewer)).find((a) => !shown.has(String(a.resto)));
  if (!pick) return null;
  const resto = (await restosByIds([pick.resto])).get(String(pick.resto));
  if (!resto) return null;
  return { ...resto, ...(pick.distance !== undefined && { distance: pick.distance }), ad: { token: sign(pick, viewer.user), at: SEARCH_AT, why: 'search' } };
}

/** Glisse les restos sponsorisés dans l'ordre du fil. Le fil « Ça cartonne » n'en a jamais. */
async function withFeedAds(rows, query, viewer) {
  if (query.trending === '1' || rows.length < EVERY) return rows;
  const ads = await eligible(query, { ...viewer, feed: true });
  if (!ads.length) return rows;
  const rank = new Map(rows.map((r, i) => [String(r._id), i]));
  const chosen = [];
  // un resto déjà bien placé par le fil n'a pas à payer pour y être
  for (const a of ads) if (chosen.length < Math.floor(rows.length / EVERY) && !(rank.get(String(a.resto)) <= FEED_AT + chosen.length * EVERY)) chosen.push(a);
  const ids = new Set(chosen.map((a) => String(a.resto)));
  const out = rows.filter((r) => !ids.has(String(r._id)));
  chosen.forEach((a, i) => out.splice(FEED_AT + i * EVERY, 0, { _id: a.resto, distance: a.distance, ad: { token: sign(a, viewer.user), why: 'feed' } }));
  return out;
}

/** Compte une vue utile (le resto est resté à l'écran). Au-delà de deux par semaine et par personne, rien n'est compté. */
async function recordView(token, user, ip) {
  const p = readToken(token, user);
  if (!p) return false;
  const [campaign, resto] = [new ObjectId(p.ad), new ObjectId(p.resto)];
  if (await AdView.exists({ _id: p.jti })) return true;
  if (user ? (await wornOut(user, ip, [resto])).size : guestViews.take(guestKey(ip, resto))) return false;
  try {
    await AdView.create({ _id: p.jti, campaign, resto, ...(user && { user: user._id }) });
  } catch (err) {
    if (err.code === 11000) return true;
    throw err;
  }
  const after = await Campaign.findOneAndUpdate({ _id: campaign, status: 'active', $expr: { $lt: ['$used', '$views'] } }, { $inc: { used: 1 } }, { returnDocument: 'after' });
  if (after && after.used >= after.views) {
    await Campaign.updateOne({ _id: campaign }, { $set: { status: 'ended', ended_at: new Date() } });
    const { name } = (await Resto.findById(resto).select('name').lean()) || {};
    await notify(after.user, 'campaign_done', `La mise en avant de « ${name} » est terminée : ${after.views} vues utiles, ${after.opens} ouvertures.`, { resto });
  }
  return true;
}

/** La personne a ouvert la fiche (ou l'itinéraire, le téléphone, le site) depuis la mise en avant. */
async function recordOpen(token, user, ip) {
  if (!(await recordView(token, user, ip))) return;
  const { jti, ad } = readToken(token, user);
  const { modifiedCount } = await AdView.updateOne({ _id: jti, opened: { $ne: true } }, { $set: { opened: true } });
  if (modifiedCount) await Campaign.updateOne({ _id: ad }, { $inc: { opens: 1 } });
}

/** Arrête les mises en avant de comptes qui ne sont plus responsables du resto. */
const stopCampaigns = (filter) => Campaign.updateMany({ ...filter, status: { $in: ['pending', 'active', 'paused'] } }, { $set: { status: 'ended', ended_at: new Date() } });

module.exports = { searchAd, withFeedAds, recordView, recordOpen, stopCampaigns, wellRated, isFocused, clearGuestViews: guestViews.clear };
