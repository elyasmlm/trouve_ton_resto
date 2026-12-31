const crypto = require('crypto');
const Challenge = require('../models/Challenge');
const Place = require('../models/Place');
const { httpError } = require('../middleware/auth');
const { isMail } = require('../utils/account');
const { sendMessage } = require('./messaging');
const { similarNames } = require('./sirene');

const CODE_TTL_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_SENDS_PER_HOUR = 3; // par demande (ou litige), par destinataire, et par compte pour un même resto
const MAX_CLAIM_SENDS_PER_ACCOUNT = 10; // par compte, tous restos confondus (une chaîne en rattache plusieurs)

const hash = (code) => crypto.createHash('sha256').update(`${code}:${process.env.JWT_SECRET}`).digest('hex');

// Numéro -> format international (06 12 34 56 78 -> +33612345678) ; renvoie null s'il n'a pas l'air d'un numéro
function normalizePhone(value) {
  let p = String(value || '').replace(/[\s.()-]/g, '');
  if (/^00\d+$/.test(p)) p = `+${p.slice(2)}`;
  if (/^0\d{9}$/.test(p)) p = `+33${p.slice(1)}`;
  return /^\+\d{8,15}$/.test(p) ? p : null;
}

function normalizeTarget(channel, value) {
  if (channel === 'email') {
    const mail = String(value || '').trim().toLowerCase();
    return mail.length <= 120 && isMail(mail) ? mail : null;
  }
  return normalizePhone(value);
}

// m***@c***.fr  ·  +33 6 ** ** ** 78
function mask(channel, target) {
  if (channel === 'email') {
    const [local, domain] = target.split('@');
    const dot = domain.lastIndexOf('.');
    return `${local[0]}***@${domain[0]}***${domain.slice(dot)}`;
  }
  return `${target.slice(0, 3)} ${target[3]} ** ** ** ${target.slice(-2)}`;
}

// Les contacts que l'appli connaît déjà pour ce resto (fiche + base de lieux Overture/OSM) : proposés masqués, jamais en clair
async function knownContacts(resto) {
  const contacts = [];
  const add = (channel, raw, from) => {
    const target = normalizeTarget(channel, raw);
    if (target && !contacts.some((c) => c.channel === channel && c.target === target)) contacts.push({ channel, target, from });
  };
  (resto.phone_numbers || []).forEach((p) => add('sms', p, 'fiche'));
  const coords = resto.geo?.coordinates;
  if (coords?.length === 2) {
    const near = await Place.find({ geo: { $near: { $geometry: { type: 'Point', coordinates: coords }, $maxDistance: 120 } } }).limit(10).lean();
    for (const place of near.filter((p) => similarNames(resto.name, p.name))) {
      (place.emails || []).forEach((e) => add('email', e, 'base de lieux'));
      (place.phones || []).forEach((p) => add('sms', p, 'base de lieux'));
    }
  }
  return contacts.sort((a, b) => a.channel.localeCompare(b.channel) || a.target.localeCompare(b.target));
}

const publicView = (c) => ({
  _id: c._id,
  channel: c.channel,
  masked: mask(c.channel, c.target),
  source: c.source,
  status: c.status,
  expires_at: c.expires_at,
  attempts_left: Math.max(0, MAX_ATTEMPTS - c.attempts),
  verified_at: c.verified_at,
});

// Génère un code, l'envoie au contact et enregistre la vérification (en attente)
async function startChallenge({ purpose, ref, resto, channel, target, source, createdBy }) {
  const to = normalizeTarget(channel, target);
  if (!to) throw httpError(400, channel === 'email' ? 'target must be a valid e-mail address' : 'target must be a valid phone number');
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  // La vérification est enregistrée avant l'envoi et comptée dans les limites : des requêtes simultanées ne les dépassent pas.
  const challenge = await Challenge.create({ purpose, ref, resto, channel, target: to, source, code_hash: hash(code), expires_at: new Date(Date.now() + CODE_TTL_MS), created_by: createdBy });
  try {
    await assertSendAllowed(challenge);
    await sendMessage({
      channel,
      to,
      subject: 'Ton code de vérification Trouve Ton Resto',
      text: `Ton code de vérification Trouve Ton Resto : ${code}. Il est valable 15 minutes. Si tu n’as rien demandé, ignore ce message.`,
    });
  } catch (err) {
    await Challenge.deleteOne({ _id: challenge._id }); // rien n'est parti : ne compte pas dans les limites
    throw err;
  }
  // les anciens codes en attente pour la même demande ne servent plus
  await Challenge.updateMany({ purpose, ref, status: 'pending', _id: { $lt: challenge._id } }, { $set: { status: 'failed' } });
  return challenge;
}

// Limites d'envoi sur une heure. Elles ne dépendent pas seulement de la demande : annuler puis recréer une demande
// ne remet donc pas le compteur à zéro. `challenge` est déjà enregistré, il est compris dans les totaux.
async function assertSendAllowed({ purpose, ref, resto, target, created_by: createdBy }) {
  const since = new Date(Date.now() - 3600 * 1000);
  const limits = [
    [{ purpose, ref }, MAX_SENDS_PER_HOUR],
    [{ target }, MAX_SENDS_PER_HOUR],
    [{ created_by: createdBy, resto }, MAX_SENDS_PER_HOUR],
  ];
  if (purpose === 'claim') limits.push([{ purpose, created_by: createdBy }, MAX_CLAIM_SENDS_PER_ACCOUNT]);
  const counts = await Promise.all(limits.map(([filter]) => Challenge.countDocuments({ ...filter, created_at: { $gte: since } })));
  if (counts.some((n, i) => n > limits[i][1])) throw httpError(429, 'Too many codes were requested, try again in an hour');
}

// Vérifie un code ; renvoie le challenge validé, ou lève une erreur (mauvais code, expiré, trop d'essais)
async function confirmChallenge(challenge, code, userId) {
  if (challenge.status !== 'pending') throw httpError(409, 'This code is no longer valid, request a new one');
  if (challenge.expires_at < new Date()) throw httpError(410, 'This code has expired, request a new one');
  if (challenge.attempts >= MAX_ATTEMPTS) throw httpError(429, 'Too many wrong codes, request a new one');
  const given = String(code || '').replace(/\s/g, '');
  // l'essai est compté avant la comparaison : des envois simultanés ne donnent pas d'essais en plus
  const tried = await Challenge.findOneAndUpdate({ _id: challenge._id, status: 'pending', attempts: { $lt: MAX_ATTEMPTS } }, { $inc: { attempts: 1 } }).select('+code_hash');
  if (!tried) throw httpError(429, 'Too many wrong codes, request a new one');
  const ok = /^\d{6}$/.test(given) && crypto.timingSafeEqual(Buffer.from(hash(given)), Buffer.from(tried.code_hash));
  if (!ok) throw httpError(400, 'Wrong code');
  Object.assign(challenge, { status: 'verified', verified_by: userId, verified_at: new Date() });
  await challenge.save();
  return challenge;
}

module.exports = { startChallenge, confirmChallenge, knownContacts, publicView, mask, normalizeTarget, normalizePhone, MAX_ATTEMPTS };
