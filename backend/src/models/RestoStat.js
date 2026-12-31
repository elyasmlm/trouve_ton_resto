const mongoose = require('mongoose');

// Fréquentation d'une fiche : des totaux par jour, sans aucune information sur les visiteurs
const restoStatSchema = new mongoose.Schema(
  {
    resto: { type: mongoose.Schema.Types.ObjectId, ref: 'Resto', required: true },
    day: { type: String, required: true }, // AAAA-MM-JJ, heure de Paris
    views: { type: Number, default: 0 },
    phone: { type: Number, default: 0 },
    website: { type: Number, default: 0 },
    directions: { type: Number, default: 0 },
    saves: { type: Number, default: 0 }, // ajouts à une liste, pour les tendances
  },
  { collection: 'resto_stats' }
);
restoStatSchema.index({ resto: 1, day: 1 }, { unique: true });
restoStatSchema.index({ day: 1 });

module.exports = mongoose.model('RestoStat', restoStatSchema);
