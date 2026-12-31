const mongoose = require('mongoose');

// Ce qui est cherché, pour les tendances : des totaux par jour, sans rien sur les personnes ni sur le texte tapé
const searchStatSchema = new mongoose.Schema(
  {
    day: { type: String, required: true }, // AAAA-MM-JJ, heure de Paris
    kind: { type: String, enum: ['cuisine', 'tag'], required: true },
    ref: { type: mongoose.Schema.Types.Mixed, required: true },
    count: { type: Number, default: 0 },
    expires_at: Date,
  },
  { collection: 'search_stats', versionKey: false }
);
searchStatSchema.index({ day: 1, kind: 1, ref: 1 }, { unique: true });
searchStatSchema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('SearchStat', searchStatSchema);
