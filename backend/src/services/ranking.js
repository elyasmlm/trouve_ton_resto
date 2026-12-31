// La note qui classe les restos, pour la recherche (« Pertinence ») et le fil. Calculée par MongoDB sur tous les restos possibles.
const mongoose = require('mongoose');

const oid = (id) => new mongoose.Types.ObjectId(id);
const ids = (set) => [...set].map(oid);
const strongest = (map, max) => [...map].filter(([, t]) => Math.abs(t.w) >= 0.05).sort((a, b) => Math.abs(b[1].w) - Math.abs(a[1].w)).slice(0, max);
const isIn = (value, list) => ({ $in: [value, list] });
const when = (condition, points) => ({ $cond: [condition, points, 0] });

const PRICE = { $ifNull: ['$price_range', ''] };
const CUISINES = { $ifNull: ['$cuisines', []] };
const CONFIDENCE = 4; // un seul avis à 5 étoiles ne vaut pas quarante avis à 4,6
const USUAL = 3.5;

/** Note moyenne ramenée vers la normale quand elle repose sur peu d'avis ; null si le resto n'est pas noté. */
const TRUSTED_RATING = {
  $avg: [
    '$rating.google_rating',
    '$rating.tripadvisor_rating',
    { $cond: [{ $isNumber: '$rating.inside_rating' }, { $let: { vars: { n: { $ifNull: ['$rating.inside_count', 1] } }, in: { $divide: [{ $add: [{ $multiply: ['$rating.inside_rating', '$$n'] }, USUAL * CONFIDENCE] }, { $add: ['$$n', CONFIDENCE] }] } } }, null] },
  ],
};

/** Ce qui vient des goûts. La meilleure cuisine compte, pas leur nombre : une fiche qui coche tout ne passe pas devant. */
function tasteParts(tastes) {
  const cuisines = strongest(tastes.cuisines, 40);
  const tags = strongest(tastes.tags, 20);
  const conds = (rows, points) => rows.map(([id, t]) => when(isIn(oid(id), CUISINES), t.w * points));
  const loved = cuisines.filter(([, t]) => t.w > 0);
  const avoided = cuisines.filter(([, t]) => t.w < 0);
  const prices = [...tastes.prices];
  return {
    liking: {
      $add: [
        { $max: [0, ...conds(loved, 4)] },
        tags.length
          ? { $let: { vars: { tags: { $map: { input: { $ifNull: ['$tags', []] }, in: { $toLower: '$$this' } } } }, in: { $max: [-3, { $min: [3, { $add: [0, ...tags.map(([tag, t]) => when(isIn({ $literal: tag }, '$$tags'), t.w * 1.3))] }] }] } } }
          : 0,
      ],
    },
    avoiding: { $min: [0, ...conds(avoided, 4)] },
    budget: { $add: [0, ...prices.map(([p, t]) => when({ $eq: [PRICE, { $literal: p }] }, t.w))] },
  };
}

/**
 * @param {object} tastes voir tastesOf()
 * @param {object} context hasGeo, text (saisie), cheap, et pour le fil : feed, trending (identifiants des restos en vogue)
 */
function scoreOf(tastes, { hasGeo, text, cheap, feed, trending } = {}) {
  const { liking, avoiding, budget } = tasteParts(tastes);
  return {
    $add: [
      liking, avoiding, budget,
      // un resto sponsorisé n'est remonté que s'il correspond déjà aux goûts
      when({ $and: [{ $eq: ['$sponsored', true] }, { $gt: [liking, 0] }] }, 1.5),
      when({ $eq: ['$verified', true] }, 1),
      { $multiply: [1.2, { $subtract: [{ $ifNull: [TRUSTED_RATING, USUAL] }, USUAL] }] },
      tastes.disliked.size ? when(isIn('$_id', ids(tastes.disliked)), -5) : 0,
      tastes.friends.size ? when(isIn('$_id', ids(tastes.friends.keys())), 2) : 0,
      tastes.similar.size ? when(isIn('$_id', ids(tastes.similar)), 2) : 0,
      // le nom commence par ce qui est tapé : c'est très probablement le resto cherché
      text ? when({ $eq: [{ $indexOfCP: [{ $ifNull: ['$search_norm', ''] }, { $literal: text }] }, 0] }, 8) : 0,
      cheap ? when(isIn(PRICE, ['€', '€€']), 2) : 0,
      hasGeo ? { $multiply: [-0.14, { $min: [{ $divide: [{ $ifNull: ['$distance', 0] }, 1000] }, 25] }] } : 0,
      // sans position, les endroits où la personne sort d'habitude passent devant
      ...(hasGeo ? [] : strongest(new Map([...tastes.zones].map(([z, w]) => [z, { w }])), 3).map(([z, { w }]) => when({ $eq: [{ $substrCP: [{ $ifNull: ['$location.zip', ''] }, 0, 2] }, { $literal: z }] }, w * 3))),
      // une fiche presque vide donne peu envie dans le fil
      ...(feed ? [when({ $gt: [{ $size: CUISINES }, 0] }, 0.5), when({ $ne: [{ $type: '$open_index' }, 'missing'] }, 0.4), when({ $ne: [{ $type: '$website' }, 'missing'] }, 0.2)] : []),
      ...(feed ? [trending?.length ? when(isIn('$_id', trending), 1.2) : 0, tastes.known.size ? when(isIn('$_id', ids(tastes.known)), -1.5) : 0, { $multiply: [0.5, { $rand: {} }] }] : []),
    ],
  };
}

module.exports = { scoreOf };
