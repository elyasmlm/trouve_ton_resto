const { syncProgress } = require('../services/progress');

// Après une action réussie, met à jour l'XP et les badges avant de répondre.
// `res.locals.progressFor` : les autres comptes concernés (auteur d'une fiche validée par un admin, par exemple).
function trackProgress(req, res, next) {
  if (req.method === 'GET') return next();
  const send = res.json;
  res.json = function sendAfterProgress(body) {
    res.json = send;
    const ids = new Set([req.user?._id, ...(res.locals.progressFor || [])].filter(Boolean).map(String));
    if (res.statusCode >= 400 || !ids.size) return send.call(res, body);
    Promise.all([...ids].map(syncProgress))
      .catch((err) => console.warn('Progress not updated:', err.message))
      .finally(() => send.call(res, body));
    return res;
  };
  next();
}

module.exports = trackProgress;
