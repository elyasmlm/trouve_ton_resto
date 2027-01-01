const express = require('express');
const mongoose = require('mongoose');
const Resto = require('../models/Resto');
const User = require('../models/User');
const { prepareClaim, submitClaim } = require('../services/claims');
const OpenHours = require('../models/OpenHours');
const Rating = require('../models/Rating');
const Review = require('../models/Review');
const Photo = require('../models/Photo');
const { removeImageFiles } = require('../services/images');
const { requireAuth, requireRole, requireVerifiedMail, httpError } = require('../middleware/auth');
const { searchRestos } = require('../services/restoSearch');
const loadResto = require('../middleware/loadResto');
const reviewRoutes = require('./reviews');
const photoRoutes = require('./photos');
const ratingRoutes = require('./ratings');
const communityRoutes = require('./restoCommunity');
const { friendReview } = require('../services/members');
const { deleteRestoCommunity, owns, restoCommunity } = require('../services/community');
const { openState } = require('../utils/openHours');
const { createLimiter, visitorOf } = require('../middleware/rateLimit');
const { recordEvent, restoStats } = require('../services/stats');
const { restoAdvice } = require('../services/advice');
const { trackContact, trackOpen } = require('../services/signals');
const Suggestion = require('../models/Suggestion');
const Campaign = require('../models/Campaign');
const AdView = require('../models/AdView');
const { searchAd } = require('../services/ads');
const Visit = require('../models/Visit');
const { propose } = require('../services/suggestions');

const { checkSizes } = require('../utils/restoLimits');

const router = express.Router();

const EDITABLE = [
  'name', 'price_range', 'cuisines', 'meal_types', 'halal_certificate', 'vegan',
  'social_networks', 'phone_numbers', 'website', 'tags', 'description',
];
const ADMIN_ONLY = ['verified', 'status'];
const LOCATION_FIELDS = ['street', 'city', 'state', 'zip', 'country'];

function toGeo(input) {
  if (input === null) return null;
  const coordinates = Array.isArray(input.coordinates) ? input.coordinates : [input.lng, input.lat];
  return { type: 'Point', coordinates: coordinates.map(Number) };
}

// Règle de l'appli : chaque resto est halal, ou à défaut propose au moins une option végétarienne.
// (`vegan` = « options végé / vegan », `halal_certificate` = « halal ».)
const DIET_RULE = 'A resto must be halal or offer a vegetarian option';
function checkDiet(resto) {
  if (!resto.halal_certificate && !resto.vegan) throw httpError(400, DIET_RULE);
}
// modifier la fiche (hors champs de modération réservés aux admins) oblige à respecter la règle
const touchesContent = (body) => EDITABLE.some((key) => body[key] !== undefined) || body.location !== undefined || body.geo !== undefined;

function applyBody(resto, body, isAdmin) {
  checkSizes(body);
  for (const key of isAdmin ? [...EDITABLE, ...ADMIN_ONLY] : EDITABLE) {
    // une chaîne vide retire la valeur (vider le site web, le budget ou la description depuis « Modifier la fiche »)
    if (body[key] !== undefined) resto.set(key, body[key] === '' ? undefined : body[key]);
  }
  if (body.vegan !== undefined) resto.set('vegan_likely', undefined); // quelqu'un a répondu : ce n'est plus une supposition
  if (body.location && typeof body.location === 'object') {
    for (const key of LOCATION_FIELDS) {
      if (body.location[key] !== undefined) resto.set(`location.${key}`, body.location[key]);
    }
  }
  if (body.geo !== undefined) {
    resto.set('geo', body.geo === null ? undefined : toGeo(body.geo));
  }
}

function canEdit(user, resto) {
  if (user.role === 'admin') return true;
  if ((user.restos || []).some((id) => id.equals(resto._id))) return true;
  // l'auteur peut corriger sa fiche tant qu'elle n'a pas été vérifiée
  return !resto.verified && resto.added_by && resto.added_by.equals(user._id);
}

function requireEditor(req, res, next) {
  if (!canEdit(req.user, req.resto)) return next(httpError(403, 'Forbidden'));
  next();
}

router.use('/:id/reviews', reviewRoutes);
router.use('/:id/photos', photoRoutes);
router.use('/:id/ratings', ratingRoutes);

router.get('/', async (req, res, next) => {
  try {
    const result = await searchRestos(req.query, req.user);
    const ad = await searchAd(req.query, result, { user: req.user, ip: visitorOf(req) });
    res.json({ ...result, ...(ad && { ad }) }); // à part des résultats, jamais dedans
  } catch (err) {
    next(err);
  }
});

router.get('/:id', loadResto, async (req, res, next) => {
  try {
    const seesRejected = req.user && (req.user.role === 'admin' || (req.resto.added_by && req.resto.added_by.equals(req.user._id)) || owns(req.user, req.resto._id));
    if (req.resto.status === 'rejected' && !seesRejected) throw httpError(404, 'Resto not found');
    const [resto, hours, ratings, owner, community, friend] = await Promise.all([
      Resto.findById(req.resto._id).select('-siret -search_norm -__v').populate('cuisines', 'cuisine_name').lean(),
      OpenHours.findOne({ resto: req.resto._id }).lean(),
      Rating.find({ resto: req.resto._id }).lean(),
      User.exists({ restos: req.resto._id }),
      restoCommunity(req.resto._id, req.user),
      friendReview(req.resto._id, req.user),
    ]);
    if (!req.user || (req.user.role !== 'admin' && !req.resto.added_by?.equals(req.user._id))) delete resto.added_by; // qui a ajouté la fiche ne regarde que cette personne
    // has_owner : un compte est rattaché à la fiche (sans dire lequel) ; il permet de proposer « contester ce rattachement »
    res.json({ resto: { ...resto, open_hours: hours || null, ratings, ...openState(hours), has_owner: Boolean(owner), community, ...(friend && { friend_review: friend }) } });
  } catch (err) {
    next(err);
  }
});

// Un utilisateur ne peut pas ajouter plus de 10 restos par jour (les admins n'ont pas de limite)
const MAX_NEW_RESTOS_PER_DAY = 10;

// Fréquentation de la fiche. Totaux anonymes : l'adresse IP ne sert qu'à ignorer les répétitions, en mémoire.
const EVENT_NAMES = { view: 'views', phone: 'phone', website: 'website', directions: 'directions' };
const sameVisit = createLimiter({ max: 1, windowMs: 30 * 60 * 1000 });
const eventsByIp = createLimiter({ max: 200, windowMs: 60 * 60 * 1000 });

router.post('/:id/events', loadResto, async (req, res, next) => {
  try {
    const event = Object.hasOwn(EVENT_NAMES, req.body?.type ?? '') && EVENT_NAMES[req.body.type];
    if (!event) throw httpError(400, 'unknown event type');
    const own = (req.user?.restos || []).some((id) => id.equals(req.resto._id)); // le restaurateur ne compte pas chez lui
    if (!own && !eventsByIp.take(visitorOf(req))) {
      const once = (who) => !sameVisit.take(`${who} ${req.resto._id} ${event}`);
      await Promise.all([
        once(visitorOf(req)) && recordEvent(req.resto._id, event),
        // pour le fil de la personne : compté à part, plusieurs membres peuvent partager une même adresse IP
        req.user && once(req.user._id) && (event === 'views' ? trackOpen : trackContact)(req.user, req.resto._id),
      ]);
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

router.get('/:id/stats', requireAuth, loadResto, async (req, res, next) => {
  try {
    if (!(req.user.restos || []).some((id) => id.equals(req.resto._id))) throw httpError(403, 'Only the resto owner can see its statistics');
    const stats = await restoStats(req.resto);
    res.json({ resto: { _id: req.resto._id, name: req.resto.name }, stats, advice: await restoAdvice(req.resto, stats) });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, requireVerifiedMail, async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') {
      const since = new Date(Date.now() - 24 * 3600 * 1000);
      if ((await Resto.countDocuments({ added_by: req.user._id, created_at: { $gte: since } })) >= MAX_NEW_RESTOS_PER_DAY) {
        throw httpError(429, `You can add up to ${MAX_NEW_RESTOS_PER_DAY} restos per day`);
      }
    }
    // « C'est mon resto » : réservé aux restaurateurs. Comme pour un resto existant, ils prouvent leur lien avec le SIRET ;
    // la fiche reste « non vérifiée » et le rattachement en attente tant qu'un admin n'a pas validé la demande.
    const mine = req.body?.mine === true;
    if (mine && req.user.role !== 'restaurateur') throw httpError(403, 'Only restaurateur accounts can claim a new resto');
    const resto = new Resto({ added_by: req.user._id });
    applyBody(resto, req.body || {}, req.user.role === 'admin');
    checkDiet(resto);
    const prepared = mine ? await prepareClaim(req.body, resto) : null; // avant l'enregistrement : un SIRET refusé ne crée aucune fiche
    await resto.save();
    const claim = prepared ? await submitClaim(req.user, resto, prepared) : undefined;
    res.status(201).json({ resto, ...(claim && { claim }) });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireAuth, loadResto, requireEditor, async (req, res, next) => {
  try {
    applyBody(req.resto, req.body || {}, req.user.role === 'admin');
    if (touchesContent(req.body || {})) checkDiet(req.resto);
    await req.resto.save();
    res.json({ resto: req.resto });
  } catch (err) {
    next(err);
  }
});

// ---------- corrections proposées par les membres ----------
const MAX_SUGGESTIONS_PER_DAY = 10;

// Ma correction en attente sur ce resto (null sinon)
router.get('/:id/suggestions/mine', requireAuth, loadResto, async (req, res, next) => {
  try {
    res.json({ suggestion: await Suggestion.findOne({ resto: req.resto._id, user: req.user._id, status: 'pending' }).lean() });
  } catch (err) {
    next(err);
  }
});

// POST { changes: { champ: valeur }, note, geo } : rien n'est publié avant validation
router.post('/:id/suggestions', requireAuth, requireVerifiedMail, loadResto, async (req, res, next) => {
  try {
    if (req.resto.status === 'rejected') throw httpError(404, 'Resto not found');
    if (canEdit(req.user, req.resto)) throw httpError(409, 'You can edit this resto directly');
    const since = new Date(Date.now() - 24 * 3600 * 1000);
    if ((await Suggestion.countDocuments({ user: req.user._id, created_at: { $gte: since } })) >= MAX_SUGGESTIONS_PER_DAY) throw httpError(429, `You can send up to ${MAX_SUGGESTIONS_PER_DAY} suggestions per day`);
    res.status(201).json({ suggestion: await propose(req.user, req.resto, req.body || {}) });
  } catch (err) {
    if (err.code === 11000) return next(httpError(409, 'You already have a suggestion waiting for this resto'));
    next(err);
  }
});

router.put('/:id/open-hours', requireAuth, loadResto, requireEditor, async (req, res, next) => {
  try {
    const { timezone, weekly, exceptions, temporaryClosures } = req.body || {};
    checkSizes({ weekly });
    const hours = (await OpenHours.findOne({ resto: req.resto._id })) || new OpenHours({ resto: req.resto._id });
    hours.set({ timezone, weekly, exceptions, temporaryClosures });
    await hours.save();
    if (!req.resto.open_hours) {
      req.resto.open_hours = hours._id;
      await req.resto.save();
    }
    res.json({ open_hours: hours });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireAuth, requireRole('admin'), loadResto, async (req, res, next) => {
  try {
    const id = req.resto._id;
    const db = mongoose.connection;
    await Promise.all([
      OpenHours.deleteMany({ resto: id }),
      Rating.deleteMany({ resto: id }),
      Suggestion.deleteMany({ resto: id }),
      Visit.deleteMany({ resto: id }),
      deleteRestoCommunity(id),
      Campaign.deleteMany({ resto: id }),
      AdView.deleteMany({ resto: id }),
      db.collection('signals').deleteMany({ kind: { $in: ['resto', 'hidden', 'hidden_ad'] }, ref: id }),
      db.collection('outings').updateMany({ 'choices.resto': id }, { $pull: { choices: { resto: id } } }),
      User.updateMany({ $or: [{ 'profile.favorites': id }, { restos: id }] }, { $pull: { 'profile.favorites': id, restos: id } }),
      ...['claims', 'disputes'].map((name) => db.collection(name).deleteMany({ resto: id })),
      db.collection('reports').deleteMany({ resto: id, status: 'open' }), // ceux déjà traités comptent dans les badges
      db.collection('notifications').deleteMany({ 'data.resto': id }), // elles mèneraient à une page introuvable
      Review.deleteMany({ resto: id }),
      Photo.find({ resto: id }).lean().then((photos) => Promise.all(photos.map((p) => removeImageFiles(p).catch(() => {})))).then(() => Photo.deleteMany({ resto: id })),
      db.collection('resto_stats').deleteMany({ resto: id }),
      db.collection('lists').updateMany({ restos: id }, { $pull: { restos: id } }),
    ]);
    await req.resto.deleteOne();
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// après les routes de la fiche elle-même : ne répond qu'à /follow, /posts et /questions
router.use('/:id', communityRoutes);

module.exports = router;