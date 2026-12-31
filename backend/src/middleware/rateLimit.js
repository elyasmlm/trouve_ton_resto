const net = require('net');
const { httpError } = require('./auth');

/**
 * Qui fait la demande, pour les limites. En IPv6, un seul abonné dispose de milliards d'adresses : on compte tout son bloc (/64),
 * sinon il lui suffirait d'en changer à chaque essai.
 */
function visitorOf(req) {
  const ip = String(req.ip || '').replace(/^::ffff:(?=\d+\.)/i, '').replace(/%.*$/, '');
  if (!net.isIPv6(ip)) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const start = head ? head.split(':') : [];
  const missing = tail === undefined ? 0 : 8 - start.length - (tail ? tail.split(':').length : 0);
  const groups = [...start, ...Array(Math.max(missing, 0)).fill('0'), ...(tail ? tail.split(':') : [])];
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':')}::/64`;
}

// Limite de tentatives par fenêtre glissante, gardée en mémoire : remise à zéro au redémarrage et propre à un seul processus.
function createLimiter({ max, windowMs }) {
  let cleaned = 0; // dernier ménage : au plus un par minute, il parcourt tout
  const hits = new Map(); // clé -> dates des tentatives encore dans la fenêtre
  const recent = (key) => (hits.get(key) || []).filter((t) => t > Date.now() - windowMs);
  return {
    // Compte la tentative et dit combien de secondes attendre si la limite est atteinte (0 = permise)
    take(key) {
      if (hits.size > 10_000 && Date.now() - cleaned > 60_000) {
        cleaned = Date.now();
        for (const k of hits.keys()) if (!recent(k).length) hits.delete(k);
      }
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
  const wait = limiter.take(visitorOf(req));
  next(wait ? tooMany(res, wait) : undefined);
};

module.exports = { createLimiter, perIp, tooMany, visitorOf };
