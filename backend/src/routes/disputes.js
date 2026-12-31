const express = require('express');
const mongoose = require('mongoose');
const Dispute = require('../models/Dispute');
const Challenge = require('../models/Challenge');
const Resto = require('../models/Resto');
const User = require('../models/User');
const { requireAuth, requireRole, httpError } = require('../middleware/auth');
const { prepareClaim } = require('../services/claims');
const { confirmChallenge, publicView } = require('../services/challenges');
const { notify } = require('../services/notifications');

const router = express.Router();
router.use(requireAuth);

const MAX_OPEN_DISPUTES = 5;
const OPEN = ['open', 'verifying', 'verified'];

// POST { resto, siret, company_name, message } : « ce resto est le mien, pas celui du compte qui y est rattaché »
router.post('/', requireRole('restaurateur'), async (req, res, next) => {
  try {
    const id = req.body?.resto;
    if (!mongoose.isValidObjectId(id)) throw httpError(400, 'resto must be a valid id');
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (message.length < 10 || message.length > 1000) throw httpError(400, 'message must be 10 to 1000 characters');
    const resto = await Resto.findById(id).select('name status location siret');
    if (!resto || resto.status === 'rejected') throw httpError(404, 'Resto not found');

    const owners = await User.find({ restos: resto._id }).distinct('_id');
    if (!owners.length) throw httpError(409, 'This resto has no owner yet: send a rattachement request instead');
    if (owners.some((o) => o.equals(req.user._id))) throw httpError(409, 'This resto is already yours');
    if (await Dispute.exists({ resto: resto._id, challenger: req.user._id, status: { $in: OPEN } })) throw httpError(409, 'You already reported this resto');
    if ((await Dispute.countDocuments({ challenger: req.user._id, status: { $in: OPEN } })) >= MAX_OPEN_DISPUTES) {
      throw httpError(429, `You can have up to ${MAX_OPEN_DISPUTES} open reports`);
    }

    const proof = await prepareClaim(req.body, resto);
    const dispute = await Dispute.create({
      resto: resto._id,
      challenger: req.user._id,
      against: owners,
      message,
      siret: proof.siret,
      company_name: proof.company_name,
      checks: proof.checks,
      same_siret_as_resto: Boolean(resto.siret) && resto.siret === proof.siret,
    });
    const admins = await User.find({ role: 'admin' }).distinct('_id');
    await notify(admins, 'dispute_report', `${req.user.username} signale une usurpation sur « ${resto.name} ».`, { dispute: dispute._id, resto: resto._id });
    await notify(owners, 'dispute_opened', `Un autre restaurateur conteste ton rattachement à « ${resto.name} ». Notre équipe va vérifier, tu seras prévenu.`, { dispute: dispute._id, resto: resto._id });
    res.status(201).json({ dispute: { _id: dispute._id, status: dispute.status } });
  } catch (err) {
    next(err);
  }
});

// Les litiges où je suis le signalant ou le compte contesté ; l'identité de l'autre partie n'est jamais montrée
router.get('/mine', async (req, res, next) => {
  try {
    const items = await Dispute.find({ $or: [{ challenger: req.user._id }, { against: req.user._id }] })
      .sort({ created_at: -1 })
      .populate('resto', 'name location.city location.street')
      .populate('challenge')
      .lean();
    res.json({
      items: items
        .filter((d) => d.resto)
        .map((d) => ({
          _id: d._id,
          resto: d.resto,
          role: String(d.challenger) === String(req.user._id) ? 'challenger' : 'owner',
          status: d.status,
          message: String(d.challenger) === String(req.user._id) ? d.message : undefined,
          created_at: d.created_at,
          challenge: d.status === 'verifying' && d.challenge ? publicView(d.challenge) : undefined,
          verified_role: d.verified_role,
          outcome: d.outcome,
          note: d.note,
        })),
    });
  } catch (err) {
    next(err);
  }
});

// POST { code } : l'une des deux parties saisit le code reçu par le restaurant (le premier bon code est retenu, l'admin tranche)
router.post('/:id/verify', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw httpError(404, 'Report not found');
    const dispute = await Dispute.findOne({ _id: req.params.id, $or: [{ challenger: req.user._id }, { against: req.user._id }] });
    if (!dispute) throw httpError(404, 'Report not found');
    if (dispute.status !== 'verifying') throw httpError(409, 'No code is waiting for this report');
    const challenge = await Challenge.findOne({ _id: dispute.challenge, status: 'pending' });
    if (!challenge) throw httpError(409, 'This code is no longer valid, ask the admin for a new one');
    await confirmChallenge(challenge, req.body?.code, req.user._id);

    dispute.status = 'verified';
    dispute.verified_by = req.user._id;
    dispute.verified_role = String(dispute.challenger) === String(req.user._id) ? 'challenger' : 'owner';
    await dispute.save();
    const admins = await User.find({ role: 'admin' }).distinct('_id');
    await notify(admins, 'dispute_verified', `${req.user.username} (${dispute.verified_role === 'challenger' ? 'signalant' : 'compte rattaché'}) a saisi le bon code pour un litige.`, { dispute: dispute._id, resto: dispute.resto });
    res.json({ status: dispute.status, verified_role: dispute.verified_role });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
