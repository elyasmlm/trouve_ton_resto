const express = require('express');
const mongoose = require('mongoose');
const List = require('../models/List');
const Resto = require('../models/Resto');
const Visit = require('../models/Visit');
const { requireAuth, httpError } = require('../middleware/auth');
const { ensureDefaultLists } = require('../services/lists');
const { journalItems } = require('../services/members');
const { dayKey } = require('../services/stats');
const { yearRecap } = require('../services/recap');
const { isPremium } = require('../utils/style');

const router = express.Router();
router.use(requireAuth);

const MAX_PER_DAY = 30; // créations par jour : un garde-fou, pas une limite d'usage

function readVisit(body) {
  const out = {};
  if (body.day !== undefined) {
    const date = typeof body.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.day) ? new Date(`${body.day}T12:00:00Z`) : null;
    if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== body.day || body.day < '2000-01-01') throw httpError(400, 'day must be a real date');
    if (body.day > dayKey(new Date())) throw httpError(400, 'day cannot be in the future');
    out.day = body.day;
  }
  if (body.rating !== undefined) out.rating = body.rating || undefined;
  if (body.note !== undefined) out.note = body.note || undefined;
  if (body.again !== undefined) out.again = typeof body.again === 'boolean' ? body.again : undefined;
  if (body.with !== undefined) {
    if (!Array.isArray(body.with) || body.with.length > 10 || !body.with.every((w) => typeof w === 'string' && w.trim() && w.trim().length <= 40)) throw httpError(400, 'with must be up to 10 short names');
    out.with = body.with;
  }
  return out;
}

async function loadVisit(req, res, next) {
  try {
    const visit = mongoose.isValidObjectId(req.params.id) && (await Visit.findOne({ _id: req.params.id, user: req.user._id }));
    if (!visit) throw httpError(404, 'Visit not found');
    req.visit = visit;
    next();
  } catch (err) {
    next(err);
  }
}

const present = async (visit) => (await journalItems([visit.toObject()], true))[0];

// POST { resto, day, rating?, note?, with?, again? } : ajoute un repas au journal.
// Le resto rejoint « Déjà testés » et quitte la wishlist.
router.post('/', async (req, res, next) => {
  try {
    const { resto: id } = req.body || {};
    const resto = mongoose.isValidObjectId(id) && (await Resto.findOne({ _id: id, status: { $ne: 'rejected' } }).select('_id').lean());
    if (!resto) throw httpError(404, 'Resto not found');
    if ((await Visit.countDocuments({ user: req.user._id, created_at: { $gte: new Date(Date.now() - 86_400_000) } })) >= MAX_PER_DAY) throw httpError(429, 'You can log up to 30 visits per day');
    const visit = await Visit.create({ day: dayKey(new Date()), ...readVisit(req.body), user: req.user._id, resto: resto._id });
    await ensureDefaultLists(req.user._id);
    await Promise.all([
      List.updateOne({ user: req.user._id, type: 'eatenlist' }, { $addToSet: { restos: resto._id } }),
      List.updateOne({ user: req.user._id, type: 'wishlist' }, { $pull: { restos: resto._id } }),
    ]);
    res.status(201).json({ visit: await present(visit) });
  } catch (err) {
    next(err);
  }
});

// Bilan d'une année : résumé pour tous, détail pour le premium
router.get('/recap/:year', async (req, res, next) => {
  try {
    const year = Number(req.params.year);
    if (!Number.isInteger(year) || year < 2000 || year > new Date().getFullYear()) throw httpError(400, 'year is invalid');
    res.json({ recap: await yearRecap(req.user._id, year, isPremium(req.user)) });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', loadVisit, async (req, res, next) => {
  try {
    req.visit.set(readVisit(req.body || {}));
    await req.visit.save();
    res.json({ visit: await present(req.visit) });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', loadVisit, async (req, res, next) => {
  try {
    await req.visit.deleteOne();
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

module.exports = router;
