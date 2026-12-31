const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const express = require('express');
const User = require('../models/User');
const { httpError, requireAuth } = require('../middleware/auth');
const { openSession, closeSession } = require('../services/session');
const { disconnect } = require('../services/live');
const { ensureDefaultLists } = require('../services/lists');
const { createLimiter, perIp, tooMany, visitorOf } = require('../middleware/rateLimit');
const { available } = require('../services/messaging');
const { sendResetCode, resetPassword } = require('../services/passwordReset');

const { isMail, readUsername } = require('../utils/account');

const router = express.Router();


const NOBODY = bcrypt.hashSync(crypto.randomUUID(), 10);
const MINUTE = 60 * 1000;
// Connexion : seuls les échecs comptent, par adresse IP et compte visé, puis par adresse IP tous comptes confondus.
// Pas de blocage par compte seul : n'importe qui pourrait alors empêcher quelqu'un de se connecter.
const loginByAccount = createLimiter({ max: 5, windowMs: 15 * MINUTE });
const loginByIp = createLimiter({ max: 30, windowMs: 15 * MINUTE });
const limiters = {
  register: createLimiter({ max: 20, windowMs: 60 * MINUTE }),
  forgot: createLimiter({ max: 10, windowMs: 60 * MINUTE }),
  reset: createLimiter({ max: 20, windowMs: 15 * MINUTE }),
};
const pendingSends = new Set(); // envois de codes en cours, attendus par les tests

router.post('/register', perIp(limiters.register), async (req, res, next) => {
  try {
    const { mail, password } = req.body || {};
    const username = readUsername(req.body?.username);
    if (!isMail(mail)) throw httpError(400, 'mail is invalid');
    if (typeof password !== 'string' || password.length < 8) {
      throw httpError(400, 'password must be at least 8 characters');
    }

    // seuls « user » et « restaurateur » peuvent se choisir à l'inscription ; admin et premium ne viennent jamais de la requête.
    // Un restaurateur n'a aucun droit sur un resto tant qu'un admin n'a pas validé son rattachement (routes/claims.js).
    const role = req.body.role === 'restaurateur' ? 'restaurateur' : 'user';
    const user = await User.create({ username, mail, password, role });
    await ensureDefaultLists(user._id).catch(() => {}); // sinon créées au premier accès à /api/lists
    res.status(201).json({ ...openSession(req, res, user), user });
  } catch (err) {
    if (err.code === 11000) return next(httpError(409, 'username or mail already used'));
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { mail, password } = req.body || {};
    if (typeof mail !== 'string' || typeof password !== 'string') {
      throw httpError(400, 'mail and password are required');
    }
    const address = mail.trim().toLowerCase();
    // la tentative est comptée avant de vérifier le mot de passe : des requêtes simultanées ne passent pas la limite
    const account = `${visitorOf(req)} ${address}`;
    const waitIp = loginByIp.take(visitorOf(req));
    if (waitIp) throw tooMany(res, waitIp);
    const waitAccount = loginByAccount.take(account);
    if (waitAccount) throw tooMany(res, waitAccount);
    const user = await User.findOne({ mail: address }).select('+password');
    // sans compte, on calcule quand même : la durée de la réponse ne dit pas si l'adresse est inscrite
    if (!(await (user ? user.checkPassword(password) : bcrypt.compare(password, NOBODY).then(() => false)))) {
      throw httpError(401, 'Invalid credentials');
    }
    loginByAccount.reset(account);
    loginByIp.giveBack(visitorOf(req));
    res.json({ ...openSession(req, res, user), user });
  } catch (err) {
    next(err);
  }
});

// Mot de passe oublié : la réponse est la même que l'adresse ait un compte ou non, et l'envoi se fait après (même durée)
router.post('/forgot-password', perIp(limiters.forgot), (req, res, next) => {
  const mail = typeof req.body?.mail === 'string' ? req.body.mail.trim().toLowerCase() : '';
  if (!isMail(mail)) return next(httpError(400, 'mail is invalid'));
  if (!available().email) return next(httpError(503, 'Sending by e-mail is not configured'));
  const send = sendResetCode(mail)
    .catch((err) => console.warn('Reset code not sent:', err.message))
    .finally(() => pendingSends.delete(send));
  pendingSends.add(send);
  res.status(204).end();
});

router.post('/reset-password', perIp(limiters.reset), async (req, res, next) => {
  try {
    const { mail, code, password } = req.body || {};
    if (typeof mail !== 'string' || typeof code !== 'string') throw httpError(400, 'mail and code are required');
    if (typeof password !== 'string' || password.length < 8) throw httpError(400, 'password must be at least 8 characters');
    const address = mail.trim().toLowerCase();
    if (!(await resetPassword(address, code.replace(/\s/g, ''), password))) throw httpError(400, 'Invalid or expired code');
    loginByAccount.reset(`${visitorOf(req)} ${address}`);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// Déconnecte cet appareil : le cookie n'est pas lisible par le site, c'est donc au serveur de l'effacer
router.post('/logout', (req, res) => {
  closeSession(res);
  res.status(204).end();
});

// Échange un ancien jeton (gardé par le navigateur avant le passage au cookie) contre une session par cookie
router.post('/session', requireAuth, (req, res) => {
  res.json({ ...openSession(req, res, req.user), user: req.user });
});

// « Se déconnecter de tous les appareils » : tous les jetons déjà émis deviennent invalides
router.post('/logout-all', requireAuth, async (req, res, next) => {
  try {
    await User.updateOne({ _id: req.user._id }, { $inc: { token_version: 1 } });
    disconnect(req.user._id);
    closeSession(res);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// pour les tests
router.resetLimits = () => [loginByAccount, loginByIp, ...Object.values(limiters)].forEach((l) => l.clear());
router.sendsSettled = () => Promise.all(pendingSends);

module.exports = router;