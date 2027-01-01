const mongoose = require('mongoose');

const ref = (model) => ({ type: mongoose.Schema.Types.ObjectId, ref: model });

// Correction d'une fiche proposée par un membre. Rien ne change sur la fiche tant qu'elle n'est pas acceptée (voir services/suggestions.js).
const suggestionSchema = new mongoose.Schema(
  {
    resto: { ...ref('Resto'), required: true },
    user: { ...ref('User'), required: true },
    changes: { type: mongoose.Schema.Types.Mixed, required: true }, // { price_range: { from: '€', to: '€€' }, ... }
    geo: { lat: Number, lng: Number }, // position de la nouvelle adresse, si elle a été retrouvée
    note: { type: String, trim: true, maxlength: 500 }, // comment la personne le sait
    diet: { type: Boolean, default: false }, // touche au régime (halal / végé / pescétarien) : jamais décidé par le restaurateur lui-même
    status: { type: String, enum: ['pending', 'accepted', 'rejected'], default: 'pending' },
    applied: [String], // champs réellement acceptés
    reason: { type: String, trim: true, maxlength: 300 },
    resolved_by: ref('User'),
    resolved_at: Date,
  },
  { collection: 'suggestions', minimize: false, timestamps: { createdAt: 'created_at', updatedAt: false } }
);
suggestionSchema.index({ user: 1, resto: 1 }, { unique: true, partialFilterExpression: { status: 'pending' } }); // une seule en attente par personne et par resto
suggestionSchema.index({ status: 1, created_at: 1 });
suggestionSchema.index({ resto: 1, status: 1 });

module.exports = mongoose.model('Suggestion', suggestionSchema);
