const mongoose = require('mongoose');

// Code envoyé à une adresse mail pour prouver qu'elle appartient à la personne (un par compte). Jamais stocké en clair.
const mailCodeSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    mail: String, // l'adresse à confirmer : celle du compte, ou la nouvelle
    code_hash: String,
    expires_at: Date,
    attempts: { type: Number, default: 0 },
    sent_at: [Date], // envois de la dernière heure, pour les limiter
  },
  { collection: 'mail_codes', timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } }
);
mailCodeSchema.index({ updated_at: 1 }, { expireAfterSeconds: 60 * 60 * 24 });

module.exports = mongoose.model('MailCode', mailCodeSchema);
