const mongoose = require('mongoose');

// Ce que le fil retient d'un membre pour lui proposer de meilleurs restos. Une ligne par resto, cuisine ou mot-clé : des compteurs, pas un historique.
// Jamais vu des autres ; désactivable et effaçable depuis « Mon algorithme ».
const KINDS = ['resto', 'cuisine', 'tag', 'hidden', 'muted_cuisine', 'muted_tag', 'hidden_ad'];

const signalSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: KINDS, required: true },
    ref: { type: mongoose.Schema.Types.Mixed, required: true }, // identifiant du resto ou de la cuisine, ou le mot-clé
    opens: Number, // fiche ouverte
    contacts: Number, // itinéraire, appel, site web
    lingers: Number, // regardé un moment dans le fil
    searches: Number, // cuisine ou mot-clé cherché
    seen: Number, // montré dans le fil
    seen_at: Date,
    opened_at: Date,
    why: String, // raison affichée la dernière fois, pour mesurer ce qui marche
    at: { type: Date, required: true },
    expires_at: Date, // absent pour ce que la personne a choisi elle-même (« pas pour moi »)
  },
  { collection: 'signals', versionKey: false }
);
signalSchema.index({ user: 1, kind: 1, ref: 1 }, { unique: true });
signalSchema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('Signal', signalSchema);
