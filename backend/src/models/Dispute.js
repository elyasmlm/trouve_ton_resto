const mongoose = require('mongoose');

const ref = (model) => ({ type: mongoose.Schema.Types.ObjectId, ref: model });

// Litige : un restaurateur affirme qu'un resto rattaché à un autre compte est en réalité le sien (usurpation).
// Un admin saisit lui-même un contact fiable du restaurant, y envoie un code, et départage les deux parties (voir routes/disputes.js).
const disputeSchema = new mongoose.Schema(
  {
    resto: { ...ref('Resto'), required: true },
    challenger: { ...ref('User'), required: true }, // celui qui signale l'usurpation
    against: [ref('User')], // les comptes rattachés au resto au moment du signalement
    siret: { type: String, required: true, match: /^\d{14}$/ },
    company_name: { type: String, required: true, trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, minlength: 10, maxlength: 1000 },
    checks: mongoose.Schema.Types.Mixed, // comparaison du SIRET du signalant avec la base Sirene
    same_siret_as_resto: Boolean, // son SIRET est celui déjà enregistré sur la fiche
    status: { type: String, enum: ['open', 'verifying', 'verified', 'resolved'], default: 'open' },
    challenge: ref('Challenge'), // le code envoyé par l'admin au contact du restaurant
    verified_by: ref('User'),
    verified_role: { type: String, enum: ['challenger', 'owner'] },
    outcome: { type: String, enum: ['transfer', 'keep'] },
    note: { type: String, trim: true, maxlength: 300 },
    resolved_by: ref('User'),
    resolved_at: Date,
  },
  { collection: 'disputes', timestamps: { createdAt: 'created_at', updatedAt: false } }
);
disputeSchema.index({ status: 1, created_at: 1 });
disputeSchema.index({ challenger: 1, resto: 1 });
disputeSchema.index({ against: 1 });

module.exports = mongoose.model('Dispute', disputeSchema);
