const Cuisine = require('../models/Cuisine');
const Place = require('../models/Place');
const Resto = require('../models/Resto');
const { closeName } = require('./captions');
const { regionOf, metres } = require('./restoImport');

// Restos repérés dans les vidéos d'un compte : vérifier l'adresse, reconnaître ceux qu'on a déjà, publier.
const NEAR = 150; // mètres
const KINDS = ['restaurant', 'casual_eatery', 'fast_food_restaurant', 'cafe', 'coffee_shop', 'bar'];

// Le service limite le nombre de demandes par seconde : quand il dit « trop vite » (429), on attend comme il le demande. Même chose s'il a une panne passagère (5xx).
async function askAddress(url, tries = 4) {
  const res = await fetch(url, { headers: { 'User-Agent': 'trouve-ton-resto-import/1.0' }, signal: AbortSignal.timeout(20_000) });
  if ((res.status === 429 || res.status >= 500) && tries > 1) {
    await new Promise((done) => setTimeout(done, (Number(res.headers.get('retry-after')) || 5) * 1000));
    return askAddress(url, tries - 1);
  }
  if (res.status === 400) return undefined; // un texte qui n'est pas une adresse
  if (!res.ok) throw new Error(`Le service d'adresses a répondu ${res.status}`);
  return (await res.json()).features?.[0];
}

/** Position d'une adresse, par le service de l'État. `exact` : il faut le bon numéro ; `wholeArea` : le code postal peut être faux. */
async function locateAddress({ street, zip }, { exact = true, wholeArea = false } = {}) {
  // « Centre commercial X, 12 Rue Y » : on essaie aussi la partie qui commence par un numéro
  const numbered = street.match(/\d+\s*(?:bis|ter|[A-D])?,?\s+\p{L}.*$/iu)?.[0];
  for (const text of [...new Set([street, numbered].filter(Boolean))]) {
    const url = `https://data.geopf.fr/geocodage/search?${new URLSearchParams({ q: `${text} ${zip}`, ...(!wholeArea && { postcode: zip }), limit: 1 })}`;
    const hit = await askAddress(url);
    const p = hit?.properties;
    if (p && (!exact || p.type === 'housenumber') && p.score >= 0.55 && p.postcode?.startsWith(zip.slice(0, 2))) {
      return { street: p.type === 'housenumber' ? p.name : street, zip: p.postcode, city: p.city, state: regionOf(p.postcode) || p.city, coordinates: hit.geometry.coordinates };
    }
  }
  return null;
}

const around = (coordinates) => ({ geo: { $nearSphere: { $geometry: { type: 'Point', coordinates }, $maxDistance: NEAR } } });
const closest = (name, coordinates, list) => list.filter((o) => closeName(name, o.name)).sort((a, b) => metres(coordinates, a.geo.coordinates) - metres(coordinates, b.geo.coordinates))[0];

/** La fiche du site et le lieu de la base ouverte qui portent ce nom à cet endroit. */
async function knownAt(name, coordinates) {
  const [restos, places] = await Promise.all([
    Resto.find(around(coordinates)).select('name geo status verified halal_certificate halal_note spotted').limit(200).lean(),
    Place.find({ ...around(coordinates), kind: { $in: KINDS } }).select('name geo phones websites socials cuisines tags').limit(300).lean(),
  ]);
  return { known: closest(name, coordinates, restos), place: closest(name, coordinates, places) };
}

/** Ajoute le resto, ou complète la fiche qui existe déjà. Le compte qui l'a fait connaître est toujours cité. */
async function publishFind({ key, name, at, halal_note, price_range, cuisines = [], tags = [], by, url, on }) {
  const { known, place } = await knownAt(name, at.coordinates);
  const resto = known && known.status !== 'rejected' ? await Resto.findById(known._id) : new Resto({
    name, geo: { type: 'Point', coordinates: at.coordinates },
    location: { street: at.street, zip: at.zip, city: at.city, state: at.state, country: 'FR' },
    tags: (place?.tags?.length ? place.tags : tags).filter((t) => !['halal', 'végétarien', 'végan'].includes(t)),
    phone_numbers: (place?.phones || []).slice(0, 2), website: place?.websites?.[0], social_networks: place?.socials || {},
    source: { name: 'tiktok', id: key, imported_at: new Date() },
  });
  resto.set({ halal_certificate: true, halal_note, spotted: { by, url, on } });
  if (!resto.price_range && price_range) resto.price_range = price_range;
  if (!resto.cuisines.length) resto.cuisines = await Cuisine.find({ cuisine_name: { $in: place?.cuisines?.length ? place.cuisines : cuisines } }).distinct('_id');
  return resto.save();
}

module.exports = { locateAddress, knownAt, publishFind };
