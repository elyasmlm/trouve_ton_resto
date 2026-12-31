const mongoose = require('mongoose');

// Journal : une ligne par repas. Contrairement à un avis (un seul par resto, public), on peut noter chaque passage.
const visitSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    resto: { type: mongoose.Schema.Types.ObjectId, ref: 'Resto', required: true },
    day: { type: String, required: true, match: [/^\d{4}-\d{2}-\d{2}$/, 'day must be YYYY-MM-DD'] },
    rating: { type: Number, min: 1, max: 5, validate: [(v) => v == null || (v * 2) % 1 === 0, 'rating must be a multiple of 0.5'] },
    note: { type: String, trim: true, maxlength: 1000 },
    with: [{ type: String, trim: true, maxlength: 40 }], // avec qui : visible de l'auteur seulement
    again: Boolean, // « j'y retourne »
  },
  { collection: 'visits', timestamps: { createdAt: 'created_at', updatedAt: false } }
);
visitSchema.index({ user: 1, day: -1, _id: -1 });
visitSchema.index({ resto: 1 });

module.exports = mongoose.model('Visit', visitSchema);
