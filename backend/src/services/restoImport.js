// Transforme un lieu de données ouvertes en fiche de resto. Fonctions pures, utilisées par scripts/import-restos.js.
// Parti pris de l'appli : seuls les restos halal, ou avec une option végétarienne ou pescétarienne, sont publiés.
// Le halal n'est jamais déduit : il faut que quelqu'un l'ait écrit.
const { normalize, searchWords, fromOsmTags, cleanWebsites, cleanPhones } = require('./placeMapping');

const REGIONS = {
  'Auvergne-Rhône-Alpes': '01 03 07 15 26 38 42 43 63 69 73 74', 'Bourgogne-Franche-Comté': '21 25 39 58 70 71 89 90', Bretagne: '22 29 35 56',
  'Centre-Val de Loire': '18 28 36 37 41 45', Corse: '20', 'Grand Est': '08 10 51 52 54 55 57 67 68 88', 'Hauts-de-France': '02 59 60 62 80',
  'Île-de-France': '75 77 78 91 92 93 94 95', Normandie: '14 27 50 61 76', 'Nouvelle-Aquitaine': '16 17 19 23 24 33 40 47 64 79 86 87',
  Occitanie: '09 11 12 30 31 32 34 46 48 65 66 81 82', 'Pays de la Loire': '44 49 53 72 85', "Provence-Alpes-Côte d'Azur": '04 05 06 13 83 84',
  Guadeloupe: '971', Martinique: '972', Guyane: '973', 'La Réunion': '974', Mayotte: '976',
  'Saint-Pierre-et-Miquelon': '975', 'Saint-Barthélemy': '977 97133', 'Saint-Martin': '978 97150', 'Polynésie française': '987', 'Nouvelle-Calédonie': '988',
};
// outre-mer, l'heure n'est pas celle de Paris
const ZONES = {
  Guadeloupe: 'America/Guadeloupe', Martinique: 'America/Martinique', Guyane: 'America/Cayenne', 'La Réunion': 'Indian/Reunion', Mayotte: 'Indian/Mayotte',
  'Saint-Pierre-et-Miquelon': 'America/Miquelon', 'Saint-Barthélemy': 'America/Guadeloupe', 'Saint-Martin': 'America/Guadeloupe', 'Polynésie française': 'Pacific/Tahiti', 'Nouvelle-Calédonie': 'Pacific/Noumea',
};
const regionOf = (zip) => {
  const code = String(zip || '');
  const starts = (r) => Math.max(0, ...REGIONS[r].split(' ').filter((d) => code.startsWith(d)).map((d) => d.length));
  return Object.keys(REGIONS).filter(starts).sort((a, b) => starts(b) - starts(a))[0] || null; // le plus précis : 97150 est à Saint-Martin, pas en Guadeloupe
};

// Chez les voisins, Overture ne donne qu'un code (« BE-WAL », « CH-VD », parfois sans le pays)
const ABROAD = {
  BE: { WAL: 'Wallonie', VLG: 'Flandre', BRU: 'Bruxelles' },
  CH: {
    AG: 'Argovie', AI: 'Appenzell Rhodes-Intérieures', AR: 'Appenzell Rhodes-Extérieures', BE: 'Berne', BL: 'Bâle-Campagne', BS: 'Bâle-Ville', FR: 'Fribourg', GE: 'Genève', GL: 'Glaris',
    GR: 'Grisons', JU: 'Jura', LU: 'Lucerne', NE: 'Neuchâtel', NW: 'Nidwald', OW: 'Obwald', SG: 'Saint-Gall', SH: 'Schaffhouse', SO: 'Soleure', SZ: 'Schwytz', TG: 'Thurgovie', TI: 'Tessin', UR: 'Uri',
    VD: 'Vaud', VS: 'Valais', ZG: 'Zoug', ZH: 'Zurich',
  },
};
const regionAbroad = (country, code) => ABROAD[country]?.[String(code || '').toUpperCase().replace(`${country}-`, '')] || null;

// « RUE DU CHÂTEAU, DOUR » -> « Rue du Château, Dour »
const LOWER = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'et', 'en', 'sur', 'sous', 'aux', 'au', 'lès']);
const calm = (s) => {
  if (!s || s !== s.toUpperCase() || !/\p{L}{3}/u.test(s)) return s;
  return s.toLowerCase().replace(/\p{L}+/gu, (w, at) => (at && LOWER.has(w) ? w : w[0].toUpperCase() + w.slice(1)));
};

const FOOD_KINDS = new Set(['restaurant', 'casual_eatery', 'fast_food_restaurant', 'cafe', 'coffee_shop']);
// Cuisines où une option végé est presque toujours à la carte. Mesuré le 01/01/2027 sur les restos français d'OpenStreetMap
// dont le régime est renseigné : 94 à 99 % de « oui » (pizzeria 96, italien 95, indien 98, libanais 99, crêperie 94, marocain 94, poke 97, salades 95).
// Les autres sont en dessous (burger 87, sushi 88, thaï 89, kebab 79, français 80) : on ne les devine pas.
const LIKELY_OSM = ['pizza', 'italian', 'italian_pizza', 'pasta', 'crepe', 'indian', 'lebanese', 'moroccan', 'poke', 'salad', 'falafel'];
const LIKELY_PLACE = new Set(['pizza_restaurant', 'italian_restaurant', 'pancake_house', 'indian_restaurant', 'lebanese_restaurant', 'moroccan_restaurant', 'poke_restaurant', 'salad_bar', 'falafel_restaurant']);
const LIKELY_NAME = /(^| )(pizza|pizzas|pizzeria|creperie|falafel|falafels)( |$)/;
// Un resto de poisson ou de sushi sert du poisson sans viande : c'est sa définition. L'option pescétarienne reste dite « probable » tant que personne ne l'a confirmée.
const FISH_OSM = ['fish', 'seafood', 'fish_and_chips', 'sushi', 'oyster', 'oysters'];
const FISH_PLACE = new Set(['seafood_restaurant', 'fish_restaurant', 'fish_and_chips_restaurant', 'sushi_restaurant']);
const osmCuisines = (t) => String(t.cuisine || '').toLowerCase().split(/[;,]/).map((c) => c.trim().replace(/ /g, '_'));

const clean = (s, max) => {
  const text = String(s || '').replace(/\s+/g, ' ').trim();
  return text && text.length <= max ? text : null;
};

// Une fiche n'est publiée que si on sait où elle est, comment elle s'appelle et ce qu'on peut y manger
function build({ source, name, street, zip, city, state, country, lng, lat, halal, vegan, likely, pescetarian, fish, cuisines, tags, phones, websites, socials, hours }) {
  const title = clean(name, 120);
  const region = state || ((country || 'FR') === 'FR' && regionOf(zip)) || calm(city);
  if (!title || !clean(street, 200) || !clean(zip, 12) || !clean(city, 100) || !(halal || vegan || likely || pescetarian || fish)) return null;
  const resto = {
    name: title,
    location: { street: calm(clean(street, 200)), zip: clean(zip, 12), city: calm(clean(city, 100)), state: region, country: country || 'FR' },
    geo: { type: 'Point', coordinates: [lng, lat] },
    cuisines: cuisines || [], // noms, remplacés par leurs identifiants au moment d'enregistrer
    tags: [...new Set(tags || [])].filter((t) => !['halal', 'végétarien', 'végan'].includes(t)).slice(0, 12), // déjà dits par le régime
    halal_certificate: Boolean(halal),
    vegan: Boolean(vegan || likely),
    ...(!vegan && likely && { vegan_likely: true }),
    ...((pescetarian || fish) && { pescetarian: true }),
    ...(!pescetarian && fish && { pescetarian_likely: true }),
    phone_numbers: cleanPhones(phones).slice(0, 2),
    website: cleanWebsites(websites)[0],
    social_networks: socials || {},
    source,
  };
  return { ...resto, search_words: searchWords(resto), search_norm: normalize([resto.name, resto.location.city, resto.location.zip, ...resto.tags].join(' ')), hours: hours ? { ...hours, timezone: ZONES[region] || hours.timezone } : null };
}

/** @param element  élément Overpass ; @param address  adresse trouvée à partir de la position (peut manquer) */
function fromOsm(element, address) {
  const t = element.tags || {};
  const lat = element.lat ?? element.center?.lat;
  const lng = element.lon ?? element.center?.lon;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || t['disused:amenity'] || t.opening_hours === 'closed') return null;
  const info = fromOsmTags(t, 'FR');
  // quelqu'un a répondu pour ce resto (oui, non, peu) : on ne devine plus rien
  const likely = !t['diet:vegetarian'] && !t['diet:vegan'] && osmCuisines(t).some((c) => LIKELY_OSM.includes(c));
  const fish = !t['diet:pescetarian'] && osmCuisines(t).some((c) => FISH_OSM.includes(c));
  const own = t['addr:street'] && [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
  return build({
    source: { name: 'osm', id: `osm:${element.type}/${element.id}` },
    name: t.name,
    street: own || address?.street,
    zip: t['addr:postcode'] || address?.zip,
    city: t['addr:city'] || address?.city,
    lng, lat, ...info, likely, fish, pescetarian: /^(yes|only)$/.test(t['diet:pescetarian'] || ''),
  });
}

function fromPlace(p) {
  if (!FOOD_KINDS.has(p.kind) || (p.confidence ?? 0) < 0.7) return null;
  // pour une option seulement probable, il faut au moins un lieu sûr et joignable
  const safe = (p.confidence ?? 0) >= 0.8 && Boolean(p.phones?.length || p.websites?.length);
  const likely = safe && (LIKELY_PLACE.has(p.category) || LIKELY_NAME.test(p.name_norm));
  return build({
    source: { name: 'overture', id: `overture:${p._id}` },
    name: p.name, street: p.street, zip: p.zip, city: p.city, state: regionAbroad(p.country, p.region), country: p.country,
    lng: p.geo.coordinates[0], lat: p.geo.coordinates[1],
    // « halal » écrit dans le nom du resto compte aussi
    halal: p.halal || /(^| )halal( |$)/.test(p.name_norm), vegan: p.vegan, likely, fish: safe && FISH_PLACE.has(p.category),
    cuisines: p.cuisines, tags: p.tags, phones: p.phones, websites: p.websites, socials: p.socials,
  });
}

const metres = ([lng1, lat1], [lng2, lat2]) => {
  const x = (lng2 - lng1) * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  return Math.hypot(x, lat2 - lat1) * 111_320;
};
const sameName = (a, b) => {
  const [x, y] = [normalize(a), normalize(b)];
  return x === y || (Math.min(x.length, y.length) >= 5 && (x.includes(y) || y.includes(x)));
};

// « Pizzeria Chez Roma » et « Roma Pizza » : le même resto, une fois retirés les mots que tout le monde emploie
const COMMON = new Set('le la les l du de des d au aux a chez et restaurant resto restaurants snack pizzeria pizza pizzas creperie cafe bar brasserie bistrot bistro grill burger kebab traiteur sarl'.split(' '));
const core = (name) => normalize(name).split(' ').filter((w) => !COMMON.has(w)).sort().join(' ');
const phoneKey = (r) => (r.phone_numbers || []).map((p) => p.replace(/\D/g, '').slice(-9)).filter((p) => p.length === 9);

function sameResto(a, b) {
  const far = metres(a.geo.coordinates, b.geo.coordinates);
  if (far < 120 && sameName(a.name, b.name)) return true;
  if (far < 60 && core(a.name).length >= 4 && core(a.name) === core(b.name)) return true;
  return far < 200 && phoneKey(a).some((p) => phoneKey(b).includes(p));
}

/** Retrouve vite un resto déjà connu au même endroit, sans comparer chacun à tous les autres. Même téléphone et même code postal : c'est lui, même si sa position est mal placée. */
function createFinder(restos = []) {
  const grid = new Map();
  const phones = new Map();
  const calls = (r) => (r.location?.zip ? phoneKey(r).map((p) => `${p} ${r.location.zip}`) : []);
  const cell = ({ geo: { coordinates: [lng, lat] } }) => [Math.floor(lng * 350), Math.floor(lat * 500)]; // plus de 200 m de côté en France
  const add = (r) => {
    const key = cell(r).join();
    if (grid.has(key)) grid.get(key).push(r);
    else grid.set(key, [r]);
    for (const call of calls(r)) if (!phones.has(call)) phones.set(call, r);
  };
  restos.forEach(add);
  const find = (r) => {
    const called = calls(r).find((call) => phones.has(call));
    if (called) return phones.get(called);
    const [x, y] = cell(r);
    for (let i = x - 1; i <= x + 1; i += 1) for (let j = y - 1; j <= y + 1; j += 1) {
      const twin = (grid.get(`${i},${j}`) || []).find((o) => sameResto(o, r));
      if (twin) return twin;
    }
    return null;
  };
  return { add, find };
}

/** Garde une seule fiche par lieu. Les premières de la liste l'emportent et sont complétées par les suivantes. */
function mergeDuplicates(restos) {
  const known = createFinder();
  const kept = [];
  for (const r of restos) {
    const twin = known.find(r);
    if (!twin) {
      kept.push(r);
      known.add(r);
      continue;
    }
    twin.halal_certificate ||= r.halal_certificate;
    for (const option of ['vegan', 'pescetarian']) {
      if (!r[option]) continue;
      if (!r[`${option}_likely`]) delete twin[`${option}_likely`]; // confirmé par l'autre source
      else if (!twin[option]) twin[`${option}_likely`] = true;
      twin[option] = true;
    }
    twin.website ||= r.website;
    twin.hours ||= r.hours;
    if (!twin.phone_numbers.length) twin.phone_numbers = r.phone_numbers;
    if (!twin.cuisines.length) twin.cuisines = r.cuisines;
    twin.social_networks = { ...r.social_networks, ...twin.social_networks };
  }
  return kept;
}

/** Retire d'une fiche ce qui n'était que supposé. Renvoie null s'il ne reste plus rien à y manger. */
function withoutGuess(r, option) {
  if (!r[`${option}_likely`]) return r;
  const { [`${option}_likely`]: guess, ...rest } = { ...r, [option]: false };
  return rest.halal_certificate || rest.vegan || rest.pescetarian ? rest : null;
}

/** Restos dont OpenStreetMap dit qu'ils n'ont pas (ou presque pas) cette option : aucune autre source ne doit la supposer. */
const deniedByOsm = (elements, diet = 'vegetarian') =>
  elements
    .filter((e) => /^(no|limited)$/.test(e.tags?.[`diet:${diet}`] || '') && e.tags.name && Number.isFinite(e.lat ?? e.center?.lat))
    .map((e) => ({ name: e.tags.name, phone_numbers: cleanPhones([e.tags.phone || e.tags['contact:phone']]), geo: { coordinates: [e.lon ?? e.center.lon, e.lat ?? e.center.lat] } }));

module.exports = { fromOsm, fromPlace, mergeDuplicates, createFinder, deniedByOsm, withoutGuess, LIKELY_OSM, LIKELY_PLACE, LIKELY_NAME, FISH_OSM, FISH_PLACE, ZONES, regionAbroad, regionOf, sameName, metres };
