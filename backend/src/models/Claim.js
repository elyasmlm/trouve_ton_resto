const mongoose = require('mongoose');

// Demande d'un restaurateur pour être rattaché à un resto existant ; un admin l'accepte ou la refuse (voir routes/admin.js)
const claimSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    resto: { type: mongoose.Schema.Types.ObjectId, ref: 'Resto', required: true },
    siret: { type: String, required: true, match: /^\d{14}$/ },
    company_name: { type: String, required: true, trim: true, maxlength: 120 },
    checks: mongoose.Schema.Types.Mixed, // résultat de la comparaison avec la base Sirene (voir services/sirene.js)
    // Preuve de contrôle d'un contact du resto : un code envoyé par e-mail ou SMS a été saisi (voir services/challenges.js)
    proof: {
      challenge: { type: mongoose.Schema.Types.ObjectId, ref: 'Challenge' },
      channel: { type: String, enum: ['email', 'sms'] },
      masked: String,
      source: { type: String, enum: ['known', 'typed', 'admin'] },
      same_domain: Boolean, // e-mail : même domaine que le site web du resto
      verified_at: Date,
    },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    rejection_reason: { type: String, trim: true, maxlength: 300 },
    resolved_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    resolved_at: Date,
  },
  { collection: 'claims', timestamps: { createdAt: 'created_at', updatedAt: false } }
);
claimSchema.index({ user: 1, resto: 1 }, { unique: true }); // une seule demande par personne et par resto
claimSchema.index({ status: 1, created_at: 1 });

module.exports = mongoose.model('Claim', claimSchema);
