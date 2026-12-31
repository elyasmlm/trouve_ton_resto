const express = require('express');
const mongoose = require('mongoose');
const Resto = require('../models/Resto');
const { requireAuth, httpError } = require('../middleware/auth');
const { createLimiter, perIp, visitorOf } = require('../middleware/rateLimit');
const { recordOpen, recordView } = require('../services/ads');
const { setHidden } = require('../services/signals');

const router = express.Router();
const wrap = (handler) => (req, res, next) => handler(req, res, next).catch(next);
const limited = perIp(createLimiter({ max: 200, windowMs: 60 * 60 * 1000 }));

// POST { token } : le jeton reçu avec le resto sponsorisé
router.post('/view', limited, wrap(async (req, res) => {
  await recordView(req.body?.token, req.user, visitorOf(req));
  res.status(204).end();
}));
router.post('/open', limited, wrap(async (req, res) => {
  await recordOpen(req.body?.token, req.user, visitorOf(req));
  res.status(204).end();
}));

// « Masquer » : ce resto ne sera plus jamais sponsorisé pour cette personne ; elle peut toujours le trouver
const setHiddenAd = (hidden) => wrap(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id) || !(await Resto.exists({ _id: id }))) throw httpError(404, 'Resto not found');
  await setHidden(req.user, 'ad', new mongoose.Types.ObjectId(id), hidden);
  res.status(204).end();
});
router.put('/hidden/:id', requireAuth, setHiddenAd(true));
router.delete('/hidden/:id', requireAuth, setHiddenAd(false));

module.exports = router;
