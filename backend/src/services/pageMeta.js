const mongoose = require('mongoose');
const Cuisine = require('../models/Cuisine');
const List = require('../models/List');
const Photo = require('../models/Photo');
const Rating = require('../models/Rating');
const Resto = require('../models/Resto');
const User = require('../models/User');

// Titre, description et image d'une page, pour les moteurs de recherche et les aperçus de liens (WhatsApp, Instagram, Discord...).
// Ces robots n'exécutent pas le site : tout doit être dans la première réponse (voir routes/pages.js).
const SITE = 'Trouve Ton Resto';
const DEFAULT = { title: `${SITE} : des restos halal, végé ou pescétariens, près de toi`, description: 'Dis ton envie, trouve ton resto : halal, avec option végé ou pescétarienne, ouvert maintenant, à ton budget, autour de toi.' };

const PUBLIC = {
  '/': {},
  '/recherche': { title: 'Recherche et carte', description: 'Cherche comme tu parles : « burger halal pas cher ouvert ce soir ». En liste ou sur la carte.' },
  '/communaute': { title: 'La vie des restos', description: 'Nouveaux plats, bons plans et événements, racontés par les restos eux-mêmes.' },
  '/inscription': { title: 'Inscription' },
  '/connexion': { title: 'Connexion' },
  '/mentions-legales': { title: 'Mentions légales' },
  '/confidentialite': { title: 'Confidentialité' },
  '/conditions': { title: 'Conditions d’utilisation' },
};

const fmt = (n) => n.toFixed(1).replace('.', ',');
const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

async function restoMeta(id) {
  const resto = mongoose.isValidObjectId(id) && (await Resto.findOne({ _id: id, status: { $ne: 'rejected' } }).lean());
  if (!resto) return null;
  const [cuisines, photo, inside] = await Promise.all([
    Cuisine.find({ _id: { $in: resto.cuisines || [] } }).distinct('cuisine_name'),
    Photo.findOne({ resto: resto._id, url: /^\/uploads\// }).sort({ created_at: -1 }).lean(),
    Rating.findOne({ resto: resto._id, source: 'inside' }).lean(),
  ]);
  const { street, zip, city, state, country } = resto.location;
  const unsure = (resto.source?.name || resto.spotted) && !resto.verified ? ' (à confirmer)' : '';
  const diet = resto.halal_certificate ? `Halal${resto.halal_note ? ' en partie' : ''}${unsure}` : `Option ${resto.vegan ? 'végé' : 'pescétarienne'}${unsure}`;
  const facts = [cuisines.join(', '), resto.price_range, diet, inside && `★ ${fmt(inside.value)}/5 (${inside.total_reviews} avis)`, `${street}, ${zip} ${city}`].filter(Boolean).join(' · ');
  return {
    title: `${resto.name}, ${city}`,
    description: cut(resto.description ? `${facts}. ${resto.description}` : facts, 250),
    image: photo?.url,
    // données structurées : nom, adresse, note... affichables directement par les moteurs de recherche
    data: {
      '@context': 'https://schema.org',
      '@type': 'Restaurant',
      name: resto.name,
      address: { '@type': 'PostalAddress', streetAddress: street, postalCode: zip, addressLocality: city, addressRegion: state, addressCountry: country || 'FR' },
      ...(resto.geo && { geo: { '@type': 'GeoCoordinates', longitude: resto.geo.coordinates[0], latitude: resto.geo.coordinates[1] } }),
      ...(cuisines.length && { servesCuisine: cuisines }),
      ...(resto.price_range && { priceRange: resto.price_range }),
      ...(resto.phone_numbers?.[0] && { telephone: resto.phone_numbers[0] }),
      ...(inside && { aggregateRating: { '@type': 'AggregateRating', ratingValue: inside.value, reviewCount: inside.total_reviews, bestRating: 5 } }),
    },
  };
}

// Une liste privée ne laisse rien paraître : ni son nom, ni même son existence
async function listMeta(id) {
  const list = mongoose.isValidObjectId(id) && (await List.findOne({ _id: id, is_public: true }).populate('user', 'username').lean());
  if (!list) return null;
  const names = await Resto.find({ _id: { $in: list.restos.slice(0, 4) } }).distinct('name');
  const n = list.restos.length;
  return { title: `${list.name}, une liste de ${list.user?.username || 'membre'}`, description: cut(`${n} resto${n > 1 ? 's' : ''}${names.length ? ` : ${names.join(', ')}${n > names.length ? '…' : ''}` : ''}`, 250) };
}

// Un profil a un aperçu de lien, mais reste hors des moteurs de recherche : c'est une personne
async function memberMeta(username) {
  const user = await User.findOne({ username }).select('username profile.bio').lean();
  if (!user) return { ...DEFAULT, status: 404, index: false };
  return { title: `${user.username} | ${SITE}`, description: cut(user.profile?.bio || `Les restos préférés et les avis de ${user.username}.`, 250), status: 200, index: false };
}

/** @returns {{ status, title, description, image?, data?, index: boolean }} */
async function pageMeta(path) {
  const clean = path.replace(/\/+$/, '') || '/';
  const [, kind, id, more] = clean.split('/');
  if ((kind === 'restos' || kind === 'listes') && id && !more) {
    const found = kind === 'restos' ? await restoMeta(id) : await listMeta(id);
    // une liste privée peut être ouverte par son propriétaire : la page se charge normalement, sans rien dire aux robots
    if (!found) return { ...DEFAULT, status: kind === 'restos' ? 404 : 200, index: false };
    return { ...found, title: `${found.title} | ${SITE}`, status: 200, index: true };
  }
  if (kind === 'membres' && id && !more) {
    try {
      return await memberMeta(decodeURIComponent(id));
    } catch {
      return { ...DEFAULT, status: 404, index: false }; // adresse mal formée
    }
  }
  const page = PUBLIC[clean];
  if (!page) return { ...DEFAULT, status: 200, index: false }; // pages du compte
  return { ...DEFAULT, ...page, title: page.title ? `${page.title} | ${SITE}` : DEFAULT.title, status: 200, index: true };
}

module.exports = { pageMeta, SITE };
