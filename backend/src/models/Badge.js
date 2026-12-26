const mongoose = require('mongoose');

// Définition d'un succès. Le catalogue vit dans services/badges.js ; une ligne est créée au premier déblocage.
const badgeSchema = new mongoose.Schema(
  { code: { type: String, required: true, unique: true }, name: { type: String, required: true }, description: String, icon: String },
  { collection: 'badges' }
);

module.exports = mongoose.model('Badge', badgeSchema);
