const mongoose = require('mongoose');

// Onglet « Questions » d'un resto : posées par les membres, ou ajoutées avec leur réponse par le restaurateur (`by_resto`).
// `official` : réponse du restaurateur rattaché à la fiche ; les membres peuvent répondre aussi, une fois chacun.
const questionSchema = new mongoose.Schema(
  {
    resto: { type: mongoose.Schema.Types.ObjectId, ref: 'Resto', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    text: { type: String, required: true, trim: true, minlength: 5, maxlength: 200 },
    by_resto: { type: Boolean, default: false },
    answers: [
      {
        user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        text: { type: String, required: true, trim: true, minlength: 2, maxlength: 600 },
        official: { type: Boolean, default: false },
        date: { type: Date, default: Date.now },
      },
    ],
  },
  { collection: 'questions', timestamps: { createdAt: 'created_at', updatedAt: false } }
);
questionSchema.index({ resto: 1, created_at: -1 });
questionSchema.index({ user: 1, created_at: -1 });
questionSchema.index({ 'answers._id': 1 });
questionSchema.index({ 'answers.user': 1 });

module.exports = mongoose.model('Question', questionSchema);
