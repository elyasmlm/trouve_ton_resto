const mongoose = require('mongoose');

const str = { type: String, trim: true };

// Resto repéré dans une vidéo, mais pas assez sûr pour être publié (adresse introuvable, halal pas certain...).
// Ce n'est pas une fiche : rien n'en paraît sur le site tant que l'équipe ne l'a pas ajouté (voir services/finds.js).
const findSchema = new mongoose.Schema(
  {
    key: { ...str, required: true, unique: true }, // « tiktok:<vidéo>[:n] » : relancer l'import ne remet pas ce qui a déjà été traité
    name: { ...str, required: true, maxlength: 120 },
    street: { ...str, maxlength: 200 },
    zip: { ...str, maxlength: 20 },
    city: { ...str, maxlength: 100 },
    halal_note: { ...str, maxlength: 120 },
    price_range: str,
    cuisines: [String], // noms
    tags: [String],
    doubts: [String],
    vegan: Boolean, // la vidéo annonce une option végé
    dry: Boolean, // « sans alcool »
    by: { ...str, maxlength: 60 },
    url: { ...str, maxlength: 300 },
    on: Date, // jour de la vidéo
    status: { type: String, enum: ['pending', 'added', 'dismissed'], default: 'pending' },
    resto: { type: mongoose.Schema.Types.ObjectId, ref: 'Resto' },
  },
  { collection: 'finds', timestamps: { createdAt: 'created_at', updatedAt: false } }
);
findSchema.index({ status: 1, created_at: 1 });

module.exports = mongoose.model('Find', findSchema);
