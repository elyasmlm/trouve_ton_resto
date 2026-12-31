const crypto = require('crypto');
const MailCode = require('../models/MailCode');
const { httpError } = require('../middleware/auth');
const { sendMessage } = require('./messaging');

const CODE_TTL_MS = 30 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_SENDS_PER_HOUR = 4;

const hash = (user, mail, code) => crypto.createHash('sha256').update(`mail:${user}:${mail}:${code}:${process.env.JWT_SECRET}`).digest('hex');

async function sendMailCode(userId, mail) {
  const filter = { user: userId };
  await MailCode.updateOne(filter, { $pull: { sent_at: { $lt: new Date(Date.now() - 3600 * 1000) } } }, { upsert: true });
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  // condition et écriture en une seule opération : des demandes simultanées ne dépassent pas la limite
  const slot = await MailCode.findOneAndUpdate(
    { ...filter, [`sent_at.${MAX_SENDS_PER_HOUR - 1}`]: { $exists: false } },
    { $set: { mail, code_hash: hash(userId, mail, code), expires_at: new Date(Date.now() + CODE_TTL_MS), attempts: 0 }, $push: { sent_at: new Date() } }
  );
  if (!slot) throw httpError(429, 'Too many codes were requested, try again in an hour');
  await sendMessage({
    channel: 'email',
    to: mail,
    subject: 'Confirme ton adresse mail Trouve Ton Resto',
    text: `Ton code pour confirmer cette adresse : ${code}. Il est valable 30 minutes. Si tu n’as rien demandé, ignore ce message.`,
  });
}

// Renvoie l'adresse confirmée, ou null si le code est faux, expiré ou déjà utilisé
async function confirmMailCode(userId, code) {
  // l'essai est compté avant la comparaison
  const doc = await MailCode.findOneAndUpdate(
    { user: userId, code_hash: { $exists: true }, expires_at: { $gt: new Date() }, attempts: { $lt: MAX_ATTEMPTS } },
    { $inc: { attempts: 1 } }
  );
  if (!doc || !crypto.timingSafeEqual(Buffer.from(hash(userId, doc.mail, code)), Buffer.from(doc.code_hash))) return null;
  const used = await MailCode.updateOne({ _id: doc._id, code_hash: doc.code_hash }, { $unset: { code_hash: 1 } });
  return used.modifiedCount ? doc.mail : null;
}

module.exports = { sendMailCode, confirmMailCode };
