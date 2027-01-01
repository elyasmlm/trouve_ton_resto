const mongoose = require('mongoose');
const { normalize, searchWords } = require('../services/placeMapping');

const MEAL_TYPES = ['breakfast', 'brunch', 'lunch', 'dinner', 'snack', 'late_night'];

const geoSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['Point'], default: 'Point', required: true },
    // [longitude, latitude]
    coordinates: {
      type: [Number],
      required: true,
      validate: [
        (c) => c.length === 2 && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90,
        'coordinates must be [longitude, latitude]',
      ],
    },
  },
  { _id: false }
);

const score = { type: Number, min: 0, max: 5 };
const link = { type: String, trim: true, maxlength: 300, match: [/^https?:\/\/\S+$/i, 'social links must be http(s) links'] };
const str = { type: String, trim: true };

const restoSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    location: {
      street: { ...str, required: true, maxlength: 200 },
      city: { ...str, required: true, maxlength: 100 },
      state: { ...str, required: true, maxlength: 100 },
      zip: { ...str, required: true, maxlength: 20 },
      country: { type: String, uppercase: true, trim: true, minlength: 2, maxlength: 2 },
    },
    geo: geoSchema,
    cuisines: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Cuisine' }],
    meal_types: [{ type: String, enum: MEAL_TYPES }],
    price_range: str, // '€' à '€€€€'
    add_date: { type: Date, default: Date.now, required: true },
    // Résumé dénormalisé de la collection ratings
    rating: { google_rating: score, tripadvisor_rating: score, inside_rating: score, inside_count: Number },
    criteria: mongoose.Schema.Types.Mixed, // moyennes par critère des avis du site : { food: { average, count }, ... }
    status: { type: String, default: 'active' }, // 'active', ou 'rejected' (fiche refusée par la modération : masquée du public)
    rejection_reason: { type: String, trim: true, maxlength: 300 },
    verified: { type: Boolean, default: false },
    open_hours: { type: mongoose.Schema.Types.ObjectId, ref: 'OpenHours' },
    halal_certificate: { type: Boolean, default: false },
    halal_note: { ...str, maxlength: 120 }, // ce qui ne l'est pas, ou ce qui l'est seulement : « sauf le wagyu ». La fiche dit alors « Halal en partie »
    vegan: { type: Boolean, default: false },
    vegan_likely: Boolean, // option végé déduite de la cuisine (pizzeria, indien...) : affichée « probable » tant que personne ne l'a confirmée
    pescetarian: Boolean, // option pescétarienne : du poisson, sans viande. Absent = personne n'a répondu
    pescetarian_likely: Boolean, // déduite elle aussi (resto de poisson, sushi) : « probable »
    added_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    social_networks: { facebook: link, instagram: link, twitter: link, tiktok: link, youtube: link, google_maps: link, tripadvisor: link },
    phone_numbers: [{ type: String, trim: true, maxlength: 30 }],
    website: { type: String, trim: true, maxlength: 300, match: [/^https?:\/\/\S+$/i, 'website must be an http(s) link'] },
    description: { type: String, trim: true, maxlength: 1000 },
    siret: { type: String, match: /^\d{14}$/ }, // posé quand un admin valide le rattachement d'un restaurateur (un SIRET = un resto)
    tags: [{ type: String, trim: true, maxlength: 30 }],
    search_norm: String, // nom, ville, code postal et mots-clés sans accents ni majuscules (voir plus bas)
    search_words: { type: [String], select: false }, // les mêmes mots, séparés : c'est cette liste que la recherche parcourt
    open_index: { type: mongoose.Schema.Types.Mixed, select: false }, // horaires filtrables (voir utils/openHours.js)
    // Fiche venue de données ouvertes (scripts/import-restos.js) : ses infos restent « à confirmer » tant qu'elle n'est pas vérifiée
    source: { _id: false, name: { type: String, enum: ['osm', 'overture', 'tiktok'] }, id: String, imported_at: Date },
    // Compte qui a fait connaître ce resto et dit qu'il est halal (scripts/import-captions.js) : toujours cité, avec un lien vers sa vidéo
    spotted: { _id: false, on: Date, by: { ...str, maxlength: 60 }, url: { ...str, maxlength: 300, match: /^https:\/\/www\.tiktok\.com\// } },
  },
  {
    collection: 'restos',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);
restoSchema.index({ geo: '2dsphere' });
restoSchema.index({ siret: 1 }, { unique: true, partialFilterExpression: { siret: { $type: 'string' } } }); // un SIRET = un resto

restoSchema.index({ search_words: 1 });
restoSchema.index({ cuisines: 1 });
restoSchema.index({ created_at: -1, _id: 1 });
restoSchema.index({ 'open_index.tz': 1 }); // « ouvert maintenant » ne lit que les fiches qui ont des horaires
restoSchema.index({ 'source.id': 1 }, { unique: true, partialFilterExpression: { 'source.id': { $type: 'string' } } });

// Texte utilisé par la recherche : « Café de l'Été, Paris 75001, terrasse » -> « cafe de l ete paris 75001 terrasse »
restoSchema.pre('validate', function buildSearchText() {
  this.search_norm = normalize([this.name, this.location && this.location.city, this.location && this.location.zip, ...(this.tags || [])].join(' '));
  this.search_words = searchWords(this);
});

module.exports = mongoose.model('Resto', restoSchema);
module.exports.MEAL_TYPES = MEAL_TYPES;