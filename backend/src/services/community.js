// La vie des restos : publications, abonnements, questions
const { ObjectId } = require('mongoose').Types;
const Notification = require('../models/Notification');
const Photo = require('../models/Photo');
const Post = require('../models/Post');
const Question = require('../models/Question');
const Resto = require('../models/Resto');
const RestoFollow = require('../models/RestoFollow');
const User = require('../models/User');
const { PUBLIC_FIELDS, publicMember, restoCards } = require('./members');
const { notify } = require('./notifications');
const { dropFiles } = require('./profile');
const { dayKey } = require('./stats');
const { tastesOf } = require('./tastes');

const owns = (user, restoId) => Boolean(user) && (user.restos || []).some((id) => id.equals(restoId));
const TEASER = { news: 'a une nouvelle', dish: 'a un nouveau plat', offer: 'propose un bon plan', event: 'annonce un événement' };

/** Publications prêtes à afficher, avec le resto en petit et « j'aime » de la personne. */
async function presentPosts(posts, viewer) {
  const ids = [...new Set(posts.map((p) => p.resto))];
  const [cards, places, covers, liked] = await Promise.all([
    restoCards(ids),
    Resto.find({ _id: { $in: ids } }).select('geo location.street location.city').lean(),
    Photo.aggregate([{ $match: { resto: { $in: ids } } }, { $sort: { created_at: -1 } }, { $group: { _id: '$resto', url: { $first: '$url' } } }]),
    viewer ? Post.distinct('_id', { _id: { $in: posts.map((p) => p._id) }, liked_by: viewer._id }) : [],
  ]);
  const mine = new Set(liked.map(String));
  // de quoi montrer la publication en grand et y aller : position et grande photo du resto
  for (const { _id, geo, location } of places) if (cards.has(String(_id))) Object.assign(cards.get(String(_id)), { geo, location });
  for (const { _id, url } of covers) if (cards.has(String(_id))) cards.get(String(_id)).cover = url;
  const today = dayKey(new Date());
  return posts
    .filter((p) => cards.has(String(p.resto)))
    .map((p) => ({
      _id: p._id, type: p.type, text: p.text, day: p.day, over: Boolean(p.day) && p.day < today, photo: p.photo?.url ? p.photo : undefined,
      likes: p.likes, liked: mine.has(String(p._id)), created_at: p.created_at, resto: cards.get(String(p.resto)), can_edit: owns(viewer, p.resto),
    }));
}

/** Prévient les abonnés qui l'ont demandé. Une seule notification non lue par resto : la nouvelle remplace l'ancienne. */
async function announce(post, resto) {
  const followers = await RestoFollow.distinct('user', { resto: resto._id, notify: true, user: { $ne: post.user } });
  if (!followers.length) return;
  await Notification.deleteMany({ user: { $in: followers }, type: 'resto_post', read: false, 'data.resto': resto._id });
  const text = post.text.replace(/\s+/g, ' ');
  await notify(followers, 'resto_post', `« ${resto.name} » ${TEASER[post.type]} : ${text.length > 120 ? `${text.slice(0, 119)}…` : text}`, { resto: resto._id, post: post._id });
}

/**
 * Le fil de la communauté : publications des restos suivis, ou de tous (autour d'un point si on en a un).
 * Ce qui est terminé n'y est plus ; ce que la personne a écarté de son fil non plus.
 */
async function communityFeed(user, { followed, near, before }, limit = 15) {
  const filter = { ...(before && { created_at: { $lt: before } }), $or: [{ day: { $exists: false } }, { day: { $gte: dayKey(new Date()) } }] };
  if (followed) {
    filter.resto = { $in: await RestoFollow.distinct('resto', { user: user._id }) };
  } else {
    const [active, tastes] = await Promise.all([Post.distinct('resto', { created_at: { $gte: new Date(Date.now() - 90 * 86_400_000) } }), tastesOf(user)]);
    const avoided = [...tastes.cuisines].filter(([, t]) => t.source === 'muted').map(([id]) => id);
    filter.resto = {
      $in: await Resto.distinct('_id', {
        _id: { $in: active, $nin: [...tastes.hidden].map((id) => new ObjectId(id)) }, status: { $ne: 'rejected' },
        ...(avoided.length && { cuisines: { $nin: avoided.map((id) => new ObjectId(id)) } }),
        ...(near && { geo: { $geoWithin: { $centerSphere: [[near.lng, near.lat], 25 / 6378.1] } } }),
      }),
    };
  }
  const posts = await Post.find(filter).sort({ created_at: -1 }).limit(limit).lean();
  return { items: await presentPosts(posts, user), more: posts.length === limit, before: posts.at(-1)?.created_at };
}

/** Questions prêtes à afficher : la réponse du resto d'abord. */
async function presentQuestions(questions, viewer) {
  const ids = questions.flatMap((q) => [q.user, ...q.answers.map((a) => a.user)]);
  const users = new Map((await User.find({ _id: { $in: ids } }).select(PUBLIC_FIELDS).lean()).map((u) => [String(u._id), publicMember(u)]));
  const mine = (id) => Boolean(viewer) && viewer._id.equals(id);
  return questions.map((q) => ({
    _id: q._id, text: q.text, by_resto: q.by_resto, created_at: q.created_at, mine: mine(q.user), user: q.by_resto ? null : users.get(String(q.user)) || null,
    answers: [...q.answers]
      .sort((a, b) => b.official - a.official || a.date - b.date)
      .map((a) => ({ _id: a._id, text: a.text, official: a.official, date: a.date, mine: mine(a.user), user: a.official ? null : users.get(String(a.user)) || null })),
  }));
}

/** Chiffres et abonnement affichés en haut d'une fiche. */
async function restoCommunity(restoId, user) {
  const [posts, questions, followers, follow, latest] = await Promise.all([
    Post.countDocuments({ resto: restoId }),
    Question.countDocuments({ resto: restoId }),
    RestoFollow.countDocuments({ resto: restoId }),
    user ? RestoFollow.findOne({ user: user._id, resto: restoId }).lean() : null,
    Post.findOne({ resto: restoId, created_at: { $gte: new Date(Date.now() - 30 * 86_400_000) }, $or: [{ day: { $exists: false } }, { day: { $gte: dayKey(new Date()) } }] }).sort({ created_at: -1 }).select('type text').lean(),
  ]);
  return { posts, questions, followers, following: Boolean(follow), notify: Boolean(follow?.notify), ...(latest && { latest }) };
}

/** Questions de membres qui attendent encore une réponse du restaurateur : identifiant du resto -> nombre. */
async function waitingQuestions(restoIds) {
  const rows = await Question.aggregate([{ $match: { resto: { $in: restoIds }, by_resto: false, 'answers.official': { $ne: true } } }, { $group: { _id: '$resto', n: { $sum: 1 } } }]);
  return new Map(rows.map((r) => [String(r._id), r.n]));
}

async function deletePosts(filter) {
  const posts = await Post.find(filter).select('photo').lean();
  const ids = posts.map((p) => p._id);
  await Promise.all([Post.deleteMany({ _id: { $in: ids } }), Notification.deleteMany({ type: 'resto_post', 'data.post': { $in: ids } }), dropFiles(posts.map((p) => p.photo))]);
}

/** Ce que des comptes ont publié au nom d'un resto, quand ils n'en sont plus les responsables. */
async function dropOfficialContent(restoId, userIds) {
  const by = { $in: userIds };
  await Promise.all([
    deletePosts({ resto: restoId, user: by }),
    Question.deleteMany({ resto: restoId, user: by, by_resto: true }).then(() => Question.updateMany({ resto: restoId }, { $pull: { answers: { user: by, official: true } } })),
  ]);
}

const deleteRestoCommunity = (restoId) => Promise.all([deletePosts({ resto: restoId }), Question.deleteMany({ resto: restoId }), RestoFollow.deleteMany({ resto: restoId })]);

async function deleteUserCommunity(userId) {
  await Promise.all([
    deletePosts({ user: userId }),
    Post.updateMany({ liked_by: userId }, { $pull: { liked_by: userId }, $inc: { likes: -1 } }),
    Question.deleteMany({ user: userId }).then(() => Question.updateMany({ 'answers.user': userId }, { $pull: { answers: { user: userId } } })),
    RestoFollow.deleteMany({ user: userId }),
  ]);
}

module.exports = { owns, presentPosts, announce, communityFeed, presentQuestions, restoCommunity, waitingQuestions, deletePosts, dropOfficialContent, deleteRestoCommunity, deleteUserCommunity };
