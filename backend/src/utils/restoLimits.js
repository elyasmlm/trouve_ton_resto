const { httpError } = require('../middleware/auth');

const MAX_ITEMS = { cuisines: 30, meal_types: 10, phone_numbers: 5, tags: 30 };
const MAX_SLOTS = 6; // créneaux par jour
const tooLong = (value, max) => typeof value === 'string' && value.length > max;

/** Bornes de ce qu'une personne peut écrire sur une fiche : sans elles, une seule fiche pourrait alourdir toutes les recherches. */
function checkSizes(body) {
  for (const [key, max] of Object.entries(MAX_ITEMS)) if (Array.isArray(body[key]) && body[key].length > max) throw httpError(400, `${key} can hold up to ${max} values`);
  if (body.price_range && !/^€{1,4}$/.test(body.price_range)) throw httpError(400, 'price_range must look like € to €€€€');
  if (body.location && typeof body.location === 'object' && Object.values(body.location).some((v) => tooLong(v, 200))) throw httpError(400, 'the address is too long');
  if (body.weekly && typeof body.weekly === 'object' && Object.values(body.weekly).some((day) => Array.isArray(day) && day.length > MAX_SLOTS)) throw httpError(400, `up to ${MAX_SLOTS} opening slots per day`);
}

module.exports = { checkSizes };
