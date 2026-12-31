// Mises en avant, côté restaurateur. Le paiement en ligne n'existe pas encore : notre équipe lance chaque demande à la main (voir routes/admin.js).
const express = require('express');
const mongoose = require('mongoose');
const Campaign = require('../models/Campaign');
const Resto = require('../models/Resto');
const User = require('../models/User');
const { requireAuth, requireVerifiedMail, httpError } = require('../middleware/auth');
const { isFocused, wellRated } = require('../services/ads');
const { owns } = require('../services/community');
const { notify } = require('../services/notifications');

const router = express.Router();
const wrap = (handler) => (req, res, next) => handler(req, res, next).catch(next);
router.use(requireAuth);

async function ownResto(user, id) {
  const resto = mongoose.isValidObjectId(id) && (await Resto.findById(id).select('name status verified cuisines rating').lean());
  if (!resto) throw httpError(404, 'Resto not found');
  if (!owns(user, resto._id)) throw httpError(403, 'Only the resto owner can do this');
  return resto;
}
const FIELDS = 'views used opens status reason created_at started_at ended_at';

// GET ?resto=id : ses mises en avant, et ce qu'il faut pour en demander une
router.get('/', wrap(async (req, res) => {
  const resto = await ownResto(req.user, req.query.resto);
  const items = await Campaign.find({ resto: resto._id }).select(FIELDS).sort({ created_at: -1 }).limit(20).lean();
  res.json({
    resto: { _id: resto._id, name: resto.name }, items, packs: Campaign.PACKS,
    ready: { verified: Boolean(resto.verified) && resto.status !== 'rejected', cuisines: isFocused(resto), rated: Boolean(wellRated(resto)) },
  });
}));

// POST { resto, views }
router.post('/', requireVerifiedMail, wrap(async (req, res) => {
  const resto = await ownResto(req.user, req.body?.resto);
  if (!Campaign.PACKS.includes(req.body?.views)) throw httpError(400, `views must be one of ${Campaign.PACKS.join(', ')}`);
  if (!resto.verified || resto.status === 'rejected' || !isFocused(resto)) throw httpError(409, 'The resto must be verified and have one to four cuisines');
  let campaign;
  try {
    campaign = await Campaign.create({ resto: resto._id, user: req.user._id, views: req.body.views });
  } catch (err) {
    if (err.code === 11000) throw httpError(409, 'This resto already has a campaign');
    throw err;
  }
  await notify(await User.distinct('_id', { role: 'admin' }), 'campaign_request', `Demande de mise en avant : « ${resto.name} », ${campaign.views} vues utiles.`, { resto: resto._id });
  res.status(201).json({ campaign });
}));

// POST /:id/pause, /resume ou /stop
const MOVES = { pause: [['active'], { status: 'paused' }], resume: [['paused'], { status: 'active' }], stop: [['pending', 'active', 'paused'], { status: 'ended' }] };
router.post('/:id/:move', wrap(async (req, res) => {
  const move = Object.hasOwn(MOVES, req.params.move) && MOVES[req.params.move];
  const campaign = move && mongoose.isValidObjectId(req.params.id) && (await Campaign.findById(req.params.id).select('resto').lean());
  if (!campaign) throw httpError(404, 'Not found');
  await ownResto(req.user, campaign.resto);
  const [from, set] = move;
  const done = await Campaign.findOneAndUpdate({ _id: campaign._id, status: { $in: from } }, { $set: { ...set, ...(set.status === 'ended' && { ended_at: new Date() }) } }, { returnDocument: 'after' }).select(FIELDS).lean();
  if (!done) throw httpError(409, 'This campaign cannot change that way');
  res.json({ campaign: done });
}));

module.exports = router;
