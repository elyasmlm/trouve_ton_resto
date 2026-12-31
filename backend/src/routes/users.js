const express = require('express');
const mongoose = require('mongoose');
const Cuisine = require('../models/Cuisine');
const Resto = require('../models/Resto');
const User = require('../models/User');
const { requireAuth, httpError } = require('../middleware/auth');
const { needsRenewal } = require('../services/tokens');
const { openSession, closeSession } = require('../services/session');
const { sendMailCode, confirmMailCode } = require('../services/mailCodes');
const { sendMessage } = require('../services/messaging');
const { syncProgress } = require('../services/progress');
const { THEMES, APP_THEMES, isPremium, showcaseLimit } = require('../utils/style');
const { uploadFiles } = require('../middleware/upload');
const { saveCropped } = require('../services/images');
const { setProfileImage } = require('../services/profile');
const { createLimiter, tooMany } = require('../middleware/rateLimit');
const { exportData, deleteAccount } = require('../services/account');

const router = express.Router();

// Profil. Si le jeton a plus de 7 jours, on en renvoie un neuf : la session se prolonge à chaque ouverture de l'appli.
router.get('/me', requireAuth, (req, res) => {
  const renewed = req.tokenPayload && needsRenewal(req.tokenPayload) ? openSession(req, res, req.user) : {};
  res.json({ user: req.user, ...renewed });
});

// Toutes ses données, dans un fichier lisible (droit d'accès et de portabilité)
router.get('/me/export', requireAuth, async (req, res, next) => {
  try {
    res.json(await exportData(req.user));
  } catch (err) {
    next(err);
  }
});

// Les actions sensibles redemandent le mot de passe. 403 et non 401 : une faute de frappe ne doit pas déconnecter.
const passwordAttempts = createLimiter({ max: 5, windowMs: 15 * 60 * 1000 });

async function checkPassword(req, res) {
  const key = String(req.user._id);
  const wait = passwordAttempts.take(key);
  if (wait) throw tooMany(res, wait);
  const { password } = req.body || {};
  const user = await User.findById(req.user._id).select('+password');
  if (typeof password !== 'string' || !(await user.checkPassword(password))) throw httpError(403, 'Wrong password');
  passwordAttempts.reset(key);
  return user;
}

// PUT { password, new_password } : change le mot de passe et déconnecte tous les autres appareils
router.put('/me/password', requireAuth, async (req, res, next) => {
  try {
    const fresh = req.body?.new_password;
    if (typeof fresh !== 'string' || fresh.length < 8) throw httpError(400, 'password must be at least 8 characters');
    const user = await checkPassword(req, res);
    user.password = fresh;
    user.token_version = (user.token_version || 0) + 1;
    await user.save({ validateModifiedOnly: true });
    res.json({ ...openSession(req, res, user), user });
  } catch (err) {
    next(err);
  }
});

const MAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// POST { mail?, password? } : envoie un code à l'adresse du compte, ou à une nouvelle adresse (le mot de passe est alors exigé).
// L'adresse du compte ne change qu'une fois le code confirmé.
router.post('/me/mail/code', requireAuth, async (req, res, next) => {
  try {
    let mail = req.user.mail;
    if (req.body?.mail !== undefined) {
      mail = typeof req.body.mail === 'string' ? req.body.mail.trim().toLowerCase() : '';
      if (!MAIL_RE.test(mail) || mail.length > 254) throw httpError(400, 'mail is invalid');
      await checkPassword(req, res);
      if (mail !== req.user.mail && (await User.exists({ mail }))) throw httpError(409, 'mail already used');
    }
    if (mail === req.user.mail && req.user.mail_verified) throw httpError(409, 'This mail address is already confirmed');
    await sendMailCode(req.user._id, mail);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

router.post('/me/mail/confirm', requireAuth, async (req, res, next) => {
  try {
    const code = typeof req.body?.code === 'string' ? req.body.code.replace(/\s/g, '') : '';
    const mail = await confirmMailCode(req.user._id, code);
    if (!mail) throw httpError(400, 'Invalid or expired code');
    const before = req.user.mail;
    const user = await User.findByIdAndUpdate(req.user._id, { $set: { mail, mail_verified: true } }, { returnDocument: 'after' });
    if (mail !== before) {
      // l'ancienne adresse est prévenue : si ce n'était pas la personne, elle peut réagir
      await sendMessage({ channel: 'email', to: before, subject: 'Ton adresse mail a changé', text: 'L’adresse mail de ton compte Trouve Ton Resto vient d’être changée. Si ce n’est pas toi, contacte-nous vite.' }).catch(() => {});
    }
    res.json({ user });
  } catch (err) {
    if (err.code === 11000) return next(httpError(409, 'mail already used'));
    next(err);
  }
});

// Suppression définitive, confirmée par le mot de passe

router.delete('/me', requireAuth, async (req, res, next) => {
  try {
    if (req.user.role === 'admin') throw httpError(409, 'An admin account cannot be deleted from the app');
    await checkPassword(req, res);
    await deleteAccount(req.user);
    closeSession(res);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// XP, grade et badges, recalculés à la demande
router.get('/me/progress', requireAuth, async (req, res, next) => {
  try {
    res.json(await syncProgress(req.user._id));
  } catch (err) {
    next(err);
  }
});

// PUT { codes } : les badges (obtenus) à afficher à côté du pseudo
router.put('/me/showcase', requireAuth, async (req, res, next) => {
  try {
    const { codes } = req.body || {};
    const max = showcaseLimit(req.user);
    if (!Array.isArray(codes) || codes.length > max || new Set(codes).size !== codes.length) {
      throw httpError(400, `choose up to ${max} different badges`);
    }
    const { badges } = await syncProgress(req.user._id);
    const earned = new Set(badges.filter((b) => b.unlocked_at).map((b) => b.code));
    if (!codes.every((c) => earned.has(c))) throw httpError(400, 'You have not unlocked this badge');
    const user = await User.findByIdAndUpdate(req.user._id, { $set: { showcase: codes } }, { returnDocument: 'after' });
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

// PATCH { username } : le nom du profil est libre (un groupe peut mettre son nom plutôt que celui d'un resto)
router.patch('/me', requireAuth, async (req, res, next) => {
  try {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    if (username.length < 3 || username.length > 30) throw httpError(400, 'username must be 3 to 30 characters');
    req.user.username = username;
    await req.user.save();
    res.json({ user: req.user });
  } catch (err) {
    if (err.code === 11000) return next(httpError(409, 'username already used'));
    next(err);
  }
});

const MAX_FAVORITES = 4;
const MAX_LINKS = 3;

// PATCH : page publique du membre. Seuls les champs envoyés changent ; une valeur vide efface.
router.patch('/me/profile', requireAuth, async (req, res, next) => {
  try {
    const { bio, city, links, favorites, journal_visibility: visibility } = req.body || {};
    const set = (key, value) => req.user.set(`profile.${key}`, value || undefined);
    for (const [key, value] of [['bio', bio], ['city', city]]) {
      if (value === undefined) continue;
      if (typeof value !== 'string') throw httpError(400, `${key} must be a text`);
      set(key, value.trim());
    }
    if (links !== undefined) {
      if (!Array.isArray(links) || links.length > MAX_LINKS) throw httpError(400, `links: up to ${MAX_LINKS}`);
      set('links', links);
    }
    if (favorites !== undefined) {
      if (!Array.isArray(favorites) || favorites.length > MAX_FAVORITES || new Set(favorites.map(String)).size !== favorites.length || !favorites.every((id) => mongoose.isValidObjectId(id))) throw httpError(400, `choose up to ${MAX_FAVORITES} different restos`);
      if ((await Resto.countDocuments({ _id: { $in: favorites }, status: { $ne: 'rejected' } })) !== favorites.length) throw httpError(404, 'Resto not found');
      set('favorites', favorites);
    }
    if (visibility !== undefined) set('journal_visibility', visibility);
    await req.user.save({ validateModifiedOnly: true });
    res.json({ user: req.user });
  } catch (err) {
    next(err);
  }
});

function requirePremium(req, res, next) {
  next(isPremium(req.user) ? undefined : httpError(403, 'This is for premium members'));
}

// PATCH { banner?, theme?, color?, frame?, app_theme? } : apparence du profil et de l'appli. null remet la valeur d'origine.
router.patch('/me/style', requireAuth, async (req, res, next) => {
  try {
    const { banner, theme, color, frame, app_theme: appTheme } = req.body || {};
    const paid = THEMES.premium.includes(theme) || Boolean(frame) || Boolean(color) || APP_THEMES.premium.includes(appTheme);
    if (paid && !isPremium(req.user)) throw httpError(403, 'This is for premium members');
    for (const [key, value] of [['profile.style.theme', theme], ['profile.style.color', color], ['profile.style.frame', frame], ['app_theme', appTheme]]) {
      if (value !== undefined) req.user.set(key, value === null ? undefined : value);
    }
    if (banner === undefined) await req.user.save({ validateModifiedOnly: true });
    else await setProfileImage(req.user, 'banner', banner === null ? null : { preset: banner }); // retire aussi une image envoyée
    res.json({ user: req.user });
  } catch (err) {
    next(err);
  }
});

// Photo de profil et image de bannière (multipart, champ « files »)
const imagesPerDay = createLimiter({ max: 30, windowMs: 24 * 60 * 60 * 1000 });
const IMAGES = { avatar: { width: 320, height: 320 }, banner: { width: 1500, height: 500 } };

const uploadProfileImage = (key) => async (req, res, next) => {
  try {
    const [file] = req.files || [];
    if (!file) throw httpError(400, 'Send an image file (multipart/form-data, field "files")');
    const wait = imagesPerDay.take(String(req.user._id));
    if (wait) throw tooMany(res, wait);
    const { url, thumb, animated } = await saveCropped(file.buffer, { ...IMAGES[key], animated: key === 'avatar' && isPremium(req.user) });
    await setProfileImage(req.user, key, { url, thumb, ...(animated && { animated }) });
    res.json({ user: req.user });
  } catch (err) {
    next(err);
  }
};
router.put('/me/avatar', requireAuth, uploadFiles, uploadProfileImage('avatar'));
router.put('/me/banner', requireAuth, requirePremium, uploadFiles, uploadProfileImage('banner'));

router.delete('/me/avatar', requireAuth, async (req, res, next) => {
  try {
    await setProfileImage(req.user, 'avatar', null);
    res.json({ user: req.user });
  } catch (err) {
    next(err);
  }
});

// Un membre passe restaurateur. Comme à l'inscription, cela ne donne aucun droit sur un resto : chaque rattachement reste validé par un admin.
// Les autres rôles (premium, admin) ne changent pas, pour ne pas perdre leurs droits.
router.post('/me/restaurateur', requireAuth, async (req, res, next) => {
  try {
    if (!['user', 'restaurateur'].includes(req.user.role)) throw httpError(409, 'This account cannot become a restaurateur');
    req.user.role = 'restaurateur';
    await req.user.save({ validateModifiedOnly: true });
    res.json({ user: req.user });
  } catch (err) {
    next(err);
  }
});

const PRICE_RE = /^€{1,4}$/;
const unique = (list) => [...new Set(list)];

// Remplace les préférences (cuisines, budgets, tags) servant à personnaliser le fil
router.put('/me/preferences', requireAuth, async (req, res, next) => {
  try {
    const { cuisines = [], price_ranges: prices = [], tags = [] } = req.body || {};
    if (![cuisines, prices, tags].every(Array.isArray)) throw httpError(400, 'cuisines, price_ranges and tags must be arrays');
    // cuisines : tout le catalogue doit pouvoir être coché, la borne ne sert qu'à refuser une requête démesurée
    if (cuisines.length > 100 || tags.length > 20 || prices.length > 4) throw httpError(400, 'too many values');
    if (!cuisines.every((id) => mongoose.isValidObjectId(id))) throw httpError(400, 'invalid cuisine id');
    if (!prices.every((p) => typeof p === 'string' && PRICE_RE.test(p))) throw httpError(400, 'price_ranges must look like € to €€€€');
    if (!tags.every((t) => typeof t === 'string' && t.trim().length >= 1 && t.trim().length <= 30)) {
      throw httpError(400, 'each tag must be 1 to 30 characters');
    }

    const existing = await Cuisine.find({ _id: { $in: cuisines } }).select('_id').lean();
    req.user.set('preferences', {
      cuisines: existing.map((c) => c._id),
      price_ranges: unique(prices),
      tags: unique(tags.map((t) => t.trim().toLowerCase())),
    });
    await req.user.save();
    res.json({ user: req.user });
  } catch (err) {
    next(err);
  }
});

module.exports = router;