const express = require('express');
const mongoose = require('mongoose');
const Cuisine = require('../models/Cuisine');
const Suggestion = require('../models/Suggestion');
const { requireAuth, httpError } = require('../middleware/auth');
const { queueFilter, canDecide, accept, reject } = require('../services/suggestions');
const { pageParams, pageResult } = require('../utils/pagination');

const router = express.Router();
router.use(requireAuth);

async function loadSuggestion(req, res, next) {
  try {
    const found = mongoose.isValidObjectId(req.params.id) && (await Suggestion.findById(req.params.id));
    if (!found) throw httpError(404, 'Suggestion not found');
    req.suggestion = found;
    next();
  } catch (err) {
    next(err);
  }
}

function requireDecider(req, res, next) {
  next(canDecide(req.user, req.suggestion) ? undefined : httpError(403, 'Forbidden'));
}

// GET /api/suggestions/todo[?all=1] : à traiter par moi. `all=1` : la file de la modération.
router.get('/todo', async (req, res, next) => {
  try {
    const moderator = req.query.all === '1';
    if (moderator && req.user.role !== 'admin') throw httpError(403, 'Forbidden');
    const p = pageParams(req.query);
    const filter = await queueFilter(req.user, moderator);
    const [items, total, cuisines] = await Promise.all([
      Suggestion.find(filter).sort({ created_at: 1, _id: 1 }).skip(p.skip).limit(p.limit).populate('user', 'username').populate('resto', 'name location.city halal_certificate vegan pescetarian').lean(),
      Suggestion.countDocuments(filter),
      Cuisine.find().select('cuisine_name').lean(),
    ]);
    res.json({ ...pageResult(items.filter((s) => s.resto), total, p), cuisines: Object.fromEntries(cuisines.map((c) => [c._id, c.cuisine_name])) });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/accept', loadSuggestion, requireDecider, async (req, res, next) => {
  try {
    const suggestion = await accept(req.suggestion, req.user, req.body?.fields);
    res.locals.progressFor = [suggestion.user];
    res.json({ suggestion });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/reject', loadSuggestion, requireDecider, async (req, res, next) => {
  try {
    res.json({ suggestion: await reject(req.suggestion, req.user, req.body?.reason) });
  } catch (err) {
    next(err);
  }
});

// Retirer sa propre correction tant qu'elle n'est pas traitée
router.delete('/:id', loadSuggestion, async (req, res, next) => {
  try {
    if (!req.suggestion.user.equals(req.user._id)) throw httpError(403, 'Forbidden');
    const { deletedCount } = await Suggestion.deleteOne({ _id: req.suggestion._id, status: 'pending' });
    if (!deletedCount) throw httpError(409, 'This suggestion was already handled');
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

module.exports = router;
