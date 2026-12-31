const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const ROLES = ['user', 'premium', 'restaurateur', 'admin'];

const { BANNERS, THEMES, FRAMES, APP_THEMES, HEX } = require('../utils/style');

const socialNetworks = new mongoose.Schema(
  {
    facebook: String,
    instagram: String,
    twitter: String,
    tiktok: String,
    youtube: String,
    google_maps: String,
    tripadvisor: String,
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, trim: true, minlength: 3, maxlength: 30 },
    mail: { type: String, required: true, unique: true, trim: true, lowercase: true },
    mail_verified: { type: Boolean, default: false }, // l'adresse a été confirmée par un code
    phone_number: String,
    address: {
      street: String,
      city: String,
      state: String,
      zip: String,
    },
    password: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, default: 'user' },
    token_version: { type: Number, default: 0 }, // augmenté pour invalider tous les jetons existants
    preferences: {
      cuisines: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Cuisine' }],
      price_ranges: [String],
      tags: [String],
    },
    learning: Boolean, // false : le fil ne retient plus rien de ce que fait la personne
    subscription: { type: mongoose.Schema.Types.ObjectId, ref: 'Subscription' },
    rank: { type: mongoose.Schema.Types.ObjectId, ref: 'Rank' },
    restos: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Resto' }],
    badges: [{ _id: false, badge: { type: mongoose.Schema.Types.ObjectId, ref: 'Badge' }, unlocked_at: Date }],
    // Page publique du membre (voir services/members.js)
    profile: {
      bio: { type: String, trim: true, maxlength: 300 },
      city: { type: String, trim: true, maxlength: 60 },
      links: { type: [{ type: String, trim: true, maxlength: 200, match: [/^https:\/\/[^\s"<>]+$/i, 'links must start with https://'] }], default: undefined },
      favorites: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Resto' }], default: undefined }, // 4 restos préférés, en tête du profil
      journal_visibility: { type: String, enum: ['public', 'friends', 'private'] },
      style: {
        avatar: { url: String, thumb: String, animated: Boolean },
        banner: { preset: { type: String, enum: BANNERS }, url: String, thumb: String },
        theme: { type: String, enum: [...THEMES.free, ...THEMES.premium] },
        color: { type: String, match: HEX }, // couleur choisie, avec le thème « perso »
        frame: { type: String, enum: FRAMES },
      },
    },
    app_theme: { type: String, enum: [...APP_THEMES.free, ...APP_THEMES.premium] }, // couleurs de toute l'appli
    showcase: [String], // codes des badges affichés à côté du pseudo
    exp_points: { type: Number, default: 0 },
    level: { type: Number, default: 1 },
    social_networks: socialNetworks,
  },
  {
    collection: 'users',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

// « Lea » et « lea » sont le même pseudo : sinon n'importe qui pourrait se faire passer pour quelqu'un d'autre
userSchema.index({ username: 1 }, { name: 'username_ci', unique: true, collation: { locale: 'fr', strength: 2 } });

userSchema.pre('save', async function hashPassword() {
  if (this.isModified('password')) {
    this.password = await bcrypt.hash(this.password, 10);
  }
});

userSchema.methods.checkPassword = function checkPassword(plain) {
  return bcrypt.compare(plain, this.password);
};

userSchema.methods.toJSON = function toJSON() {
  const obj = this.toObject();
  delete obj.password;
  delete obj.token_version;
  delete obj.__v;
  return obj;
};

module.exports = mongoose.model('User', userSchema);
module.exports.ROLES = ROLES;