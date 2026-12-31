const mongoose = require('mongoose');

const TYPES = ['news', 'dish', 'offer', 'event'];

// Publication d'un resto, écrite par le restaurateur rattaché à la fiche
const postSchema = new mongoose.Schema(
  {
    resto: { type: mongoose.Schema.Types.ObjectId, ref: 'Resto', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: TYPES, required: true },
    text: { type: String, required: true, trim: true, minlength: 3, maxlength: 1000 },
    day: { type: String, match: [/^\d{4}-\d{2}-\d{2}$/, 'day must be YYYY-MM-DD'] }, // date de l'événement, ou dernier jour du bon plan
    photo: { url: String, thumb: String },
    likes: { type: Number, default: 0 },
    liked_by: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], select: false },
  },
  { collection: 'posts', timestamps: { createdAt: 'created_at', updatedAt: false } }
);
postSchema.index({ resto: 1, created_at: -1 });
postSchema.index({ created_at: -1 });
postSchema.index({ liked_by: 1 });

module.exports = mongoose.model('Post', postSchema);
module.exports.TYPES = TYPES;
