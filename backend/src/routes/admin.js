const express = require('express');
const mongoose = require('mongoose');
const Resto = require('../models/Resto');
const Photo = require('../models/Photo');
const Review = require('../models/Review');
const Report = require('../models/Report');
const Claim = require('../models/Claim');
const Dispute = require('../models/Dispute');
const Suggestion = require('../models/Suggestion');
const { queueFilter } = require('../services/suggestions');
const { clearProfile } = require('../services/profile');
const Message = require('../models/Message');
const live = require('../services/live');
const Signal = require('../models/Signal');
const Post = require('../models/Post');
const Campaign = require('../models/Campaign');
const Find = require('../models/Find');
const { locateAddress, publishFind } = require('../services/finds');
const { stopCampaigns } = require('../services/ads');
const Question = require('../models/Question');
const { deletePosts, dropOfficialContent } = require('../services/community');
const User = require('../models/User');
const { startChallenge, publicView } = require('../services/challenges');
const { requireAuth, requireRole, httpError } = require('../middleware/auth');
const { notify } = require('../services/notifications');
const { removeImageFiles } = require('../services/images');
const { recomputeInsideRating } = require('../services/ratings');
const { pageParams, pageResult } = require('../utils/pagination');

// Espace de modération : réservé aux admins
const router = express.Router();
router.use(requireAuth, requireRole('admin'));

// Les fiches importées de données ouvertes n'encombrent pas la file : elles s'affichent « à confirmer » et se corrigent par signalement
const PENDING = { verified: false, status: { $ne: 'rejected' }, 'source.id': { $exists: false } };
const validId = (id) => mongoose.isValidObjectId(id);

router.get('/stats', async (req, res, next) => {
  try {
    const [pending, reports, claims, disputes, suggestions, campaigns, finds] = await Promise.all([
      Resto.countDocuments(PENDING),
      Report.aggregate([{ $match: { status: 'open' } }, { $group: { _id: { type: '$type', target: '$target' } } }, { $count: 'n' }]),
      Claim.countDocuments({ status: 'pending' }),
      Dispute.countDocuments({ status: { $ne: 'resolved' } }),
      queueFilter(req.user, true).then((filter) => Suggestion.countDocuments(filter)),
      Campaign.countDocuments({ status: 'pending' }),
      Find.countDocuments({ status: 'pending' }),
    ]);
    res.json({ pending, reports: reports[0] ? reports[0].n : 0, claims, disputes, suggestions, campaigns, finds });
  } catch (err) {
    next(err);
  }
});

// Le fil propose-t-il de bons restos ? Pour chaque raison affichée : combien de restos montrés, combien ouverts ensuite. Des totaux, sans noms.
router.get('/feed', async (req, res, next) => {
  try {
    const rows = await Signal.aggregate([
      { $match: { kind: 'resto', seen: { $gte: 1 }, seen_at: { $gte: new Date(Date.now() - 30 * 86_400_000) } } },
      { $group: { _id: { $ifNull: ['$why', 'none'] }, shown: { $sum: 1 }, opened: { $sum: { $cond: [{ $gt: ['$opens', 0] }, 1, 0] } } } },
      { $sort: { shown: -1 } },
    ]);
    res.json({ items: rows.map(({ _id, shown, opened }) => ({ why: _id, shown, opened })) });
  } catch (err) {
    next(err);
  }
});

// ---------- mises en avant ----------
// Les demandes d'abord (la plus ancienne en tête), puis celles en cours
router.get('/campaigns', async (req, res, next) => {
  try {
    const items = await Campaign.find({ status: { $in: ['pending', 'active', 'paused'] } }).sort({ status: -1, created_at: 1 }).limit(100).populate('resto', 'name location.city verified').populate('user', 'username mail').lean();
    res.json({ items: items.filter((c) => c.resto) });
  } catch (err) {
    next(err);
  }
});

// POST { reason } pour un refus. Le paiement se règle en dehors de l'appli : lancer une campagne suppose qu'il est fait.
router.post('/campaigns/:id/:decision', async (req, res, next) => {
  try {
    const accept = req.params.decision === 'activate';
    if ((!accept && req.params.decision !== 'reject') || !validId(req.params.id)) throw httpError(404, 'Not found');
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (!accept && (reason.length < 3 || reason.length > 300)) throw httpError(400, 'reason must be 3 to 300 characters');
    const campaign = await Campaign.findOneAndUpdate({ _id: req.params.id, status: 'pending' }, { $set: accept ? { status: 'active', started_at: new Date() } : { status: 'rejected', reason, ended_at: new Date() } }, { returnDocument: 'after' }).populate('resto', 'name');
    if (!campaign) throw httpError(409, 'This request was already handled');
    const name = campaign.resto?.name;
    await notify(campaign.user, accept ? 'campaign_active' : 'campaign_rejected', accept ? `La mise en avant de « ${name} » est lancée : ${campaign.views} vues utiles.` : `La mise en avant de « ${name} » n’a pas été acceptée : ${reason}`, { resto: campaign.resto?._id });
    res.json({ campaign });
  } catch (err) {
    next(err);
  }
});

// ---------- restos repérés dans des vidéos ----------
// Ce ne sont pas encore des fiches : rien n'est public avant « ajouter » (voir scripts/import-captions.js)
// Raisons d'attendre, lues dans les doutes écrits par l'import. Un resto peut en avoir plusieurs.
const REASONS = { address: /adresse introuvable/, closed: /peut-être fermé/, name: /nom à vérifier/, halal: /halal|porc|bacon|gélatine|alcool/, guessed: /trouvée par le nom/, other: /pas un resto|temporaire|à relire/ };

// GET /api/admin/finds?reason=address&by=compte : les vidéos les plus récentes d'abord, ce sont les restos les plus sûrs d'exister encore
router.get('/finds', async (req, res, next) => {
  try {
    const p = pageParams(req.query);
    const reason = Object.hasOwn(REASONS, req.query.reason ?? '') ? { doubts: REASONS[req.query.reason] } : {};
    const by = typeof req.query.by === 'string' && req.query.by ? { by: req.query.by } : {};
    const pending = { status: 'pending' };
    const filter = { ...pending, ...reason, ...by };
    const [items, total, accounts, ...counts] = await Promise.all([
      Find.find(filter).sort({ on: -1, _id: 1 }).skip(p.skip).limit(p.limit).lean(),
      Find.countDocuments(filter),
      Find.aggregate([{ $match: { ...pending, ...reason } }, { $group: { _id: '$by', n: { $sum: 1 } } }, { $sort: { n: -1, _id: 1 } }]),
      ...Object.values(REASONS).map((re) => Find.countDocuments({ ...pending, ...by, doubts: re })),
    ]);
    res.json({ ...pageResult(items, total, p), accounts: accounts.map((a) => ({ by: a._id, n: a.n })), reasons: Object.fromEntries(Object.keys(REASONS).map((key, i) => [key, counts[i]])) });
  } catch (err) {
    next(err);
  }
});

// Plusieurs à la fois : écarter, ou remettre dans la file ce qu'on vient d'écarter. Ajouter se fait un par un, adresse vérifiée.
const MOVES = { dismiss: ['pending', 'dismissed'], restore: ['dismissed', 'pending'] };
router.post('/finds/:move', async (req, res, next) => {
  try {
    const move = Object.hasOwn(MOVES, req.params.move) && MOVES[req.params.move];
    if (!move) throw httpError(404, 'Not found');
    const ids = req.body?.ids;
    if (!Array.isArray(ids) || !ids.length || ids.length > 50 || !ids.every((id) => typeof id === 'string' && validId(id))) throw httpError(400, 'ids must hold 1 to 50 ids');
    const { modifiedCount } = await Find.updateMany({ _id: { $in: ids }, status: move[0] }, { $set: { status: move[1] } });
    res.json({ moved: modifiedCount });
  } catch (err) {
    next(err);
  }
});

// add { name, street, zip, halal_note? } : l'équipe confirme que le resto est halal, avec l'adresse corrigée au besoin
router.post('/finds/:id/:decision', async (req, res, next) => {
  try {
    const add = req.params.decision === 'add';
    if ((!add && req.params.decision !== 'dismiss') || !validId(req.params.id)) throw httpError(404, 'Not found');
    const text = (key, max) => (typeof req.body?.[key] === 'string' ? req.body[key].trim().slice(0, max) : '');
    const [name, street, zip, note] = [text('name', 120), text('street', 200), text('zip', 20), text('halal_note', 120)];
    if (add && (name.length < 2 || street.length < 3 || !/^\d{5}$/.test(zip))) throw httpError(400, 'Give a name, a street and a zip code');
    const at = add ? await locateAddress({ street, zip }, { exact: false }).catch(() => null) : null;
    if (add && !at) throw httpError(400, 'This address was not found');
    // réservé d'abord : deux personnes ne peuvent pas l'ajouter deux fois
    const find = await Find.findOneAndUpdate({ _id: req.params.id, status: 'pending' }, { $set: { status: add ? 'added' : 'dismissed' } }, { returnDocument: 'after' }).lean();
    if (!find) throw httpError(409, 'This request was already handled');
    if (!add) return res.json({ find });
    try {
      const resto = await publishFind({ ...find, name, at, halal_note: note || undefined });
      await Find.updateOne({ _id: find._id }, { $set: { resto: resto._id } });
      res.json({ resto: { _id: resto._id, name: resto.name } });
    } catch (err) {
      await Find.updateOne({ _id: find._id }, { $set: { status: 'pending' } });
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

// ---------- fiches de restos ----------
// GET /api/admin/restos?filter=pending|rejected : la plus ancienne d'abord (file d'attente)
router.get('/restos', async (req, res, next) => {
  try {
    const filter = req.query.filter === 'rejected' ? { status: 'rejected' } : PENDING;
    const p = pageParams(req.query);
    const [restos, total] = await Promise.all([
      Resto.find(filter).sort({ created_at: 1, _id: 1 }).skip(p.skip).limit(p.limit).populate('added_by', 'username').populate('cuisines', 'cuisine_name').lean(),
      Resto.countDocuments(filter),
    ]);
    const photos = await Photo.find({ resto: { $in: restos.map((r) => r._id) } }).sort({ created_at: -1 }).select('url thumb resto').lean();
    for (const r of restos) r.photos = photos.filter((ph) => String(ph.resto) === String(r._id)).slice(0, 6);
    res.json(pageResult(restos, total, p));
  } catch (err) {
    next(err);
  }
});

async function moderate(req, res, next, update) {
  try {
    if (!validId(req.params.id)) throw httpError(404, 'Resto not found');
    const resto = await Resto.findByIdAndUpdate(req.params.id, update, { returnDocument: 'after' });
    if (!resto) throw httpError(404, 'Resto not found');
    // un refus concerne aussi le restaurateur rattaché, pas seulement la personne qui a ajouté la fiche
    const owners = resto.status === 'rejected' ? await User.distinct('_id', { restos: resto._id }) : [];
    const told = [resto.added_by, ...owners].filter((id) => id && !id.equals(req.user._id));
    if (told.length) {
      if (resto.verified) await notify(told, 'resto_verified', `Ta fiche « ${resto.name} » a été validée, elle est visible par tous.`, { resto: resto._id });
      else if (resto.status === 'rejected') await notify(told, 'resto_rejected', `La fiche « ${resto.name} » a été refusée : ${resto.rejection_reason}`, { resto: resto._id });
    }
    res.locals.progressFor = [resto.added_by];
    res.json({ resto });
  } catch (err) {
    next(err);
  }
}

router.post('/restos/:id/verify', (req, res, next) =>
  moderate(req, res, next, { $set: { verified: true, status: 'active' }, $unset: { rejection_reason: '' } })
);

router.post('/restos/:id/reject', (req, res, next) => {
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (reason.length < 3 || reason.length > 300) return next(httpError(400, 'reason must be 3 to 300 characters'));
  return moderate(req, res, next, { $set: { verified: false, status: 'rejected', rejection_reason: reason } });
});

// remet une fiche refusée dans la file « à vérifier »
router.post('/restos/:id/restore', (req, res, next) => moderate(req, res, next, { $set: { verified: false, status: 'active' }, $unset: { rejection_reason: '' } }));

// ---------- demandes de rattachement des restaurateurs ----------
// GET /api/admin/claims : les demandes en attente, la plus ancienne d'abord
router.get('/claims', async (req, res, next) => {
  try {
    const p = pageParams(req.query);
    const filter = { status: 'pending' };
    const [items, total] = await Promise.all([
      Claim.find(filter).sort({ created_at: 1 }).skip(p.skip).limit(p.limit).populate('user', 'username mail').populate('resto', 'name location verified status website').populate('proof.challenge', 'target channel source').lean(),
      Claim.countDocuments(filter),
    ]);
    // combien de comptes sont déjà rattachés à chaque resto (pour repérer une demande sur un resto déjà pris)
    for (const c of items) if (c.resto) c.owners = await User.countDocuments({ restos: c.resto._id });
    res.json(pageResult(items, total, p));
  } catch (err) {
    next(err);
  }
});

async function loadPendingClaim(req) {
  if (!validId(req.params.id)) throw httpError(404, 'Request not found');
  const claim = await Claim.findOne({ _id: req.params.id, status: 'pending' });
  if (!claim) throw httpError(404, 'Request not found');
  return claim;
}

// L'admin a vérifié que la personne est bien du resto : on la rattache et on certifie la fiche
router.post('/claims/:id/approve', async (req, res, next) => {
  try {
    const claim = await loadPendingClaim(req);
    const resto = await Resto.findByIdAndUpdate(claim.resto, { $set: { verified: true, status: 'active', siret: claim.siret }, $unset: { rejection_reason: '' } }, { returnDocument: 'after' }).catch((err) => {
      if (err.code === 11000) throw httpError(409, 'This SIRET is already linked to another resto');
      throw err;
    });
    if (!resto) throw httpError(404, 'Resto not found');
    await User.updateOne({ _id: claim.user }, { $addToSet: { restos: resto._id } });
    Object.assign(claim, { status: 'approved', resolved_by: req.user._id, resolved_at: new Date() });
    await claim.save();
    await notify(claim.user, 'claim_approved', `Tu es maintenant rattaché à « ${resto.name} » : tu peux modifier la fiche et répondre aux avis.`, { resto: resto._id });
    res.locals.progressFor = [claim.user];
    res.json({ claim });
  } catch (err) {
    next(err);
  }
});

router.post('/claims/:id/reject', async (req, res, next) => {
  try {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (reason.length < 3 || reason.length > 300) throw httpError(400, 'reason must be 3 to 300 characters');
    const claim = await loadPendingClaim(req);
    Object.assign(claim, { status: 'rejected', rejection_reason: reason, resolved_by: req.user._id, resolved_at: new Date() });
    await claim.save();
    const resto = await Resto.findById(claim.resto).select('name').lean();
    await notify(claim.user, 'claim_rejected', `Ta demande pour « ${resto?.name || 'ce resto'} » a été refusée : ${reason}`, { resto: claim.resto });
    res.json({ claim });
  } catch (err) {
    next(err);
  }
});

// ---------- litiges : un restaurateur affirme qu'un resto rattaché à un autre compte est le sien ----------
// GET /api/admin/disputes : les litiges non résolus, le plus ancien d'abord, avec les deux parties
router.get('/disputes', async (req, res, next) => {
  try {
    const p = pageParams(req.query);
    const filter = { status: { $ne: 'resolved' } };
    const [items, total] = await Promise.all([
      Dispute.find(filter)
        .sort({ created_at: 1 })
        .skip(p.skip)
        .limit(p.limit)
        .populate('challenger', 'username mail')
        .populate('against', 'username mail')
        .populate('resto', 'name location siret website phone_numbers')
        .populate('challenge', 'channel target source status expires_at attempts')
        .lean(),
      Dispute.countDocuments(filter),
    ]);
    res.json(pageResult(items, total, p));
  } catch (err) {
    next(err);
  }
});

async function loadOpenDispute(req) {
  if (!validId(req.params.id)) throw httpError(404, 'Report not found');
  const dispute = await Dispute.findOne({ _id: req.params.id, status: { $ne: 'resolved' } });
  if (!dispute) throw httpError(404, 'Report not found');
  return dispute;
}

// POST { channel, target } : l'admin saisit LUI-MÊME le contact du restaurant (trouvé indépendamment : appel au numéro public,
// site officiel...) et un code y est envoyé. Les deux parties sont invitées à le saisir ; seul celui qui contrôle ce contact le connaît.
router.post('/disputes/:id/verification', async (req, res, next) => {
  try {
    const dispute = await loadOpenDispute(req);
    const { channel, target } = req.body || {};
    const challenge = await startChallenge({ purpose: 'dispute', ref: dispute._id, resto: dispute.resto, channel, target, source: 'admin', createdBy: req.user._id });
    dispute.challenge = challenge._id;
    dispute.status = 'verifying';
    dispute.verified_by = undefined;
    dispute.verified_role = undefined;
    await dispute.save();
    const resto = await Resto.findById(dispute.resto).select('name').lean();
    const text = `Un code a été envoyé au contact du restaurant « ${resto?.name} » (${publicView(challenge).masked}). Si c’est le tien, saisis-le dans « Mes restaurants » pour prouver que tu contrôles ce contact. Il est valable 15 minutes.`;
    await notify([dispute.challenger, ...dispute.against], 'dispute_verification', text, { dispute: dispute._id, resto: dispute.resto });
    res.json({ challenge: publicView(challenge) });
  } catch (err) {
    next(err);
  }
});

// POST { outcome: 'transfer' | 'keep', note } : l'admin départage. « transfer » rattache le resto au signalant et le retire aux autres comptes.
router.post('/disputes/:id/resolve', async (req, res, next) => {
  try {
    const { outcome } = req.body || {};
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
    if (!['transfer', 'keep'].includes(outcome)) throw httpError(400, 'outcome must be transfer or keep');
    if (note.length < 3 || note.length > 300) throw httpError(400, 'note must be 3 to 300 characters');
    const dispute = await loadOpenDispute(req);
    const resto = await Resto.findById(dispute.resto).select('name');
    if (!resto) throw httpError(404, 'Resto not found');

    if (outcome === 'transfer') {
      await Resto.updateOne({ _id: resto._id }, { $set: { siret: dispute.siret, verified: true } }).catch((err) => {
        if (err.code === 11000) throw httpError(409, 'This SIRET is already linked to another resto');
        throw err;
      });
      await User.updateMany({ _id: { $in: dispute.against } }, { $pull: { restos: resto._id } });
      await stopCampaigns({ resto: resto._id, user: { $in: dispute.against } });
      await dropOfficialContent(resto._id, dispute.against); // ce qu'ils ont publié au nom du resto part avec eux
      await User.updateOne({ _id: dispute.challenger }, { $addToSet: { restos: resto._id } });
    }
    Object.assign(dispute, { status: 'resolved', outcome, note, resolved_by: req.user._id, resolved_at: new Date() });
    await dispute.save();

    const transfer = outcome === 'transfer';
    await notify(dispute.challenger, 'dispute_resolved', transfer ? `« ${resto.name} » est maintenant rattaché à ton compte. ${note}` : `Ton signalement sur « ${resto.name} » n’a pas été retenu : ${note}`, { resto: resto._id });
    await notify(dispute.against, 'dispute_resolved', transfer ? `« ${resto.name} » n’est plus rattaché à ton compte après vérification : ${note}` : `Le litige sur « ${resto.name} » est clos : ton rattachement est confirmé. ${note}`, { resto: resto._id });
    res.json({ dispute });
  } catch (err) {
    next(err);
  }
});

// ---------- signalements ----------
// GET /api/admin/reports : un élément par contenu signalé, avec le nombre de signalements et leurs motifs
router.get('/reports', async (req, res, next) => {
  try {
    const groups = await Report.aggregate([
      { $match: { status: 'open' } },
      { $sort: { created_at: 1 } },
      {
        $group: {
          _id: { type: '$type', target: '$target' },
          id: { $first: '$_id' }, // sert à traiter tout le groupe (voir /resolve)
          resto: { $first: '$resto' },
          count: { $sum: 1 },
          reasons: { $addToSet: '$reason' },
          details: { $push: '$details' },
          reporters: { $push: '$reporter' },
          first_at: { $first: '$created_at' },
        },
      },
      { $sort: { count: -1, first_at: 1 } },
      { $limit: 100 },
    ]);

    const ids = (type) => groups.filter((g) => g._id.type === type).map((g) => g._id.target);
    const [restos, photos, reviews, users, profiles, messages, posts, questions, answered] = await Promise.all([
      Resto.find({ _id: { $in: [...ids('resto'), ...groups.map((g) => g.resto)] } }).select('name location.city status verified').lean(),
      Photo.find({ _id: { $in: ids('photo') } }).select('url thumb caption user').lean(),
      Review.find({ _id: { $in: ids('review') } }).select('rating comment user').lean(),
      mongoose.model('User').find({ _id: { $in: groups.flatMap((g) => g.reporters) } }).select('username').lean(),
      mongoose.model('User').find({ _id: { $in: ids('user') } }).select('username profile').lean(),
      Message.find({ _id: { $in: ids('message') } }).select('text user').populate('user', 'username').lean(),
      Post.find({ _id: { $in: ids('post') } }).select('text photo').lean(),
      Question.find({ _id: { $in: ids('question') } }).select('text').lean(),
      Question.find({ 'answers._id': { $in: ids('answer') } }).select('text answers').lean(),
    ]);
    const byId = (list) => new Map(list.map((x) => [String(x._id), x]));
    const [R, P, V, U] = [byId(restos), byId(photos), byId(reviews), byId(users)];
    const byType = { resto: R, photo: P, review: V, user: byId(profiles), message: byId(messages), post: byId(posts), question: byId(questions), answer: byId(answered.flatMap((q) => q.answers.map((a) => ({ _id: a._id, text: a.text, question: q.text })))) };

    res.json({
      items: groups.map((g) => {
        const type = g._id.type;
        const content = byType[type]?.get(String(g._id.target));
        return {
          id: g.id,
          type,
          target: g._id.target,
          resto: R.get(String(g.resto)) || null,
          content: content || null, // null : déjà supprimé
          count: g.count,
          reasons: g.reasons,
          details: g.details.filter(Boolean).slice(0, 5),
          reporters: g.reporters.slice(0, 5).map((id) => (U.get(String(id)) || {}).username).filter(Boolean),
          created_at: g.first_at,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/reports/:id/resolve { action: 'remove' | 'dismiss' } : traite tous les signalements ouverts du même contenu
router.post('/reports/:id/resolve', async (req, res, next) => {
  try {
    const action = req.body?.action;
    if (!['remove', 'dismiss'].includes(action)) throw httpError(400, 'action must be remove or dismiss');
    if (!validId(req.params.id)) throw httpError(404, 'Report not found');
    const report = await Report.findOne({ _id: req.params.id, status: 'open' });
    if (!report) throw httpError(404, 'Report not found');

    if (action === 'remove') {
      let author;
      if (report.type === 'photo') {
        const photo = await Photo.findByIdAndDelete(report.target);
        if (photo) await removeImageFiles(photo).catch(() => {});
        author = photo?.user;
      } else if (report.type === 'review') {
        const review = await Review.findByIdAndDelete(report.target);
        if (review) await recomputeInsideRating(report.resto);
        author = review?.user;
      } else if (report.type === 'message') {
        const message = await Message.findByIdAndDelete(report.target);
        if (message) live.send(message.group, 'deleted', { _id: message._id });
        author = message?.user;
      } else if (report.type === 'post') {
        author = (await Post.findById(report.target).select('user').lean())?.user;
        await deletePosts({ _id: report.target });
      } else if (report.type === 'question') {
        author = (await Question.findByIdAndDelete(report.target))?.user;
      } else if (report.type === 'answer') {
        const question = await Question.findOneAndUpdate({ 'answers._id': report.target }, { $pull: { answers: { _id: report.target } } });
        author = question?.answers.id(report.target)?.user;
        // une question ajoutée par le resto n'a pas de sens sans sa réponse
        if (question?.by_resto) await question.deleteOne();
      } else if (report.type === 'user') {
        // le compte reste : seul ce qui est écrit sur le profil est effacé
        author = await clearProfile(report.target);
      } else {
        const resto = await Resto.findByIdAndUpdate(report.target, { $set: { verified: false, status: 'rejected', rejection_reason: `Signalement : ${report.reason}` } });
        author = resto && [resto.added_by, ...(await User.distinct('_id', { restos: resto._id }))].filter(Boolean);
      }
      const what = { photo: 'Ta photo', review: 'Ton avis', resto: 'Ta fiche', user: 'Le contenu de ton profil', message: 'Ton message', post: 'Ta publication', question: 'Ta question', answer: 'Ta réponse' }[report.type];
      if (author) await notify(author, 'content_removed', `${what} a été retiré(e) suite à un signalement.`, { resto: report.resto });
    }

    res.locals.progressFor = [report.reporter];
    const { modifiedCount } = await Report.updateMany(
      { type: report.type, target: report.target, status: 'open' },
      { $set: { status: 'resolved', resolution: action === 'remove' ? 'removed' : 'dismissed', resolved_by: req.user._id, resolved_at: new Date() } }
    );
    res.json({ resolved: modifiedCount, action });
  } catch (err) {
    next(err);
  }
});

module.exports = router;