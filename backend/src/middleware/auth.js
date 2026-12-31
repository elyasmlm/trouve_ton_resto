const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { requestToken } = require('../services/session');

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

// Vérifie la signature, la date et la « version » du jeton (augmentée par « se déconnecter partout »)
async function authenticate(token) {
  const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  const user = await User.findById(payload.sub);
  if (!user || (payload.v || 0) !== (user.token_version || 0)) return null;
  return { user, payload };
}

// Identifie l'utilisateur quand un token valide est fourni, sinon continue en anonyme (jamais d'erreur)
async function attachUser(req, res, next) {
  try {
    const token = requestToken(req);
    const session = token && (await authenticate(token));
    if (session) {
      req.user = session.user;
      req.tokenPayload = session.payload;
    }
  } catch {
    /* token absent, expiré ou invalide : visiteur anonyme */
  }
  next();
}

async function requireAuth(req, res, next) {
  if (req.user) return next();
  try {
    const token = requestToken(req);
    if (!token) throw httpError(401, 'Authentication required');
    let session;
    try {
      session = await authenticate(token);
    } catch {
      session = null;
    }
    if (!session) throw httpError(401, 'Invalid or expired token');
    req.user = session.user;
    req.tokenPayload = session.payload;
    next();
  } catch (err) {
    next(err);
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(httpError(403, 'Forbidden'));
    }
    next();
  };
}

// Publier demande une adresse mail confirmée. Actif en production (ou avec REQUIRE_VERIFIED_MAIL=1), pour ne pas gêner le développement.
const mailCheckOn = () => process.env.NODE_ENV === 'production' || process.env.REQUIRE_VERIFIED_MAIL === '1';
function requireVerifiedMail(req, res, next) {
  next(mailCheckOn() && !req.user?.mail_verified ? httpError(403, 'Confirm your mail address first') : undefined);
}

module.exports = { requireAuth, requireRole, requireVerifiedMail, attachUser, httpError };