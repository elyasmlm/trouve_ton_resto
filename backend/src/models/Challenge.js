const mongoose = require('mongoose');

// Vérification par code envoyé à un contact (e-mail ou téléphone) : sert à prouver qu'on contrôle le contact d'un restaurant.
// Le code n'est jamais stocké en clair ; le contact complet non plus n'est montré qu'aux admins (voir services/challenges.js).
const challengeSchema = new mongoose.Schema(
  {
    purpose: { type: String, enum: ['claim', 'dispute'], required: true },
    ref: { type: mongoose.Schema.Types.ObjectId, required: true }, // la demande de rattachement ou le litige concerné
    resto: { type: mongoose.Schema.Types.ObjectId, ref: 'Resto', required: true },
    channel: { type: String, enum: ['email', 'sms'], required: true },
    target: { type: String, required: true }, // adresse e-mail ou numéro au format international
    source: { type: String, enum: ['known', 'typed', 'admin'], required: true }, // connu de l'appli, saisi par le demandeur, saisi par un admin
    code_hash: { type: String, required: true, select: false },
    expires_at: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    status: { type: String, enum: ['pending', 'verified', 'failed'], default: 'pending' },
    verified_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    verified_at: Date,
    created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { collection: 'challenges', timestamps: { createdAt: 'created_at', updatedAt: false } }
);
challengeSchema.index({ purpose: 1, ref: 1, created_at: -1 });
// limites d'envoi (voir services/challenges.js)
challengeSchema.index({ target: 1, created_at: -1 });
challengeSchema.index({ created_by: 1, created_at: -1 });
challengeSchema.index({ created_at: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 }); // les codes et contacts ne sont gardés que 30 jours

module.exports = mongoose.model('Challenge', challengeSchema);
