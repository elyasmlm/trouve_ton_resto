// Enregistre ce que fait un membre dans l'appli, pour que son fil apprenne. Rien n'est gardé s'il a désactivé l'apprentissage.
const mongoose = require('mongoose');
const Signal = require('../models/Signal');
const SearchStat = require('../models/SearchStat');
const { createLimiter } = require('../middleware/rateLimit');
const { parseIntent } = require('./searchIntent');
const { normalize } = require('./placeMapping');
const { dayKey } = require('./stats');
const vocabulary = require('./vocabulary');

const DAY = 86_400_000;
const KEEP_DAYS = 180;
// Ces mots-clés en disent trop sur une personne (religion, santé) : ils servent à chercher, jamais à la décrire
const PRIVATE_TAG = /\b(halal|[ck]asc?her|kosher|pmr|accessible|handicap\w*|fauteuil|gluten|allerg\w*)\b/;

const learns = (user) => Boolean(user) && user.learning !== false;
const expiry = (days = KEEP_DAYS) => new Date(Date.now() + days * DAY);

async function upsert(Model, filter, update) {
  try {
    await Model.updateOne(filter, update, { upsert: true });
  } catch (err) {
    if (err.code !== 11000) throw err;
    await Model.updateOne(filter, update); // créée au même instant par une autre requête
  }
}

const track = (user, kind, ref, field, extra = {}) =>
  learns(user) ? upsert(Signal, { user: user._id, kind, ref }, { $inc: { [field]: 1 }, $set: { at: new Date(), expires_at: expiry(), ...extra } }) : undefined;

const trackOpen = (user, resto) => track(user, 'resto', resto, 'opens', { opened_at: new Date() });
const trackContact = (user, resto) => track(user, 'resto', resto, 'contacts');

/** Restos montrés dans le fil : [{ resto, why, lingered }] */
async function trackSeen(user, items) {
  if (!learns(user) || !items.length) return;
  const now = new Date();
  await Signal.bulkWrite(
    items.map(({ resto, why, lingered }) => ({
      updateOne: {
        filter: { user: user._id, kind: 'resto', ref: resto },
        update: { $inc: { seen: 1, ...(lingered && { lingers: 1 }) }, $set: { seen_at: now, at: now, expires_at: expiry(), ...(why && { why }) } },
        upsert: true,
      },
    })),
    { ordered: false }
  ).catch((err) => {
    if (err.code !== 11000) throw err;
  });
}

const oncePerDay = createLimiter({ max: 1, windowMs: DAY });

/** Une recherche aboutie : on ne garde que les cuisines et mots-clés reconnus, jamais la phrase. */
async function trackSearch(user, ip, { q, cuisines = [], tags = [] }) {
  const [known, words] = await Promise.all([vocabulary.cuisines(), vocabulary.tagCounts()]);
  const found = { cuisine: new Map(), tag: new Map() };
  const byName = new Map(known.map((c) => [c.norm, c.id]));
  const byTag = new Map(words.map((t) => [t.norm, t.tag]));
  const add = (kind, ref) => ref && !(kind === 'tag' && PRIVATE_TAG.test(normalize(ref))) && found[kind].set(String(ref), ref);
  cuisines.forEach((name) => add('cuisine', byName.get(normalize(name))));
  tags.forEach((tag) => add('tag', byTag.get(normalize(tag))));
  for (const token of q ? parseIntent(q).tokens : []) {
    vocabulary.cuisinesFor(token, known).forEach((id) => add('cuisine', id));
    add('tag', byTag.get(token));
  }
  const day = dayKey(new Date());
  const refs = Object.entries(found).flatMap(([kind, map]) => [...map.values()].map((ref) => ({ kind, ref }))).slice(0, 8);
  await Promise.all(
    refs.flatMap(({ kind, ref }) => [
      track(user, kind, ref, 'searches'),
      // une même personne ne fait pas une tendance à elle seule
      oncePerDay.take(`${user?._id || ip} ${kind} ${ref}`) ? undefined : upsert(SearchStat, { day, kind, ref }, { $inc: { count: 1 }, $set: { expires_at: expiry(60) } }),
    ])
  );
  return refs.length;
}

const CHOICES = { resto: 'hidden', cuisine: 'muted_cuisine', tag: 'muted_tag', ad: 'hidden_ad' };

/** « Pas pour moi » : un resto, une cuisine ou un mot-clé que la personne ne veut plus voir proposé. Gardé même sans apprentissage : c'est un choix. */
async function setHidden(user, what, ref, hidden) {
  const filter = { user: user._id, kind: CHOICES[what], ref };
  if (hidden) await upsert(Signal, filter, { $set: { at: new Date() } });
  else await Signal.deleteOne(filter);
}

/** Efface ce que l'appli a retenu ; ce que la personne a écarté elle-même reste, sauf si `all`. */
const forget = (userId, all) => Signal.deleteMany({ user: userId, ...(!all && { kind: { $in: ['resto', 'cuisine', 'tag'] } }) });

const toId = (value) => (mongoose.isValidObjectId(value) ? new mongoose.Types.ObjectId(String(value)) : null);

module.exports = { learns, trackOpen, trackContact, trackSeen, trackSearch, setHidden, forget, toId, PRIVATE_TAG, clearSearchLimit: oncePerDay.clear };
