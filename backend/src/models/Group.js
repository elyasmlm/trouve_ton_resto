const mongoose = require('mongoose');

const user = { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true };

// Groupe de graille : des membres qui décident ensemble où manger. Tout y est privé.
const groupSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 40 },
    owner: user,
    members: [{ _id: false, user, joined_at: { type: Date, default: Date.now }, read_at: { type: Date, default: Date.now } }], // read_at : pour compter les messages non lus
    invite_code: { type: String, required: true }, // lien d'invitation, renouvelable
  },
  { collection: 'groups', timestamps: { createdAt: 'created_at', updatedAt: false } }
);
groupSchema.index({ 'members.user': 1 });
groupSchema.index({ invite_code: 1 }, { unique: true });

module.exports = mongoose.model('Group', groupSchema);
