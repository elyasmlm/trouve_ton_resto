const { httpError } = require('./auth');

// Limite de tentatives par fenêtre glissante, gardée en mémoire : remise à zéro au redémarrage et propre à un seul processus.
function createLimiter({ max, windowMs }) {
  const hits = new Map(); // clé -> dates des tentatives encore dans la fenêtre
  const recent = (key) => (hits.get(key) || []).filter((t) => t > Date.now() - windowMs);
  return {
    // Compte la tentative et dit combien de secondes attendre si la limite est atteinte (0 = permise)
    take(key) {
      if (hits.size > 10_000) for (const k of hits.keys()) if (!recent(k).length) hits.delete(k);
      const list = recent(key);
      if (list.length >= max) return Math.ceil((list[0] + windowMs - Date.now()) / 1000);
      hits.set(key, [...list, Date.now()]);
      return 0;
    },
    // Dit si la limite est atteinte, sans compter de tentative
    isFull: (key) => recent(key).length >= max,
    // Rend la dernière tentative (elle a réussi : elle ne compte pas)
    giveBack(key) {
      const list = recent(key);
      list.pop();
      hits.set(key, list);
    },
    reset: (key) => hits.delete(key),
    clear: () => hits.clear(),
  };
}

const tooMany = (res, seconds) => {
  res.set('Retry-After', String(seconds));
  return httpError(429, 'Too many attempts, try again later');
};

// Middleware : au plus `limiter.max` requêtes par adresse IP
const perIp = (limiter) => (req, res, next) => {
  const wait = limiter.take(req.ip);
  next(wait ? tooMany(res, wait) : undefined);
};

module.exports = { createLimiter, perIp, tooMany };
