const mongoose = require('mongoose');

// Une vue utile. Gardée sept jours, le temps de ne pas montrer le même resto sponsorisé plus de deux fois à la même personne.
const adViewSchema = new mongoose.Schema(
  {
    _id: String, // identifiant du jeton d'affichage : une vue ne peut être comptée qu'une fois
    campaign: { type: mongoose.Schema.Types.ObjectId, ref: 'Campaign', required: true },
    resto: { type: mongoose.Schema.Types.ObjectId, ref: 'Resto', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // absent pour un visiteur sans compte
    opened: Boolean,
    at: { type: Date, default: Date.now },
  },
  { collection: 'ad_views', versionKey: false }
);
adViewSchema.index({ user: 1, resto: 1, at: 1 });
adViewSchema.index({ at: 1 }, { expireAfterSeconds: 7 * 24 * 3600 });

module.exports = mongoose.model('AdView', adViewSchema);
