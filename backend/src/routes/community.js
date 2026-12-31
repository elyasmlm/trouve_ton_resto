const express = require('express');
const RestoFollow = require('../models/RestoFollow');
const { requireAuth, httpError } = require('../middleware/auth');
const { communityFeed } = require('../services/community');
const { restoCards } = require('../services/members');

const router = express.Router();
const wrap = (handler) => (req, res, next) => handler(req, res, next).catch(next);

// GET ?followed=1 (restos suivis) ou ?lat&lng (autour), before=date de la dernière publication reçue
router.get('/', wrap(async (req, res) => {
  const followed = req.query.followed === '1';
  if (followed && !req.user) throw httpError(401, 'Authentication required');
  const [lat, lng] = [req.query.lat, req.query.lng].map((v) => (v === undefined || v === '' ? NaN : Number(v)));
  const near = Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
  const before = req.query.before ? new Date(req.query.before) : null;
  if (before && Number.isNaN(before.getTime())) throw httpError(400, 'before must be a date');
  res.json(await communityFeed(req.user, { followed, near, before }));
}));

// Les restos que je suis, et ceux dont je veux être prévenu
router.get('/following', requireAuth, wrap(async (req, res) => {
  const follows = await RestoFollow.find({ user: req.user._id }).sort({ created_at: -1 }).limit(500).lean();
  const cards = await restoCards(follows.map((f) => f.resto));
  res.json({ items: follows.filter((f) => cards.has(String(f.resto))).map((f) => ({ ...cards.get(String(f.resto)), notify: f.notify })) });
}));

module.exports = router;
