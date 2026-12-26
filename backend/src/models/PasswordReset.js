const mongoose = require('mongoose');

// Code de réinitialisation du mot de passe (un seul par compte). Le code n'est jamais stocké en clair.
const passwordResetSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    code_hash: String, // retiré une fois le code utilisé
    expires_at: Date,
    attempts: { type: Number, default: 0 },
    sent_at: [Date], // envois de la dernière heure, pour les limiter
  },
  { collection: 'password_resets', timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);
passwordResetSchema.index({ updated_at: 1 }, { expireAfterSeconds: 60 * 60 * 24 });

module.exports = mongoose.model('PasswordReset', passwordResetSchema);
