const mongoose = require('mongoose');

// Un membre suit un resto : ses publications arrivent dans « Communauté ». `notify` : il veut aussi être prévenu.
const restoFollowSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    resto: { type: mongoose.Schema.Types.ObjectId, ref: 'Resto', required: true },
    notify: { type: Boolean, default: false },
  },
  { collection: 'resto_follows', timestamps: { createdAt: 'created_at', updatedAt: false } }
);
restoFollowSchema.index({ user: 1, resto: 1 }, { unique: true });
restoFollowSchema.index({ resto: 1, notify: 1 });

module.exports = mongoose.model('RestoFollow', restoFollowSchema);
