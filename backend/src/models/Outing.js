const mongoose = require('mongoose');

const ref = (model) => ({ type: mongoose.Schema.Types.ObjectId, ref: model });
const VOTES = ['yes', 'maybe', 'no'];

// Une sortie à décider : les membres du groupe proposent des restos et votent, puis on tranche
const outingSchema = new mongoose.Schema(
  {
    group: { ...ref('Group'), required: true },
    by: { ...ref('User'), required: true },
    title: { type: String, trim: true, maxlength: 60 },
    when: Date, // facultatif : sert aussi à dire quels restos seront ouverts
    status: { type: String, enum: ['open', 'decided'], default: 'open' },
    choices: [
      {
        resto: { ...ref('Resto'), required: true },
        by: ref('User'),
        votes: { type: Map, of: { type: String, enum: VOTES }, default: {} }, // identifiant du membre -> vote
      },
    ],
    winner: ref('Resto'),
    drawn: Boolean, // départagé au hasard entre ex æquo
    decided_at: Date,
  },
  { collection: 'outings', timestamps: { createdAt: 'created_at', updatedAt: false } }
);
outingSchema.index({ group: 1, status: 1, created_at: -1 });

module.exports = mongoose.model('Outing', outingSchema);
module.exports.VOTES = VOTES;
