const express = require('express');
const mongoose = require('mongoose');
const Group = require('../models/Group');
const Message = require('../models/Message');
const Outing = require('../models/Outing');
const Resto = require('../models/Resto');
const User = require('../models/User');
const { requireAuth, httpError } = require('../middleware/auth');
const { createLimiter, tooMany } = require('../middleware/rateLimit');
const live = require('../services/live');
const { relation } = require('../services/members');
const { notify } = require('../services/notifications');
const { newCode, memberCards, presentOutings, presentMessage, postMessage, decide, ideas, removeMember, deleteGroup } = require('../services/groups');

const router = express.Router();
router.use(requireAuth);

const MAX_GROUPS = 30;
const MAX_MEMBERS = 30;
const MAX_OPEN_OUTINGS = 5;
const MAX_CHOICES = 20;
const PAGE = 50;
const messagesPerMinute = createLimiter({ max: 30, windowMs: 60_000 });

const wrap = (handler) => async (req, res, next) => {
  try {
    await handler(req, res);
  } catch (err) {
    next(err);
  }
};
const validId = (id) => mongoose.isValidObjectId(id);
const me = (req) => req.group.members.find((m) => m.user.equals(req.user._id));

// Un groupe n'existe que pour ses membres : les autres reçoivent la même réponse que s'il n'existait pas
const loadGroup = (req, res, next) =>
  wrap(async () => {
    const group = validId(req.params.id) && (await Group.findOne({ _id: req.params.id, 'members.user': req.user._id }));
    if (!group) throw httpError(404, 'Group not found');
    req.group = group;
    next();
  })(req, res, next);
const requireOwner = (req, res, next) => next(req.group.owner.equals(req.user._id) ? undefined : httpError(403, 'Only the group owner can do this'));
const loadOuting = (req, res, next) =>
  wrap(async () => {
    const outing = validId(req.params.outing) && (await Outing.findOne({ _id: req.params.outing, group: req.group._id }));
    if (!outing) throw httpError(404, 'Outing not found');
    req.outing = outing;
    next();
  })(req, res, next);

function readName(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 40) throw httpError(400, 'name must be 1 to 40 characters');
  return name;
}

async function checkRoom(userId, group) {
  if ((await Group.countDocuments({ 'members.user': userId })) >= MAX_GROUPS) throw httpError(400, `You can be in up to ${MAX_GROUPS} groups`);
  if (group && group.members.length >= MAX_MEMBERS) throw httpError(400, `A group can have up to ${MAX_MEMBERS} members`);
}

// Ajout atomique : jamais deux fois la même personne, jamais au-delà de la limite
const addMember = async (group, userId) =>
  (await Group.updateOne({ _id: group._id, 'members.user': { $ne: userId }, [`members.${MAX_MEMBERS - 1}`]: { $exists: false } }, { $push: { members: { user: userId, joined_at: new Date(), read_at: new Date() } } })).modifiedCount > 0;

// ---------- groupes ----------
router.get('/', wrap(async (req, res) => {
  const groups = await Group.find({ 'members.user': req.user._id }).lean();
  const items = await Promise.all(
    groups.map(async (g) => {
      const { read_at: readAt } = g.members.find((m) => m.user.equals(req.user._id));
      const [unread, open, last] = await Promise.all([
        Message.countDocuments({ group: g._id, created_at: { $gt: readAt }, user: { $exists: true, $ne: req.user._id } }),
        Outing.countDocuments({ group: g._id, status: 'open' }),
        Message.findOne({ group: g._id }).sort({ _id: -1 }).select('created_at').lean(),
      ]);
      return { _id: g._id, name: g.name, members: g.members.length, unread, open, at: last?.created_at || g.created_at };
    })
  );
  res.json({ items: items.sort((a, b) => b.at - a.at) });
}));

router.post('/', wrap(async (req, res) => {
  const name = readName(req.body);
  await checkRoom(req.user._id);
  const group = await Group.create({ name, owner: req.user._id, members: [{ user: req.user._id }], invite_code: newCode() });
  res.status(201).json({ group: { _id: group._id, name: group.name } });
}));

// Mes sorties en cours, avec les votes : pour voter sans ouvrir le groupe
router.get('/outings/votes', wrap(async (req, res) => {
  const groups = await Group.find({ 'members.user': req.user._id }).select('name').lean();
  const names = new Map(groups.map((g) => [String(g._id), g.name]));
  const outings = await Outing.find({ group: { $in: groups.map((g) => g._id) }, status: 'open' }).sort({ created_at: -1 }).limit(3);
  const items = await presentOutings(outings, req.user._id);
  res.json({ items: items.map((o, i) => ({ ...o, group: { _id: outings[i].group, name: names.get(String(outings[i].group)) } })) });
}));

// Toutes mes sorties en cours : sert à proposer un resto depuis sa fiche
router.get('/outings/open', wrap(async (req, res) => {
  const groups = await Group.find({ 'members.user': req.user._id }).select('name').lean();
  const names = new Map(groups.map((g) => [String(g._id), g.name]));
  const outings = await Outing.find({ group: { $in: groups.map((g) => g._id) }, status: 'open' }).sort({ created_at: -1 }).select('group title when choices.resto').lean();
  res.json({ items: outings.map((o) => ({ _id: o._id, group: { _id: o.group, name: names.get(String(o.group)) }, title: o.title, when: o.when, restos: o.choices.map((c) => c.resto) })) });
}));

// Lien d'invitation : ce qu'on rejoint, puis rejoindre
const byCode = async (code) => {
  const group = await Group.findOne({ invite_code: String(code) });
  if (!group) throw httpError(404, 'This invitation is no longer valid');
  return group;
};
router.get('/join/:code', wrap(async (req, res) => {
  const group = await byCode(req.params.code);
  const owner = await User.findById(group.owner).select('username').lean();
  res.json({ group: { _id: group._id, name: group.name, members: group.members.length, owner: owner?.username, joined: Boolean(me({ ...req, group, user: req.user })) } });
}));
router.post('/join/:code', wrap(async (req, res) => {
  const group = await byCode(req.params.code);
  if (!group.members.some((m) => m.user.equals(req.user._id))) {
    await checkRoom(req.user._id, group);
    if (await addMember(group, req.user._id)) {
      await postMessage(group, null, `${req.user.username} a rejoint le groupe.`);
      live.send(group._id, 'update');
    }
  }
  res.json({ group: { _id: group._id, name: group.name } });
}));

router.get('/:id', loadGroup, wrap(async (req, res) => {
  const { group } = req;
  const [members, open, past, messages] = await Promise.all([
    memberCards(group),
    Outing.find({ group: group._id, status: 'open' }).sort({ created_at: -1 }),
    Outing.find({ group: group._id, status: 'decided' }).sort({ decided_at: -1 }).limit(10),
    Message.find({ group: group._id }).sort({ _id: -1 }).limit(PAGE).lean(),
  ]);
  res.json({
    group: { _id: group._id, name: group.name, is_owner: group.owner.equals(req.user._id), invite_code: group.invite_code, members },
    outings: await presentOutings([...open, ...past], req.user._id),
    messages: messages.reverse().map(presentMessage),
    more: messages.length === PAGE,
  });
}));

router.patch('/:id', loadGroup, requireOwner, wrap(async (req, res) => {
  const set = {};
  if (req.body?.name !== undefined) set.name = readName(req.body);
  if (req.body?.new_invite === true) set.invite_code = newCode(); // l'ancien lien ne marche plus
  await Group.updateOne({ _id: req.group._id }, { $set: set });
  live.send(req.group._id, 'update');
  res.json({ group: { _id: req.group._id, name: set.name || req.group.name, invite_code: set.invite_code || req.group.invite_code } });
}));

router.delete('/:id', loadGroup, requireOwner, wrap(async (req, res) => {
  await deleteGroup(req.group._id);
  res.status(204).end();
}));

// Ajouter directement quelqu'un : seulement un ami (suivi mutuel). Les autres passent par le lien d'invitation.
router.post('/:id/members', loadGroup, wrap(async (req, res) => {
  const other = await User.findOne({ username: String(req.body?.username || '') }).select('_id username').lean();
  if (!other) throw httpError(404, 'Member not found');
  if (!(await relation(req.user, other._id)).friends) throw httpError(403, 'You can only add your friends');
  if (!req.group.members.some((m) => m.user.equals(other._id))) {
    await checkRoom(other._id, req.group);
    if (await addMember(req.group, other._id)) {
      await postMessage(req.group, null, `${req.user.username} a ajouté ${other.username}.`);
      await notify(other._id, 'group_added', `${req.user.username} t’a ajouté au groupe « ${req.group.name} ».`, { group: req.group._id, by: req.user._id });
      live.send(req.group._id, 'update');
    }
  }
  res.json({ members: await memberCards(await Group.findById(req.group._id)) });
}));

// Partir, ou (pour le créateur du groupe) retirer quelqu'un. Le lien change alors, pour ne pas pouvoir revenir avec.
router.delete('/:id/members/:user', loadGroup, wrap(async (req, res) => {
  const { user } = req.params;
  const leaving = String(req.user._id) === user;
  if (!leaving && !req.group.owner.equals(req.user._id)) throw httpError(403, 'Only the group owner can do this');
  const target = validId(user) && req.group.members.some((m) => m.user.equals(user)) && (await User.findById(user).select('username').lean());
  if (!target) throw httpError(404, 'Member not found');
  await removeMember(req.group, new mongoose.Types.ObjectId(user));
  if (!leaving) await Group.updateOne({ _id: req.group._id }, { $set: { invite_code: newCode() } });
  const rest = await Group.findById(req.group._id);
  if (rest) await postMessage(rest, null, leaving ? `${target.username} a quitté le groupe.` : `${target.username} a été retiré du groupe.`);
  res.status(204).end();
}));

// ---------- direct et messages ----------
router.get('/:id/live', loadGroup, (req, res) => live.join(req.group._id, req.user._id, res));

router.get('/:id/messages', loadGroup, wrap(async (req, res) => {
  const before = validId(req.query.before) ? { _id: { $lt: req.query.before } } : {};
  const messages = await Message.find({ group: req.group._id, ...before }).sort({ _id: -1 }).limit(PAGE).lean();
  res.json({ messages: messages.reverse().map(presentMessage), more: messages.length === PAGE });
}));

router.post('/:id/messages', loadGroup, wrap(async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 1000) throw httpError(400, 'text must be 1 to 1000 characters');
  const wait = messagesPerMinute.take(String(req.user._id));
  if (wait) throw tooMany(res, wait);
  res.status(201).json({ message: await postMessage(req.group, req.user, text) });
}));

router.post('/:id/read', loadGroup, wrap(async (req, res) => {
  await Group.updateOne({ _id: req.group._id, 'members.user': req.user._id }, { $set: { 'members.$.read_at': new Date() } });
  res.status(204).end();
}));

router.delete('/:id/messages/:message', loadGroup, wrap(async (req, res) => {
  const { deletedCount } = validId(req.params.message) ? await Message.deleteOne({ _id: req.params.message, group: req.group._id, user: req.user._id }) : {};
  if (!deletedCount) throw httpError(404, 'Message not found');
  live.send(req.group._id, 'deleted', { _id: req.params.message });
  res.status(204).end();
}));

// ---------- sorties ----------
router.get('/:id/ideas', loadGroup, wrap(async (req, res) => {
  const { lat, lng, city } = req.query;
  if ((lat === undefined || lng === undefined) && !String(city || '').trim()) throw httpError(400, 'Give a city or a position');
  res.json({ items: await ideas(req.group, req.query) });
}));

router.post('/:id/outings', loadGroup, wrap(async (req, res) => {
  const { title, when } = req.body || {};
  const date = when ? new Date(when) : undefined;
  if (date && (Number.isNaN(date.getTime()) || date < Date.now() - 3_600_000 || date > Date.now() + 366 * 86_400_000)) throw httpError(400, 'when must be a date in the coming year');
  if ((await Outing.countDocuments({ group: req.group._id, status: 'open' })) >= MAX_OPEN_OUTINGS) throw httpError(400, `A group can have up to ${MAX_OPEN_OUTINGS} open outings`);
  const outing = await Outing.create({ group: req.group._id, by: req.user._id, title, when: date });
  await postMessage(req.group, null, `${req.user.username} lance une sortie${outing.title ? ` : ${outing.title}` : ''}. À vous de proposer !`);
  await notify(req.group.members.map((m) => m.user).filter((id) => !id.equals(req.user._id)), 'outing_started', `« ${req.group.name} » : ${req.user.username} demande où on mange.`, { group: req.group._id, by: req.user._id });
  live.send(req.group._id, 'update');
  res.status(201).json({ outing: (await presentOutings([outing], req.user._id))[0] });
}));

// Répond avec la sortie à jour, et prévient les autres écrans
async function sendOuting(req, res, status = 200) {
  const outing = await Outing.findById(req.outing._id);
  live.send(req.group._id, 'update');
  res.status(status).json({ outing: (await presentOutings([outing], req.user._id))[0] });
}

router.post('/:id/outings/:outing/choices', loadGroup, loadOuting, wrap(async (req, res) => {
  const { resto } = req.body || {};
  if (!validId(resto) || !(await Resto.exists({ _id: resto, status: { $ne: 'rejected' } }))) throw httpError(404, 'Resto not found');
  // proposer, c'est voter pour
  const choice = { _id: new mongoose.Types.ObjectId(), resto, by: req.user._id, votes: { [req.user._id]: 'yes' } };
  const added = await Outing.updateOne({ _id: req.outing._id, status: 'open', 'choices.resto': { $ne: resto }, [`choices.${MAX_CHOICES - 1}`]: { $exists: false } }, { $push: { choices: choice } });
  if (!added.modifiedCount) {
    const now = await Outing.findById(req.outing._id).lean();
    if (now?.status !== 'open') throw httpError(409, 'This outing is already decided');
    throw now.choices.some((c) => String(c.resto) === String(resto)) ? httpError(409, 'This resto is already proposed') : httpError(400, `Up to ${MAX_CHOICES} restos per outing`);
  }
  await sendOuting(req, res, 201);
}));

router.delete('/:id/outings/:outing/choices/:choice', loadGroup, loadOuting, wrap(async (req, res) => {
  const choice = req.outing.choices.find((c) => String(c._id) === req.params.choice);
  if (!choice) throw httpError(404, 'Choice not found');
  if (!choice.by?.equals(req.user._id) && !req.group.owner.equals(req.user._id)) throw httpError(403, 'Forbidden');
  await Outing.updateOne({ _id: req.outing._id, status: 'open' }, { $pull: { choices: { _id: choice._id } } });
  await sendOuting(req, res);
}));

// PUT { vote: 'yes' | 'maybe' | 'no' | null } : null retire son vote
router.put('/:id/outings/:outing/choices/:choice/vote', loadGroup, loadOuting, wrap(async (req, res) => {
  const { vote } = req.body || {};
  if (vote !== null && !Outing.VOTES.includes(vote)) throw httpError(400, 'vote must be yes, maybe or no');
  if (!req.outing.choices.some((c) => String(c._id) === req.params.choice)) throw httpError(404, 'Choice not found');
  const key = `choices.$.votes.${req.user._id}`;
  const done = await Outing.updateOne({ _id: req.outing._id, status: 'open', 'choices._id': req.params.choice }, vote ? { $set: { [key]: vote } } : { $unset: { [key]: '' } });
  if (!done.matchedCount) throw httpError(409, 'This outing is already decided');
  await sendOuting(req, res);
}));

const requireHost = (req, res, next) => next(req.outing.by.equals(req.user._id) || req.group.owner.equals(req.user._id) ? undefined : httpError(403, 'Only the person who started the outing can do this'));

// POST { choice? } : choisit ce resto, ou celui en tête des votes
router.post('/:id/outings/:outing/decide', loadGroup, loadOuting, requireHost, wrap(async (req, res) => {
  if (req.outing.status !== 'open') throw httpError(409, 'This outing is already decided');
  if (!(await decide(req.group, req.outing, req.user, req.body?.choice))) throw httpError(400, 'Propose at least one resto first');
  await sendOuting(req, res);
}));

router.delete('/:id/outings/:outing', loadGroup, loadOuting, requireHost, wrap(async (req, res) => {
  await req.outing.deleteOne();
  live.send(req.group._id, 'update');
  res.status(204).end();
}));

module.exports = router;
