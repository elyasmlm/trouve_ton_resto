const List = require('../models/List');
const Resto = require('../models/Resto');
const RestoStat = require('../models/RestoStat');
const Review = require('../models/Review');

const EVENTS = ['views', 'phone', 'website', 'directions'];
const DAYS = 30;
const MIN_PEERS = 5; // en dessous, une moyenne de voisins ne veut rien dire (et désignerait presque les restos)

const parisDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' });
const dayKey = (date) => parisDay.format(date);
const thisYear = () => Number(dayKey(new Date()).slice(0, 4));
const round = (n) => Math.round(n * 10) / 10;
const average = (list) => (list.length ? round(list.reduce((a, b) => a + b, 0) / list.length) : null);

async function recordEvent(restoId, event) {
  const filter = { resto: restoId, day: dayKey(new Date()) };
  const update = { $inc: { [event]: 1 } };
  try {
    await RestoStat.updateOne(filter, update, { upsert: true });
  } catch (err) {
    if (err.code !== 11000) throw err;
    await RestoStat.updateOne(filter, update); // deux premières visites du jour en même temps
  }
}

// Les restos de la même ville partageant une cuisine
async function neighbours(resto) {
  if (!resto.cuisines?.length || !resto.location?.city) return [];
  return Resto.find({ _id: { $ne: resto._id }, cuisines: { $in: resto.cuisines }, 'location.city': resto.location.city, status: { $ne: 'rejected' } })
    .collation({ locale: 'fr', strength: 2 })
    .distinct('_id');
}

async function peers(resto) {
  const others = await neighbours(resto);
  const rated = await Review.aggregate([{ $match: { resto: { $in: others } } }, { $group: { _id: '$resto', avg: { $avg: '$rating' } } }]);
  return rated.length >= MIN_PEERS ? { average: average(rated.map((r) => r.avg)), restos: rated.length } : null;
}

async function restoStats(resto, now = new Date()) {
  const days = Array.from({ length: DAYS }, (_, i) => dayKey(new Date(now.getTime() - (DAYS - 1 - i) * 86_400_000)));
  const [year, month] = dayKey(now).split('-').map(Number);
  const months = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(year, month - 12 + i, 1)).toISOString().slice(0, 7));
  const [reviews, lists, visits, neighbours] = await Promise.all([
    Review.find({ resto: resto._id }).select('rating date reply.text').lean(),
    List.find({ restos: resto._id }).select('type user').lean(),
    RestoStat.find({ resto: resto._id, day: { $gte: days[0] } }).lean(),
    peers(resto),
  ]);
  const byDay = new Map(visits.map((v) => [v.day, v]));
  const people = (type) => new Set(lists.filter((l) => l.type === type).map((l) => String(l.user))).size;
  const replied = reviews.filter((r) => r.reply?.text).length;

  return {
    rating: {
      average: average(reviews.map((r) => r.rating)),
      total: reviews.length,
      criteria: resto.criteria || {},
      distribution: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: reviews.filter((r) => Math.round(r.rating) === stars).length })),
    },
    months: months.map((m) => {
      const inMonth = reviews.filter((r) => dayKey(r.date).startsWith(m));
      return { month: m, count: inMonth.length, average: average(inMonth.map((r) => r.rating)) };
    }),
    replies: { unanswered: reviews.length - replied, rate: reviews.length ? Math.round((replied / reviews.length) * 100) : null },
    lists: { wishlist: people('wishlist'), eaten: people('eatenlist'), custom: people('custom') },
    peers: neighbours,
    days: days.map((day) => ({ day, ...Object.fromEntries(EVENTS.map((e) => [e, byDay.get(day)?.[e] || 0])) })),
  };
}

module.exports = { MIN_PEERS, recordEvent, restoStats, neighbours, dayKey, thisYear };
