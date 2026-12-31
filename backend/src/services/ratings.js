const Rating = require('../models/Rating');
const Review = require('../models/Review');
const Resto = require('../models/Resto');
const { CRITERIA } = require('../utils/criteria');

const round1 = (n) => Math.round(n * 10) / 10;
const FIELD = { google: 'google_rating', tripadvisor: 'tripadvisor_rating', inside: 'inside_rating' };

// Enregistre une note pour une source (collection ratings) et met à jour le résumé restos.rating
async function setSourceRating(restoId, source, value, totalReviews) {
  const doc = { value, date: new Date() };
  if (totalReviews !== undefined) doc.total_reviews = totalReviews;
  await Rating.findOneAndUpdate({ resto: restoId, source }, { $set: doc }, { upsert: true, runValidators: true });
  await Resto.updateOne({ _id: restoId }, { $set: { [`rating.${FIELD[source]}`]: value, ...(source === 'inside' && { 'rating.inside_count': totalReviews }) } });
}

// Recalcule la note « site » et les moyennes par critère à partir des avis
async function recomputeInsideRating(restoId) {
  const [agg] = await Review.aggregate([
    { $match: { resto: restoId } },
    {
      $group: {
        _id: null,
        avg: { $avg: '$rating' },
        n: { $sum: 1 },
        ...Object.fromEntries(CRITERIA.flatMap((c) => [[c, { $avg: `$scores.${c}` }], [`${c}_n`, { $sum: { $cond: [{ $isNumber: `$scores.${c}` }, 1, 0] } }]])),
      },
    },
  ]);
  if (!agg) {
    await Rating.deleteOne({ resto: restoId, source: 'inside' });
    await Resto.updateOne({ _id: restoId }, { $unset: { 'rating.inside_rating': '', 'rating.inside_count': '', criteria: '' } });
    return null;
  }
  const value = round1(agg.avg);
  await setSourceRating(restoId, 'inside', value, agg.n);
  const criteria = Object.fromEntries(CRITERIA.filter((c) => agg[`${c}_n`]).map((c) => [c, { average: round1(agg[c]), count: agg[`${c}_n`] }]));
  await Resto.updateOne({ _id: restoId }, Object.keys(criteria).length ? { $set: { criteria } } : { $unset: { criteria: '' } });
  return value;
}

module.exports = { setSourceRating, recomputeInsideRating, EXTERNAL_SOURCES: ['google', 'tripadvisor'] };