const express = require('express');
const mongoose = require('mongoose');
const Claim = require('../models/Claim');
const Resto = require('../models/Resto');
const { requireAuth, requireRole, httpError } = require('../middleware/auth');
const Challenge = require('../models/Challenge');
const { prepareClaim, submitClaim, sameDomainAsSite } = require('../services/claims');
const { startChallenge, confirmChallenge, knownContacts, publicView, mask } = require('../services/challenges');
const { available } = require('../services/messaging');

const { waitingQuestions } = require('../services/community');

const router = express.Router();
router.use(requireAuth);

const MAX_PENDING_CLAIMS = 20;

// Mes restos (rattachés à mon compte) et mes demandes de rattachement
router.get('/mine', async (req, res, next) => {
  try {
    const [restos, claims] = await Promise.all([
      Resto.find({ _id: { $in: req.user.restos || [] } }).select('name location.city location.street verified status rejection_reason').sort({ name: 1 }).lean(),
      Claim.find({ user: req.user._id, status: { $ne: 'approved' } }).sort({ created_at: -1 }).populate('resto', 'name location.city location.street').lean(),
    ]);
    const waiting = await waitingQuestions(restos.map((r) => r._id));
    for (const r of restos) r.questions = waiting.get(String(r._id)) || 0;
    res.json({ restos, claims: claims.filter((c) => c.resto) });
  } catch (err) {
    next(err);
  }
});

// POST { resto, siret, company_name } : demande à être rattaché à un resto existant (réservé aux comptes restaurateur).
// Le SIRET est confronté à la base Sirene tout de suite ; un admin tranche ensuite en voyant le résultat.
router.post('/', requireRole('restaurateur'), async (req, res, next) => {
  try {
    const id = req.body?.resto;
    if (!mongoose.isValidObjectId(id)) throw httpError(400, 'resto must be a valid id');
    const resto = await Resto.findById(id).select('name status location');
    if (!resto || resto.status === 'rejected') throw httpError(404, 'Resto not found');
    if ((req.user.restos || []).some((r) => r.equals(resto._id))) throw httpError(409, 'This resto is already yours');
    if ((await Claim.countDocuments({ user: req.user._id, status: 'pending' })) >= MAX_PENDING_CLAIMS) {
      throw httpError(429, `You can have up to ${MAX_PENDING_CLAIMS} pending requests`);
    }
    const claim = await submitClaim(req.user, resto, await prepareClaim(req.body, resto));
    res.status(201).json({ claim });
  } catch (err) {
    if (err.code === 11000) return next(httpError(409, 'You already sent a request for this resto'));
    next(err);
  }
});

// Canaux d'envoi disponibles pour les codes (l'e-mail, et le SMS seulement s'il est configuré)
router.get('/channels', (req, res) => res.json(available()));

// ---------- preuve par code : le demandeur prouve qu'il contrôle un contact du restaurant ----------
async function loadMyPendingClaim(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw httpError(404, 'Request not found');
  const claim = await Claim.findOne({ _id: req.params.id, user: req.user._id, status: 'pending' });
  if (!claim) throw httpError(404, 'Request not found');
  return claim;
}

// Contacts connus de l'appli pour ce resto, masqués (m***@c***.fr) : le demandeur reconnaît celui de son restaurant
router.get('/:id/contacts', requireRole('restaurateur'), async (req, res, next) => {
  try {
    const claim = await loadMyPendingClaim(req);
    const resto = await Resto.findById(claim.resto).select('name geo phone_numbers').lean();
    const channels = available();
    const items = (await knownContacts(resto)).map((c, index) => ({ index, channel: c.channel, masked: mask(c.channel, c.target), from: c.from })).filter((c) => channels[c.channel]);
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

// POST { channel, index } (contact connu) ou { channel, target } (adresse ou numéro saisi) : envoie un code au contact
router.post('/:id/verification', requireRole('restaurateur'), async (req, res, next) => {
  try {
    const claim = await loadMyPendingClaim(req);
    const { channel, index, target } = req.body || {};
    if (!['email', 'sms'].includes(channel)) throw httpError(400, 'channel must be email or sms');
    const resto = await Resto.findById(claim.resto).select('name geo phone_numbers').lean();
    let chosen = target;
    let source = 'typed';
    if (index !== undefined) {
      const known = (await knownContacts(resto))[index];
      if (!known || known.channel !== channel) throw httpError(400, 'unknown contact');
      chosen = known.target;
      source = 'known';
    }
    const challenge = await startChallenge({ purpose: 'claim', ref: claim._id, resto: claim.resto, channel, target: chosen, source, createdBy: req.user._id });
    res.status(201).json({ challenge: publicView(challenge) });
  } catch (err) {
    next(err);
  }
});

// POST { code } : valide le dernier code envoyé ; la preuve est alors visible par l'admin qui examine la demande
router.post('/:id/verification/confirm', requireRole('restaurateur'), async (req, res, next) => {
  try {
    const claim = await loadMyPendingClaim(req);
    const challenge = await Challenge.findOne({ purpose: 'claim', ref: claim._id, status: 'pending' }).sort({ created_at: -1 });
    if (!challenge) throw httpError(404, 'No code to confirm, request one first');
    await confirmChallenge(challenge, req.body?.code, req.user._id);
    const resto = await Resto.findById(claim.resto).select('website').lean();
    claim.proof = {
      challenge: challenge._id,
      channel: challenge.channel,
      masked: mask(challenge.channel, challenge.target),
      source: challenge.source,
      same_domain: challenge.channel === 'email' ? sameDomainAsSite(challenge.target, resto?.website) : undefined,
      verified_at: challenge.verified_at,
    };
    await claim.save();
    res.json({ proof: claim.proof });
  } catch (err) {
    next(err);
  }
});

// Annuler sa demande tant qu'elle est en attente
router.delete('/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw httpError(404, 'Request not found');
    const { deletedCount } = await Claim.deleteOne({ _id: req.params.id, user: req.user._id, status: 'pending' });
    if (!deletedCount) throw httpError(404, 'Request not found');
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

module.exports = router;
