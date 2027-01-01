const crypto = require('crypto');
const Cuisine = require('../models/Cuisine');
const Group = require('../models/Group');
const Message = require('../models/Message');
const Notification = require('../models/Notification');
const OpenHours = require('../models/OpenHours');
const Outing = require('../models/Outing');
const Resto = require('../models/Resto');
const User = require('../models/User');
const { isOpenAt } = require('../utils/openHours');
const live = require('./live');
const { PUBLIC_FIELDS, publicMember, restoCards } = require('./members');
const { notify } = require('./notifications');
const { searchRestos } = require('./restoSearch');
const { mergeTastes, tastesOf } = require('./tastes');

const newCode = () => crypto.randomBytes(12).toString('base64url');
const POINTS = { yes: 2, maybe: 1, no: -2 }; // un « non » pèse autant qu'un « oui » : on cherche un resto qui va à tout le monde

const score = (choice) => [...choice.votes.values()].reduce((n, v) => n + POINTS[v], 0);
const refusals = (choice) => [...choice.votes.values()].filter((v) => v === 'no').length;
/** Les propositions en tête : meilleur total, puis le moins de refus. Plusieurs si elles sont ex æquo. */
function leaders(choices) {
  const best = [...choices].sort((a, b) => score(b) - score(a) || refusals(a) - refusals(b));
  return best.filter((c) => score(c) === score(best[0]) && refusals(c) === refusals(best[0]));
}

async function memberCards(group) {
  const users = await User.find({ _id: { $in: group.members.map((m) => m.user) } }).select(PUBLIC_FIELDS).lean();
  return users.map((u) => ({ _id: u._id, ...publicMember(u), is_owner: u._id.equals(group.owner) }));
}

/** Sorties prêtes à afficher : restos, votes de chacun, et si chaque resto sera ouvert à l'heure prévue. */
async function presentOutings(outings, viewerId) {
  const ids = outings.flatMap((o) => [...o.choices.map((c) => c.resto), ...(o.winner ? [o.winner] : [])]);
  const [cards, restos, hours, cuisines] = await Promise.all([
    restoCards(ids),
    Resto.find({ _id: { $in: ids } }).select('cuisines price_range halal_certificate halal_note spotted vegan vegan_likely pescetarian pescetarian_likely source.name verified').lean(),
    OpenHours.find({ resto: { $in: ids } }).lean(),
    Cuisine.find().lean(),
  ]);
  const byId = new Map(restos.map((r) => [String(r._id), r]));
  const hoursOf = new Map(hours.map((h) => [String(h.resto), h]));
  const names = new Map(cuisines.map((c) => [String(c._id), c.cuisine_name]));
  const card = (id, when) => {
    const base = cards.get(String(id));
    const r = byId.get(String(id));
    if (!base || !r) return null; // fiche retirée depuis
    return {
      ...base, price_range: r.price_range, halal_certificate: Boolean(r.halal_certificate), halal_note: r.halal_note, vegan: Boolean(r.vegan), vegan_likely: Boolean(r.vegan_likely),
      pescetarian: Boolean(r.pescetarian), pescetarian_likely: Boolean(r.pescetarian_likely), verified: Boolean(r.verified), unsure: Boolean(r.source?.name || r.spotted) && !r.verified,
      cuisines: (r.cuisines || []).map((c) => names.get(String(c))).filter(Boolean), open: when ? isOpenAt(hoursOf.get(String(id)), when) : null,
    };
  };
  return outings.map((o) => ({
    _id: o._id, title: o.title, when: o.when, status: o.status, by: o.by, created_at: o.created_at, decided_at: o.decided_at, drawn: o.drawn,
    winner: o.winner ? card(o.winner, o.when) || { gone: true } : undefined,
    choices: o.choices
      .map((c) => ({ _id: c._id, resto: card(c.resto, o.when), by: c.by, score: score(c), mine: c.votes.get(String(viewerId)) || null, votes: Object.fromEntries(['yes', 'maybe', 'no'].map((v) => [v, [...c.votes].filter(([, x]) => x === v).map(([u]) => u)])) }))
      .sort((a, b) => b.score - a.score),
  }));
}

const presentMessage = (m) => ({ _id: m._id, user: m.user || null, text: m.text, created_at: m.created_at });

/** Enregistre un message, l'envoie en direct, et prévient une seule fois les absents. */
async function postMessage(group, user, text) {
  const message = await Message.create({ group: group._id, ...(user && { user: user._id }), text });
  live.send(group._id, 'message', presentMessage(message));
  if (user) {
    await Group.updateOne({ _id: group._id, 'members.user': user._id }, { $set: { 'members.$.read_at': message.created_at } });
    const away = group.members.map((m) => m.user).filter((id) => !id.equals(user._id) && !live.isWatching(group._id, id));
    const told = new Set((await Notification.distinct('user', { user: { $in: away }, type: 'group_message', read: false, 'data.group': group._id })).map(String));
    await notify(away.filter((id) => !told.has(String(id))), 'group_message', `Nouveaux messages dans « ${group.name} ».`, { group: group._id });
  }
  return presentMessage(message);
}

/** Tranche : le resto demandé, ou celui en tête, avec tirage au sort entre ex æquo. */
async function decide(group, outing, user, choiceId) {
  const visible = await restoCards(outing.choices.map((c) => c.resto));
  const choices = outing.choices.filter((c) => visible.has(String(c.resto)));
  const asked = choiceId && choices.find((c) => String(c._id) === String(choiceId));
  const top = asked ? [asked] : choices.length ? leaders(choices) : [];
  if (!top.length) return null;
  const winner = top[crypto.randomInt(top.length)];
  const done = await Outing.findOneAndUpdate({ _id: outing._id, status: 'open' }, { $set: { status: 'decided', winner: winner.resto, drawn: top.length > 1, decided_at: new Date() } }, { returnDocument: 'after' });
  if (!done) return null;
  const name = visible.get(String(winner.resto)).name;
  await postMessage(group, null, `C’est décidé${top.length > 1 ? ', au tirage au sort' : ''} : ${name} !`);
  await notify(group.members.map((m) => m.user).filter((id) => !id.equals(user._id)), 'outing_decided', `« ${group.name} » : c’est décidé, ce sera ${name}.`, { group: group._id });
  return done;
}

/** Idées pour tout le groupe : le tri « Pour toi », avec les goûts de tous réunis. */
async function ideas(group, query) {
  const users = await User.find({ _id: { $in: group.members.map((m) => m.user) } }).select('preferences learning profile.favorites').lean();
  const tastes = mergeTastes(await Promise.all(users.map(tastesOf)));
  const params = { sort: 'for_you', limit: 6, ...(query.lat !== undefined && query.lng !== undefined ? { lat: query.lat, lng: query.lng, radius: 5 } : { q: String(query.city || '') }), ...(query.open && { open: query.open }) };
  return (await searchRestos(params, null, tastes)).items;
}

/** Fait sortir quelqu'un du groupe : ses votes partent, et le groupe passe au plus ancien membre si c'était le sien. */
async function removeMember(group, userId) {
  const left = group.members.filter((m) => !m.user.equals(userId));
  if (!left.length) return deleteGroup(group._id);
  const owner = group.owner.equals(userId) ? left[0].user : group.owner;
  await Group.updateOne({ _id: group._id }, { $pull: { members: { user: userId } }, $set: { owner } });
  await Outing.updateMany({ group: group._id, status: 'open' }, { $unset: { [`choices.$[].votes.${userId}`]: '' } });
  live.kick(group._id, userId);
  live.send(group._id, 'update');
  return undefined;
}

async function deleteGroup(groupId) {
  live.kick(groupId);
  await Promise.all([Outing.deleteMany({ group: groupId }), Message.deleteMany({ group: groupId }), Notification.deleteMany({ 'data.group': groupId }), Group.deleteOne({ _id: groupId })]);
}

/** Avant la suppression d'un compte : il quitte ses groupes et ses messages disparaissent. */
async function leaveAllGroups(userId) {
  for (const group of await Group.find({ 'members.user': userId })) await removeMember(group, userId);
  await Promise.all([Message.deleteMany({ user: userId }), Outing.updateMany({ 'choices.by': userId }, { $unset: { 'choices.$[c].by': '' } }, { arrayFilters: [{ 'c.by': userId }] })]);
}

module.exports = { newCode, leaders, memberCards, presentOutings, presentMessage, postMessage, decide, ideas, removeMember, deleteGroup, leaveAllGroups };
