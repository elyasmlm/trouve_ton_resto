const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // absent : message de l'appli (« C'est décidé... »)
    text: { type: String, required: true, trim: true, minlength: 1, maxlength: 1000 },
  },
  { collection: 'messages', timestamps: { createdAt: 'created_at', updatedAt: false } }
);
messageSchema.index({ group: 1, _id: -1 });
messageSchema.index({ user: 1 });

module.exports = mongoose.model('Message', messageSchema);
