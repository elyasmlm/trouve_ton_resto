const express = require('express');
const Cuisine = require('../models/Cuisine');
const Resto = require('../models/Resto');
const Signal = require('../models/Signal');
const { requireAuth, httpError } = require('../middleware/auth');
const { createLimiter, perIp, visitorOf } = require('../middleware/rateLimit');
const { feedPage } = require('../services/feed');
const { restoCards } = require('../services/members');
const { forget, learns, setHidden, toId, trackSearch, trackSeen } = require('../services/signals');
const { forgetTastes, tastesOf } = require('../services/tastes');

const router = express.Router();
const wrap = (handler) => (req, res, next) => handler(req, res, next).catch(next);

// Le fil : mêmes filtres que la recherche, plus `trending=1`. `feed` (rendu par la première page) garde le même ordre pour la suite.
router.get('/', wrap(async (req, res) => {
  res.json(await feedPage(req.query, req.user, visitorOf(req)));
}));

const signalsPerIp = perIp(createLimiter({ max: 300, windowMs: 60 * 60 * 1000 }));

// POST { items: [{ resto, why, lingered }] } : ce qui vient d'être montré dans le fil
router.post('/seen', signalsPerIp, wrap(async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 50) : [];
  const seen = new Map();
  for (const { resto, why, lingered } of items.filter((i) => i && typeof i === 'object')) {
    const id = toId(resto);
    if (id) seen.set(String(id), { resto: id, why: /^[a-z]{1,20}$/.test(why) ? why : undefined, lingered: lingered === true });
  }
  await trackSeen(req.user, [...seen.values()]);
  res.status(204).end();
}));

// POST { q, cuisines, tags } : une recherche dont la personne a regardé les résultats
router.post('/search', signalsPerIp, wrap(async (req, res) => {
  const texts = (v) => (Array.isArray(v) ? v : []).filter((x) => typeof x === 'string').slice(0, 5);
  await trackSearch(req.user, visitorOf(req), { q: typeof req.body?.q === 'string' ? req.body.q.slice(0, 100) : '', cuisines: texts(req.body?.cuisines), tags: texts(req.body?.tags) });
  res.status(204).end();
}));

// ---------- « Mon algorithme » ----------
const HIDEABLE = { restos: 'resto', cuisines: 'cuisine', tags: 'tag' };

async function readChoice(req) {
  const what = Object.hasOwn(HIDEABLE, req.params.what) && HIDEABLE[req.params.what];
  if (!what) throw httpError(404, 'Not found');
  if (what === 'tag') {
    const tag = req.params.ref.trim().toLowerCase();
    if (!tag || tag.length > 30) throw httpError(400, 'invalid tag');
    return [what, tag];
  }
  const id = toId(req.params.ref);
  if (!id || !(await (what === 'resto' ? Resto : Cuisine).exists({ _id: id }))) throw httpError(404, 'Not found');
  return [what, id];
}

// PUT /hidden/restos/:id (ou cuisines/:id, tags/:mot) : « pas pour moi ». DELETE pour revenir dessus.
const MAX_HIDDEN = 1000;
router.put('/hidden/:what/:ref', requireAuth, wrap(async (req, res) => {
  const [what, ref] = await readChoice(req);
  if ((await Signal.countDocuments({ user: req.user._id, kind: { $in: ['hidden', 'muted_cuisine', 'muted_tag'] } })) >= MAX_HIDDEN) throw httpError(429, 'Too many hidden items');
  await setHidden(req.user, what, ref, true);
  res.status(204).end();
}));
router.delete('/hidden/:what/:ref', requireAuth, wrap(async (req, res) => {
  const [what, ref] = await readChoice(req);
  await setHidden(req.user, what, ref, false);
  res.status(204).end();
}));

// Ce que le fil a compris, en clair
router.get('/tastes', requireAuth, wrap(async (req, res) => {
  forgetTastes(req.user._id); // on vient voir où on en est : pas de version gardée en mémoire
  const [tastes, cuisines] = await Promise.all([tastesOf(req.user), Cuisine.find().select('cuisine_name').lean()]);
  const names = new Map(cuisines.map((c) => [String(c._id), c.cuisine_name]));
  const rows = (map, label) =>
    [...map]
      .map(([ref, t]) => ({ ref, name: label(ref), level: Math.round(t.w * 100) / 100, source: t.source, ...(t.from?.length && { from: t.from[0] }) }))
      .filter((r) => r.name && Math.abs(r.level) >= 0.1)
      .sort((a, b) => b.level - a.level);
  const all = { cuisines: rows(tastes.cuisines, (id) => names.get(id)), tags: rows(tastes.tags, (t) => t) };
  const hidden = await restoCards([...tastes.hidden].map(toId));
  res.json({
    learning: learns(req.user),
    actions: tastes.actions,
    cuisines: all.cuisines.filter((r) => r.level > 0).slice(0, 10),
    tags: all.tags.filter((r) => r.level > 0).slice(0, 10),
    prices: rows(tastes.prices, (p) => p).slice(0, 4),
    avoided: [...all.cuisines.map((r) => ({ ...r, what: 'cuisines' })), ...all.tags.map((r) => ({ ...r, what: 'tags' }))].filter((r) => r.source === 'muted'),
    hidden: [...hidden.values()],
    hidden_ads: [...(await restoCards([...tastes.ads].map(toId))).values()],
  });
}));

// PUT { enabled } : apprendre ou non de ce que fait la personne. Couper efface ce qui a été retenu.
router.put('/learning', requireAuth, wrap(async (req, res) => {
  if (typeof req.body?.enabled !== 'boolean') throw httpError(400, 'enabled must be a boolean');
  req.user.learning = req.body.enabled ? undefined : false;
  await req.user.save({ validateModifiedOnly: true });
  if (!req.body.enabled) await forget(req.user._id);
  forgetTastes(req.user._id);
  res.json({ user: req.user });
}));

// Repartir de zéro, sans rien couper
router.delete('/learning', requireAuth, wrap(async (req, res) => {
  await forget(req.user._id, true);
  forgetTastes(req.user._id);
  res.status(204).end();
}));

module.exports = router;
