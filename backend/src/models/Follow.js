const mongoose = require('mongoose');

// Un membre en suit un autre. Deux membres qui se suivent mutuellement sont « amis » (voir services/members.js).
const followSchema = new mongoose.Schema(
  {
    follower: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    member: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { collection: 'follows', timestamps: { createdAt: 'created_at', updatedAt: false } }
);
followSchema.index({ follower: 1, member: 1 }, { unique: true });
followSchema.index({ member: 1 });

module.exports = mongoose.model('Follow', followSchema);
