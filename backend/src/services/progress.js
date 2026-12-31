// XP, grade et badges d'un compte. Tout est recalculé depuis les données actuelles : un contenu supprimé ou refusé
// retire ses points, et il n'y a pas de compteur à fausser. Le compte garde une copie (exp_points, level, badges).
const Badge = require('../models/Badge');
const Cuisine = require('../models/Cuisine');
const List = require('../models/List');
const Report = require('../models/Report');
const Suggestion = require('../models/Suggestion');
const Resto = require('../models/Resto');
const Review = require('../models/Review');
const User = require('../models/User');
const { notify } = require('./notifications');
const { BADGES } = require('./badges');

const MAX_LEVEL = 30;
const GRADES = [[30, 'Légende'], [20, 'Chef de table'], [15, 'Critique'], [10, 'Habitué'], [6, 'Fin bec'], [3, 'Gourmand'], [1, 'Commis']];
const xpFor = (level) => 25 * level * (level - 1); // niveau 2 : 50, 3 : 150, 4 : 300, 5 : 500
const levelFor = (xp) => {
  let level = 1;
  while (level < MAX_LEVEL && xp >= xpFor(level + 1)) level += 1;
  return level;
};
const gradeFor = (level) => GRADES.find(([min]) => level >= min)[1];

const paris = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
const parisDate = (date) => Object.fromEntries(paris.formatToParts(date).map((p) => [p.type, p.value]));

async function collectStats(user) {
  const owned = user.restos || [];
  const isOwn = new Set(owned.map(String));
  const [all, added, lists, reports, corrections, replies, cuisines, mine] = await Promise.all([
    Review.find({ user: user._id }).populate({ path: 'resto', select: 'cuisines price_range location vegan halal_certificate status' }).lean(),
    Resto.countDocuments({ added_by: user._id, verified: true, _id: { $nin: owned } }),
    List.find({ user: user._id }).select('type restos collaborators is_public').lean(),
    Report.countDocuments({ reporter: user._id, status: 'resolved', resolution: 'removed' }),
    Suggestion.countDocuments({ user: user._id, status: 'accepted' }),
    Review.countDocuments({ 'reply.user': user._id }),
    Cuisine.find().select('cuisine_name').lean(),
    owned.length ? Review.aggregate([{ $match: { resto: { $in: owned } } }, { $group: { _id: '$resto', n: { $sum: 1 }, avg: { $avg: '$rating' } } }]) : [],
  ]);
  // les avis sur son propre resto, ou sur une fiche refusée, ne comptent pas
  const reviews = all.filter((r) => r.resto && r.resto.status !== 'rejected' && !isOwn.has(String(r.resto._id)));
  const firsts = await Review.aggregate([
    { $match: { resto: { $in: reviews.map((r) => r.resto._id) } } },
    { $sort: { date: 1, _id: 1 } },
    { $group: { _id: '$resto', user: { $first: '$user' } } },
  ]);

  const names = new Map(cuisines.map((c) => [String(c._id), c.cuisine_name]));
  const byCuisine = new Map();
  const cities = new Set();
  const arrondissements = new Set();
  const weekends = new Map();
  const dates = reviews.map((r) => parisDate(r.date));
  for (const [i, { resto, date }] of reviews.entries()) {
    for (const name of (resto.cuisines || []).map((id) => names.get(String(id))).filter(Boolean)) byCuisine.set(name, (byCuisine.get(name) || 0) + 1);
    const { city, zip, country } = resto.location || {};
    if (city) cities.add(city.trim().toLowerCase());
    if ((!country || country === 'FR') && /^75\d{3}$/.test(zip || '')) arrondissements.add(Number(zip.slice(3))); // 75016 et 75116 : le même
    const { year, month, day } = dates[i];
    const local = new Date(Date.UTC(year, month - 1, day));
    const weekday = local.getUTCDay();
    if (date && (weekday === 0 || weekday === 6)) {
      const saturday = local.getTime() - (weekday === 0 ? 86_400_000 : 0);
      weekends.set(saturday, (weekends.get(saturday) || 0) + 1);
    }
  }
  const count = (test) => reviews.filter(test).length;
  const listed = (type) => new Set(lists.filter((l) => l.type === type).flatMap((l) => l.restos.map(String))).size;
  const created = user.created_at || new Date();

  return {
    reviews: reviews.length,
    detailed: count((r) => (r.comment || '').length >= 200),
    pioneer: firsts.filter((f) => String(f.user) === String(user._id)).length,
    added,
    reports: reports + corrections, // un signalement retenu ou une correction acceptée
    byCuisine,
    cuisineTotal: cuisines.length,
    vegan: count((r) => r.resto.vegan),
    halal: count((r) => r.resto.halal_certificate),
    cheap: count((r) => r.resto.price_range === '€'),
    fancy: count((r) => r.resto.price_range === '€€€€'),
    night: dates.filter((d) => Number(d.hour) >= 23 || Number(d.hour) < 4).length,
    bestWeekend: Math.max(0, ...weekends.values()),
    cities: cities.size,
    arrondissements: arrondissements.size,
    abroad: count((r) => r.resto.location?.country && r.resto.location.country !== 'FR'),
    eaten: listed('eatenlist'),
    wishlist: listed('wishlist'),
    shared: lists.filter((l) => l.collaborators?.length).length,
    published: lists.filter((l) => l.is_public && l.restos.length).length,
    owned: owned.length,
    replies,
    loved: mine.some((m) => m.n >= 10 && m.avg >= 4.5) ? 1 : 0,
    months: Math.floor((Date.now() - created.getTime()) / (30.44 * 86_400_000)),
    newYear: dates.filter((d) => d.month === '01' && d.day === '01').length,
    bastille: dates.filter((d) => d.month === '07' && d.day === '14').length,
    ratings: new Set(reviews.map((r) => r.rating).filter(Number.isInteger)).size,
  };
}

// Enregistre les déblocages (et retire les badges perdus) ; chaque nouveau badge n'est annoncé qu'une fois
async function saveBadges(user, earned) {
  const known = await Badge.find({ code: { $in: earned.map((b) => b.code) } }).lean();
  const ids = new Map(known.map((b) => [b.code, b._id]));
  for (const b of earned.filter((e) => !ids.has(e.code))) {
    const doc = await Badge.findOneAndUpdate({ code: b.code }, { $setOnInsert: { name: b.name, description: b.description } }, { upsert: true, returnDocument: 'after' });
    ids.set(b.code, doc._id);
  }
  const fresh = [];
  for (const b of earned) {
    const res = await User.updateOne({ _id: user._id, 'badges.badge': { $ne: ids.get(b.code) } }, { $push: { badges: { badge: ids.get(b.code), unlocked_at: new Date() } } });
    if (res.modifiedCount) fresh.push(b);
  }
  await User.updateOne({ _id: user._id }, { $pull: { badges: { badge: { $nin: [...ids.values()] } } } });
  await User.updateOne({ _id: user._id }, { $pull: { showcase: { $nin: earned.map((b) => b.code) } } }); // un badge perdu ne s'affiche plus
  if (fresh.length > 3) await notify(user._id, 'new_badge', `Tu as débloqué ${fresh.length} badges !`, {});
  else for (const b of fresh) await notify(user._id, 'new_badge', `Nouveau badge : « ${b.name} »`, {});
  return ids;
}

async function syncProgress(userId) {
  const user = await User.findById(userId);
  if (!user) return null;
  const stats = await collectStats(user);
  const badges = BADGES.map((b) => {
    const target = typeof b.target === 'function' ? b.target(stats) : b.target;
    const value = b.value(stats);
    return { ...b, target, current: Math.min(value, target), earned: value >= target };
  });
  const earned = badges.filter((b) => b.earned);
  const xp =
    stats.added * 50 + stats.reviews * 10 + stats.detailed * 10 + stats.pioneer * 15 + stats.reports * 15 + earned.reduce((sum, b) => sum + b.xp, 0);
  const level = levelFor(xp);
  const ids = await saveBadges(user, earned);
  await User.updateOne({ _id: user._id }, { $set: { exp_points: xp, level } });
  const stored = await User.findById(user._id).select('badges').lean();
  const unlockedAt = new Map((stored.badges || []).map((b) => [String(b.badge), b.unlocked_at]));

  return {
    xp,
    level,
    grade: gradeFor(level),
    level_xp: xpFor(level),
    next_level_xp: level < MAX_LEVEL ? xpFor(level + 1) : null,
    badges: badges.map((b) => {
      const hidden = b.secret && !b.earned;
      return {
        code: b.code,
        family: b.family,
        tier: b.tier,
        xp: b.xp,
        name: hidden ? '???' : b.name,
        description: hidden ? 'Badge secret : à toi de le découvrir' : b.description,
        current: hidden ? 0 : b.current,
        target: hidden ? 1 : b.target,
        unlocked_at: b.earned ? unlockedAt.get(String(ids.get(b.code))) : null,
      };
    }),
  };
}

module.exports = { syncProgress, levelFor, xpFor, gradeFor };
