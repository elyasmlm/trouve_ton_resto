const { forgetTastes } = require('../services/tastes');

// Une personne vient de noter, garder, voter ou ouvrir un resto : son prochain fil en tient compte tout de suite
module.exports = function refreshTastes(req, res, next) {
  if (req.user && req.method !== 'GET') res.on('finish', () => res.statusCode < 400 && forgetTastes(req.user._id));
  next();
};
