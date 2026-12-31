const express = require('express');
const mongoose = require('mongoose');
const Review = require('../models/Review');
const User = require('../models/User');
const { publicBadges } = require('../services/badges');
const { notify } = require('../services/notifications');
const loadResto = require('../middleware/loadResto');
const { requireAuth, requireVerifiedMail, httpError } = require('../middleware/auth');
const { recomputeInsideRating } = require('../services/ratings');
const { pageParams, pageResult } = require('../utils/pagination');

const router = express.Router({ mergeParams: true });

async function loadReview(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.reviewId)) throw httpError(404, 'Review not found');
    const review = await Review.findOne({ _id: req.params.reviewId, resto: req.resto._id });
    if (!review) throw httpError(404, 'Review not found');
    req.review = review;
    next();
  } catch (err) {
    next(err);
  }
}

function requireAuthorOrAdmin(req, res, next) {
  if (req.user.role !== 'admin' && !req.review.user.equals(req.user._id)) return next(httpError(403, 'Forbidden'));
  next();
}

// Répondre à un avis : un propriétaire du resto (restos du compte) ou un admin
function requireResponder(req, res, next) {
  const owns = (req.user.restos || []).some((id) => id.equals(req.resto._id));
  if (req.user.role !== 'admin' && !owns) return next(httpError(403, 'Only the resto owner can reply to reviews'));
  next();
}

router.get('/', loadResto, async (req, res, next) => {
  try {
    const p = pageParams(req.query);
    const filter = { resto: req.resto._id };
    const [items, total] = await Promise.all([
      Review.find(filter).sort({ date: -1, _id: 1 }).skip(p.skip).limit(p.limit).populate('user', 'username showcase').lean(),
      Review.countDocuments(filter),
    ]);
    for (const { user } of items) {
      if (!user) continue;
      if (user.showcase?.length) user.badges = publicBadges(user.showcase);
      delete user.showcase;
    }
    res.json(pageResult(items, total, p));
  } catch (err) {
    next(err);
  }
});

// L'avis de l'utilisateur connecté sur ce resto (null s'il n'en a pas écrit)
router.get('/mine', requireAuth, loadResto, async (req, res, next) => {
  try {
    res.json({ review: await Review.findOne({ resto: req.resto._id, user: req.user._id }).lean() });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, requireVerifiedMail, loadResto, async (req, res, next) => {
  try {
    if ((req.user.restos || []).some((id) => id.equals(req.resto._id))) {
      throw httpError(403, 'You cannot review your own resto');
    }
    const { rating, comment } = req.body || {};
    const review = await Review.create({ resto: req.resto._id, user: req.user._id, rating, comment, date: new Date() });
    await recomputeInsideRating(req.resto._id);
    const owners = await User.find({ restos: req.resto._id }).distinct('_id');
    const targets = [...owners, req.resto.added_by].filter((id) => id && !id.equals(req.user._id));
    await notify(targets, 'new_review', `${req.user.username} a donné son avis sur ${req.resto.name}.`, { resto: req.resto._id, review: review._id });
    res.status(201).json({ review });
  } catch (err) {
    if (err.code === 11000) return next(httpError(409, 'You already reviewed this resto'));
    next(err);
  }
});

router.patch('/:reviewId', requireAuth, loadResto, loadReview, requireAuthorOrAdmin, async (req, res, next) => {
  try {
    const { rating, comment } = req.body || {};
    if (rating !== undefined) req.review.rating = rating;
    if (comment !== undefined) req.review.comment = comment;
    await req.review.save();
    await recomputeInsideRating(req.resto._id);
    res.json({ review: req.review });
  } catch (err) {
    next(err);
  }
});

// PUT { text } : crée ou remplace la réponse ; l'auteur de l'avis n'est prévenu qu'à la première réponse
router.put('/:reviewId/reply', requireAuth, loadResto, loadReview, requireResponder, async (req, res, next) => {
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text || text.length > 1000) throw httpError(400, 'text must be 1 to 1000 characters');
    const first = !req.review.reply?.text;
    req.review.reply = { text, user: req.user._id, date: new Date() };
    await req.review.save();
    if (first && !req.review.user.equals(req.user._id)) {
      await notify(req.review.user, 'review_reply', `${req.resto.name} a répondu à ton avis.`, { resto: req.resto._id, review: req.review._id });
    }
    res.json({ review: req.review });
  } catch (err) {
    next(err);
  }
});

router.delete('/:reviewId/reply', requireAuth, loadResto, loadReview, requireResponder, async (req, res, next) => {
  try {
    req.review.reply = undefined;
    await req.review.save();
    res.json({ review: req.review });
  } catch (err) {
    next(err);
  }
});

router.delete('/:reviewId', requireAuth, loadResto, loadReview, requireAuthorOrAdmin, async (req, res, next) => {
  try {
    await req.review.deleteOne();
    await recomputeInsideRating(req.resto._id);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

module.exports = router;