const Cuisine = require('../models/Cuisine');
const Follow = require('../models/Follow');
const List = require('../models/List');
const Photo = require('../models/Photo');
const Resto = require('../models/Resto');
const Review = require('../models/Review');
const User = require('../models/User');
const { thisYear } = require('./stats');
const Visit = require('../models/Visit');
const { publicBadges } = require('./badges');
const { showcaseLimit, visibleStyle } = require('../utils/style');

const PUBLIC_FIELDS = 'username role profile showcase level created_at';

/** Le lien entre la personne qui regarde et un membre. */
async function relation(viewer, memberId) {
  const me = Boolean(viewer) && viewer._id.equals(memberId);
  if (!viewer || me) return { me, following: false, follows_you: false, friends: false };
  const [following, back] = await Promise.all([Follow.exists({ follower: viewer._id, member: memberId }), Follow.exists({ follower: memberId, member: viewer._id })]);
  return { me, following: Boolean(following), follows_you: Boolean(back), friends: Boolean(following && back) };
}

// Par défaut, le journal n'est vu que des amis : il dit où l'on mange et quand
const journalVisibility = (user) => user.profile?.journal_visibility || 'friends';
const canSeeJournal = (user, rel) => rel.me || journalVisibility(user) === 'public' || (journalVisibility(user) === 'friends' && rel.friends);

/** Ce qu'il faut pour montrer un resto en petit : nom, ville, une photo. Les fiches masquées sont écartées. */
async function restoCards(ids) {
  const [restos, photos] = await Promise.all([
    Resto.find({ _id: { $in: ids }, status: { $ne: 'rejected' } }).select('name location.city cuisines').lean(),
    Photo.aggregate([{ $match: { resto: { $in: ids } } }, { $sort: { created_at: -1 } }, { $group: { _id: '$resto', thumb: { $first: { $ifNull: ['$thumb', '$url'] } } } }]),
  ]);
  const thumbs = new Map(photos.map((p) => [String(p._id), p.thumb]));
  return new Map(restos.map((r) => [String(r._id), { _id: r._id, name: r.name, city: r.location?.city, thumb: thumbs.get(String(r._id)) }]));
}

const shownBadges = (user) => publicBadges((user.showcase || []).slice(0, showcaseLimit(user)));
const publicMember = (user) => ({ username: user.username, profile: publicProfile(user), badges: shownBadges(user) });
const publicProfile = (user) => {
  const { favorites: _favorites, journal_visibility: _visibility, style: _style, ...profile } = user.profile || {};
  const style = visibleStyle(user);
  return { ...profile, ...(Object.keys(style).length && { style }) };
};

async function profilePage(user, viewer) {
  const id = user._id;
  const rel = await relation(viewer, id);
  const seesJournal = canSeeJournal(user, rel);
  const year = thisYear();
  const [followers, following, reviews, lists, visits, yearVisits, favorites] = await Promise.all([
    Follow.countDocuments({ member: id }),
    Follow.countDocuments({ follower: id }),
    Review.find({ user: id }).select('rating resto').lean(),
    List.find({ user: id, is_public: true, 'restos.0': { $exists: true } }).select('name type restos').sort({ updated_at: -1 }).limit(20).lean(),
    seesJournal ? Visit.distinct('resto', { user: id }) : [],
    seesJournal ? Visit.countDocuments({ user: id, day: { $gte: `${year}-01-01` } }) : null,
    restoCards(user.profile?.favorites || []),
  ]);
  const seen = new Set([...reviews.map((r) => String(r.resto)), ...visits.map(String)]);
  const cuisines = await Resto.aggregate([
    { $match: { _id: { $in: [...reviews.map((r) => r.resto), ...visits] } } },
    { $unwind: '$cuisines' },
    { $group: { _id: '$cuisines', n: { $sum: 1 } } },
    { $sort: { n: -1, _id: 1 } },
    { $limit: 3 },
  ]);
  const gone = new Set((await Resto.distinct('_id', { _id: { $in: lists.flatMap((l) => l.restos) }, status: 'rejected' })).map(String));
  const names = new Map((await Cuisine.find({ _id: { $in: cuisines.map((c) => c._id) } }).lean()).map((c) => [String(c._id), c.cuisine_name]));

  return {
    member: { _id: id, username: user.username, role: user.role, since: user.created_at, level: user.level || 1, profile: publicProfile(user), badges: shownBadges(user) },
    relation: rel,
    favorites: (user.profile?.favorites || []).map((f) => favorites.get(String(f))).filter(Boolean),
    journal: seesJournal ? { year: yearVisits } : null,
    counts: { followers, following, reviews: reviews.length, restos: seen.size },
    ratings: [1, 2, 3, 4, 5].map((stars) => ({ stars, count: reviews.filter((r) => Math.round(r.rating) === stars).length })),
    cuisines: cuisines.map((c) => names.get(String(c._id))).filter(Boolean),
    lists: lists.map((l) => ({ _id: l._id, name: l.name, type: l.type, count: l.restos.filter((r) => !gone.has(String(r))).length })),
  };
}

/** Lignes de journal prêtes à afficher. `mine` : l'auteur se lit lui-même, il voit aussi avec qui il était. */
async function journalItems(visits, mine) {
  const cards = await restoCards(visits.map((v) => v.resto));
  return visits
    .filter((v) => mine || cards.has(String(v.resto)))
    .map(({ with: company, user: _user, __v, ...v }) => ({ ...v, resto: cards.get(String(v.resto)) || null, ...(mine && { with: company || [] }) }));
}

/** Ce que font les membres suivis : sorties (si leur journal est visible) et avis, du plus récent au plus ancien. */
async function activity(viewer, before, limit = 20) {
  const followed = await User.find({ _id: { $in: await Follow.distinct('member', { follower: viewer._id }) } }).select(PUBLIC_FIELDS).lean();
  const back = new Set((await Follow.distinct('follower', { member: viewer._id })).map(String));
  const open = followed.filter((u) => canSeeJournal(u, { me: false, friends: back.has(String(u._id)) }));
  const since = before ? { $lt: before } : { $exists: true };
  const [visits, reviews] = await Promise.all([
    Visit.find({ user: { $in: open.map((u) => u._id) }, created_at: since }).sort({ created_at: -1 }).limit(limit).lean(),
    Review.find({ user: { $in: followed.map((u) => u._id) }, date: since }).select('user resto rating comment date').sort({ date: -1 }).limit(limit).lean(),
  ]);
  const members = new Map(followed.map((u) => [String(u._id), publicMember(u)]));
  const cards = await restoCards([...visits, ...reviews].map((x) => x.resto));
  return [
    ...visits.map((v) => ({ type: 'visit', _id: v._id, at: v.created_at, member: members.get(String(v.user)), resto: cards.get(String(v.resto)), day: v.day, rating: v.rating, note: v.note, again: v.again })),
    ...reviews.map((r) => ({ type: 'review', _id: r._id, at: r.date, member: members.get(String(r.user)), resto: cards.get(String(r.resto)), rating: r.rating, note: r.comment })),
  ]
    .filter((x) => x.resto)
    .sort((a, b) => b.at - a.at)
    .slice(0, limit);
}

/** L'avis le plus récent d'un membre que la personne suit, s'il a aimé et l'a écrit : ce qui aide le plus à se décider. */
async function friendReview(restoId, viewer) {
  if (!viewer) return null;
  const review = await Review.findOne({ resto: restoId, rating: { $gte: 4 }, comment: { $nin: [null, ''] }, user: { $in: await Follow.distinct('member', { follower: viewer._id }) } })
    .sort({ date: -1 }).select('user rating comment').lean();
  const user = review && (await User.findById(review.user).select(PUBLIC_FIELDS).lean());
  return user ? { user: publicMember(user), rating: review.rating, comment: review.comment } : null;
}

module.exports = { friendReview, shownBadges, PUBLIC_FIELDS, relation, canSeeJournal, profilePage, publicMember, publicProfile, journalItems, restoCards, activity };
