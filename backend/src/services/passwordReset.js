const crypto = require('crypto');
const PasswordReset = require('../models/PasswordReset');
const User = require('../models/User');
const { disconnect } = require('./live');
const { sendMessage } = require('./messaging');

const CODE_TTL_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_SENDS_PER_HOUR = 3;

const hash = (code) => crypto.createHash('sha256').update(`reset:${code}:${process.env.JWT_SECRET}`).digest('hex');

// Envoie un nouveau code au compte de cette adresse, s'il existe et n'en a pas déjà reçu trop
async function sendResetCode(mail) {
  const user = await User.findOne({ mail }).select('_id mail').lean();
  if (!user) return;
  const filter = { user: user._id };
  await PasswordReset.updateOne(filter, { $pull: { sent_at: { $lt: new Date(Date.now() - 3600 * 1000) } } }, { upsert: true });
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  // condition et écriture en une seule opération : des demandes simultanées ne dépassent pas la limite
  const slot = await PasswordReset.findOneAndUpdate(
    { ...filter, [`sent_at.${MAX_SENDS_PER_HOUR - 1}`]: { $exists: false } },
    { $set: { code_hash: hash(code), expires_at: new Date(Date.now() + CODE_TTL_MS), attempts: 0 }, $push: { sent_at: new Date() } }
  );
  if (!slot) return;
  await sendMessage({
    channel: 'email',
    to: user.mail,
    subject: 'Réinitialise ton mot de passe Trouve Ton Resto',
    text: `Ton code pour changer de mot de passe : ${code}. Il est valable 15 minutes. Si tu n’as rien demandé, ignore ce message.`,
  });
}

// Change le mot de passe si le code est bon ; renvoie false sinon, sans dire pourquoi (l'adresse existe-t-elle ?)
async function resetPassword(mail, code, password) {
  const found = await User.findOne({ mail }).select('_id').lean();
  if (!found) return false;
  // l'essai est compté avant la comparaison
  const reset = await PasswordReset.findOneAndUpdate(
    { user: found._id, code_hash: { $exists: true }, expires_at: { $gt: new Date() }, attempts: { $lt: MAX_ATTEMPTS } },
    { $inc: { attempts: 1 } }
  );
  if (!reset || !crypto.timingSafeEqual(Buffer.from(hash(code)), Buffer.from(reset.code_hash))) return false;
  const used = await PasswordReset.updateOne({ _id: reset._id, code_hash: reset.code_hash }, { $unset: { code_hash: 1 } });
  if (!used.modifiedCount) return false; // déjà utilisé par une autre requête
  const user = await User.findById(found._id).select('+password');
  user.password = password;
  user.mail_verified = true; // le code reçu prouve que l'adresse est la sienne
  user.token_version += 1; // déconnecte tous les appareils
  await user.save({ validateModifiedOnly: true });
  disconnect(user._id);
  return true;
}

module.exports = { sendResetCode, resetPassword };
