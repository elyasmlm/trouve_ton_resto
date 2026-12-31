const mongoose = require('mongoose');
const Resto = require('../models/Resto');
const { httpError } = require('./auth');

// Charge le resto de req.params.id dans req.resto (404 si absent ou id invalide)
async function loadResto(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw httpError(404, 'Resto not found');
    const resto = await Resto.findById(req.params.id);
    if (!resto) throw httpError(404, 'Resto not found');
    // fiche refusée par la modération : ses avis et photos disparaissent avec elle, sauf pour son restaurateur et notre équipe
    const own = req.user && (req.user.role === 'admin' || resto.added_by?.equals(req.user._id) || (req.user.restos || []).some((id) => id.equals(resto._id)));
    if (resto.status === 'rejected' && !own && req.method !== 'DELETE') throw httpError(404, 'Resto not found');
    req.resto = resto;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = loadResto;