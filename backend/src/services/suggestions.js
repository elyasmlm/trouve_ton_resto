const Cuisine = require('../models/Cuisine');
const OpenHours = require('../models/OpenHours');
const Resto = require('../models/Resto');
const Suggestion = require('../models/Suggestion');
const User = require('../models/User');
const { checkSizes } = require('../utils/restoLimits');
const { httpError } = require('../middleware/auth');
const { notify } = require('./notifications');

// Ce qu'un membre peut proposer de corriger. La description reste au restaurateur.
const FIELDS = ['name', 'location', 'cuisines', 'price_range', 'meal_types', 'halal_certificate', 'vegan', 'phone_numbers', 'website', 'tags'];
const DIET = ['halal_certificate', 'vegan'];
const OWNER_DELAY_MS = 14 * 24 * 3600 * 1000; // sans réponse du restaurateur, la modération prend le relais
const NO_DIET = 'Ni halal ni option végétarienne';

const LOCATION = ['street', 'zip', 'city', 'state', 'country'];
const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const plainWeek = (weekly) => Object.fromEntries(WEEK.map((d) => [d, (weekly?.[d] || []).map(({ open, close }) => ({ open, close }))]));

// Valeur d'un champ sous une forme simple et comparable
function plain(resto, field) {
  if (field === 'location') return Object.fromEntries(LOCATION.map((k) => [k, resto.location?.[k] || '']));
  const value = resto[field];
  if (field === 'cuisines') return (value || []).map(String);
  if (Array.isArray(value)) return [...value];
  if (DIET.includes(field)) return Boolean(value);
  return value || '';
}
const same = (a, b) => JSON.stringify(Array.isArray(a) ? [...a].sort() : a) === JSON.stringify(Array.isArray(b) ? [...b].sort() : b);

function apply(resto, field, value) {
  if (field === 'location') for (const k of LOCATION) resto.set(`location.${k}`, value[k] || undefined);
  else resto.set(field, value === '' ? undefined : value);
  if (field === 'vegan') resto.set('vegan_likely', undefined); // quelqu'un a répondu : ce n'est plus une supposition
}

/** Compare ce qui est proposé à la fiche actuelle et ne garde que les vraies différences, une fois vérifiées. */
async function readChanges(resto, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw httpError(400, 'changes must be an object');
  checkSizes(input);
  const draft = await Resto.findById(resto._id);
  const changes = {};
  for (const field of FIELDS) {
    if (input[field] === undefined) continue;
    const from = plain(draft, field);
    apply(draft, field, field === 'location' ? { ...from, ...input.location } : input[field]);
    const to = plain(draft, field);
    if (!same(from, to)) changes[field] = { from, to };
  }
  await draft.validate(); // mêmes règles que pour une vraie modification
  if (changes.cuisines && (await Cuisine.countDocuments({ _id: { $in: changes.cuisines.to } })) !== changes.cuisines.to.length) throw httpError(400, 'invalid cuisine id');

  if (input.weekly !== undefined) {
    const hours = await OpenHours.findOne({ resto: resto._id }).lean();
    const next = new OpenHours({ resto: resto._id, timezone: hours?.timezone || 'Europe/Paris', weekly: input.weekly });
    await next.validate();
    const [from, to] = [hours ? plainWeek(hours.weekly) : null, plainWeek(next.weekly)];
    if (!same(from, to)) changes.weekly = { from, to };
  }
  if (!Object.keys(changes).length) throw httpError(400, 'Nothing to change');
  return changes;
}

const ownersOf = (restoId) => User.find({ restos: restoId }).distinct('_id');
const isOwner = (user, restoId) => (user.restos || []).some((id) => id.equals(restoId));

async function propose(user, resto, { changes: input, note, geo }) {
  const changes = await readChanges(resto, input);
  const diet = DIET.some((f) => changes[f]);
  if (diet && !(typeof note === 'string' && note.trim().length >= 5)) throw httpError(400, 'Explain how you know about the diet');
  const moved = changes.location && Number.isFinite(geo?.lat) && Number.isFinite(geo?.lng) && Math.abs(geo.lat) <= 90 && Math.abs(geo.lng) <= 180;
  const suggestion = await Suggestion.create({ resto: resto._id, user: user._id, changes, note, diet, ...(moved && { geo: { lat: geo.lat, lng: geo.lng } }) });
  const owners = await ownersOf(resto._id);
  // le régime est décidé par la modération ; le restaurateur en est quand même prévenu
  if (owners.length) await notify(owners, diet ? 'suggestion_info' : 'suggestion_new', diet ? `Un membre propose de corriger le régime (halal / végé) de « ${resto.name} ». Notre équipe va vérifier.` : `Un membre propose une correction pour « ${resto.name} ».`, { suggestion: suggestion._id, resto: resto._id });
  if (diet || !owners.length) await notify(await User.find({ role: 'admin' }).distinct('_id'), 'suggestion_review', `Correction à vérifier pour « ${resto.name} ».`, { suggestion: suggestion._id, resto: resto._id });
  return suggestion;
}

// Les corrections que cette personne doit traiter, les plus anciennes d'abord
async function queueFilter(user, asModerator) {
  if (!asModerator) return { status: 'pending', diet: false, resto: { $in: user.restos || [] } };
  const owned = await User.distinct('restos');
  return { status: 'pending', $or: [{ diet: true }, { resto: { $nin: owned } }, { created_at: { $lt: new Date(Date.now() - OWNER_DELAY_MS) } }] };
}

const canDecide = (user, suggestion) => user.role === 'admin' || (!suggestion.diet && isOwner(user, suggestion.resto));

// Réserve la correction : deux personnes ne peuvent pas la traiter en même temps
async function take(suggestion, user, status, extra) {
  const taken = await Suggestion.findOneAndUpdate({ _id: suggestion._id, status: 'pending' }, { $set: { status, resolved_by: user._id, resolved_at: new Date(), ...extra } }, { returnDocument: 'after' });
  if (!taken) throw httpError(409, 'This suggestion was already handled');
  return taken;
}

/** Accepte tout, ou seulement les champs choisis, puis met la fiche à jour. */
async function accept(suggestion, user, fields) {
  const proposed = Object.keys(suggestion.changes);
  const chosen = fields === undefined ? proposed : proposed.filter((f) => Array.isArray(fields) && fields.includes(f));
  if (!chosen.length) throw httpError(400, 'Choose at least one change');
  const taken = await take(suggestion, user, 'accepted', { applied: chosen });
  try {
    const resto = await Resto.findById(suggestion.resto);
    if (!resto) throw httpError(404, 'Resto not found');
    for (const f of chosen) if (f !== 'weekly') apply(resto, f, suggestion.changes[f].to);
    if (chosen.includes('location')) resto.set('geo', suggestion.geo?.lat === undefined ? resto.geo : { type: 'Point', coordinates: [suggestion.geo.lng, suggestion.geo.lat] });
    // règle de l'appli : une fiche ni halal ni végé n'est plus affichée
    if (!resto.halal_certificate && !resto.vegan) {
      if (user.role !== 'admin') throw httpError(400, 'A resto must be halal or offer a vegetarian option');
      resto.set({ status: 'rejected', verified: false, rejection_reason: NO_DIET });
    }
    if (chosen.includes('weekly')) {
      const hours = (await OpenHours.findOne({ resto: resto._id })) || new OpenHours({ resto: resto._id, timezone: 'Europe/Paris' });
      hours.set('weekly', suggestion.changes.weekly.to);
      await hours.save();
      resto.open_hours = hours._id;
    }
    await resto.save();
    await notify(suggestion.user, 'suggestion_accepted', `Merci ! Ta correction pour « ${resto.name} » est en ligne.`, { resto: resto._id });
    return taken;
  } catch (err) {
    await Suggestion.updateOne({ _id: suggestion._id }, { $set: { status: 'pending', applied: [] }, $unset: { resolved_by: '', resolved_at: '' } });
    throw err;
  }
}

async function reject(suggestion, user, reason) {
  const text = typeof reason === 'string' ? reason.trim() : '';
  if (text.length < 3 || text.length > 300) throw httpError(400, 'reason must be 3 to 300 characters');
  const taken = await take(suggestion, user, 'rejected', { reason: text });
  const resto = await Resto.findById(suggestion.resto).select('name').lean();
  await notify(suggestion.user, 'suggestion_rejected', `Ta correction pour « ${resto?.name || 'ce resto'} » n’a pas été retenue : ${text}`, { resto: suggestion.resto });
  return taken;
}

module.exports = { propose, queueFilter, canDecide, accept, reject };
