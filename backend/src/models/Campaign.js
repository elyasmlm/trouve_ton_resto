const mongoose = require('mongoose');

const STATUSES = ['pending', 'active', 'paused', 'ended', 'rejected'];
const PACKS = [500, 1500, 5000]; // vues utiles

// Mise en avant d'un resto, demandée par son restaurateur et lancée par notre équipe. Elle s'arrête quand toutes les vues sont consommées.
const campaignSchema = new mongoose.Schema(
  {
    resto: { type: mongoose.Schema.Types.ObjectId, ref: 'Resto', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    views: { type: Number, enum: PACKS, required: true }, // vues utiles commandées
    used: { type: Number, default: 0 },
    opens: { type: Number, default: 0 },
    status: { type: String, enum: STATUSES, default: 'pending' },
    reason: { type: String, trim: true, maxlength: 300 }, // si elle est refusée
    started_at: Date,
    ended_at: Date,
  },
  { collection: 'campaigns', timestamps: { createdAt: 'created_at', updatedAt: false }, versionKey: false }
);
campaignSchema.index({ status: 1, created_at: 1 });
campaignSchema.index({ user: 1 });
// une seule mise en avant à la fois par resto
campaignSchema.index({ resto: 1 }, { unique: true, partialFilterExpression: { status: { $in: ['pending', 'active', 'paused'] } } });

module.exports = mongoose.model('Campaign', campaignSchema);
module.exports.PACKS = PACKS;
