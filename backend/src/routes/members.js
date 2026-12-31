const express = require('express');
const Follow = require('../models/Follow');
const Notification = require('../models/Notification');
const Review = require('../models/Review');
const User = require('../models/User');
const Visit = require('../models/Visit');
const { requireAuth, httpError } = require('../middleware/auth');
const { PUBLIC_FIELDS, relation, canSeeJournal, profilePage, publicMember, journalItems, restoCards, activity } = require('../services/members');
const { notify } = require('../services/notifications');
const { escapeRegex } = require('../services/placeMapping');
const { pageParams, pageResult } = require('../utils/pagination');

const router = express.Router();
const MAX_FOLLOWS = 2000;

async function loadMember(req, res, next) {
  try {
    const member = await User.findOne({ username: String(req.params.username) }).select(PUBLIC_FIELDS).lean();
    if (!member) throw httpError(404, 'Member not found');
    req.member = member;
    next();
  } catch (err) {
    next(err);
  }
}

// GET /api/members?q=lea : chercher un membre par le début de son pseudo
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 30) : '';
    if (q.length < 2) return res.json({ items: [] });
    const found = await User.find({ username: new RegExp(`^${escapeRegex(q)}`, 'i'), _id: { $ne: req.user._id } }).select(PUBLIC_FIELDS).sort({ username: 1 }).limit(10).lean();
    res.json({ items: found.map(publicMember) });
  } catch (err) {
    next(err);
  }
});

router.get('/:username', loadMember, async (req, res, next) => {
  try {
    res.json(await profilePage(req.member, req.user));
  } catch (err) {
    next(err);
  }
});

router.get('/:username/reviews', loadMember, async (req, res, next) => {
  try {
    const p = pageParams(req.query);
    const filter = { user: req.member._id };
    const [reviews, total] = await Promise.all([Review.find(filter).select('-user -reply.user').sort({ date: -1, _id: 1 }).skip(p.skip).limit(p.limit).lean(), Review.countDocuments(filter)]);
    const cards = await restoCards(reviews.map((r) => r.resto));
    res.json(pageResult(reviews.filter((r) => cards.has(String(r.resto))).map((r) => ({ ...r, resto: cards.get(String(r.resto)) })), total, p));
  } catch (err) {
    next(err);
  }
});

router.get('/:username/journal', loadMember, async (req, res, next) => {
  try {
    const rel = await relation(req.user, req.member._id);
    if (!canSeeJournal(req.member, rel)) throw httpError(403, 'This journal is private');
    const p = pageParams(req.query);
    const filter = { user: req.member._id };
    const [visits, total] = await Promise.all([Visit.find(filter).sort({ day: -1, _id: -1 }).skip(p.skip).limit(p.limit).lean(), Visit.countDocuments(filter)]);
    res.json(pageResult(await journalItems(visits, rel.me), total, p));
  } catch (err) {
    next(err);
  }
});

// Abonnés et abonnements, visibles des membres connectés
for (const [path, mine, other] of [['followers', 'member', 'follower'], ['following', 'follower', 'member']]) {
  router.get(`/:username/${path}`, requireAuth, loadMember, async (req, res, next) => {
    try {
      const p = pageParams(req.query);
      const filter = { [mine]: req.member._id };
      const [rows, total] = await Promise.all([Follow.find(filter).sort({ created_at: -1, _id: 1 }).skip(p.skip).limit(p.limit).populate(other, PUBLIC_FIELDS).lean(), Follow.countDocuments(filter)]);
      res.json(pageResult(rows.map((r) => r[other]).filter(Boolean).map(publicMember), total, p));
    } catch (err) {
      next(err);
    }
  });
}

router.put('/:username/follow', requireAuth, loadMember, async (req, res, next) => {
  try {
    if (req.member._id.equals(req.user._id)) throw httpError(400, 'You cannot follow yourself');
    if ((await Follow.countDocuments({ follower: req.user._id })) >= MAX_FOLLOWS) throw httpError(429, `You can follow up to ${MAX_FOLLOWS} members`);
    await Follow.updateOne({ follower: req.user._id, member: req.member._id }, { $setOnInsert: { created_at: new Date() } }, { upsert: true, timestamps: false });
    // une seule annonce par personne : suivre puis ne plus suivre en boucle ne doit pas harceler
    const told = { user: req.member._id, type: 'new_follower', 'data.follower': req.user._id };
    if (!(await Notification.exists(told))) await notify(req.member._id, 'new_follower', `${req.user.username} te suit maintenant.`, { follower: req.user._id, username: req.user.username });
    res.json({ relation: await relation(req.user, req.member._id) });
  } catch (err) {
    next(err);
  }
});

router.delete('/:username/follow', requireAuth, loadMember, async (req, res, next) => {
  try {
    await Follow.deleteOne({ follower: req.user._id, member: req.member._id });
    res.json({ relation: await relation(req.user, req.member._id) });
  } catch (err) {
    next(err);
  }
});

// Retirer quelqu'un de ses abonnés : il ne sera plus « ami » et ne verra plus un journal réservé aux amis
router.delete('/:username/follower', requireAuth, loadMember, async (req, res, next) => {
  try {
    await Follow.deleteOne({ follower: req.member._id, member: req.user._id });
    res.json({ relation: await relation(req.user, req.member._id) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
// Fil d'activité des membres suivis : GET /api/activity?before=<date>
module.exports.activityRoute = [
  requireAuth,
  async (req, res, next) => {
    try {
      const before = req.query.before ? new Date(String(req.query.before)) : null;
      if (before && Number.isNaN(before.getTime())) throw httpError(400, 'before must be a date');
      res.json({ items: await activity(req.user, before) });
    } catch (err) {
      next(err);
    }
  },
];
