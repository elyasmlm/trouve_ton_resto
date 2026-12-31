// Transforme un lieu de données ouvertes en fiche de resto. Fonctions pures, utilisées par scripts/import-restos.js.
// Parti pris de l'appli : seuls les restos halal ou avec une option végétarienne sont publiés.
const { normalize, searchWords, fromOsmTags, cleanWebsites, cleanPhones } = require('./placeMapping');

const REGIONS = {
  'Auvergne-Rhône-Alpes': '01 03 07 15 26 38 42 43 63 69 73 74', 'Bourgogne-Franche-Comté': '21 25 39 58 70 71 89 90', Bretagne: '22 29 35 56',
  'Centre-Val de Loire': '18 28 36 37 41 45', Corse: '20', 'Grand Est': '08 10 51 52 54 55 57 67 68 88', 'Hauts-de-France': '02 59 60 62 80',
  'Île-de-France': '75 77 78 91 92 93 94 95', Normandie: '14 27 50 61 76', 'Nouvelle-Aquitaine': '16 17 19 23 24 33 40 47 64 79 86 87',
  Occitanie: '09 11 12 30 31 32 34 46 48 65 66 81 82', 'Pays de la Loire': '44 49 53 72 85', "Provence-Alpes-Côte d'Azur": '04 05 06 13 83 84',
  Guadeloupe: '971', Martinique: '972', Guyane: '973', 'La Réunion': '974', Mayotte: '976',
};
const regionOf = (zip) => {
  const code = String(zip || '');
  return Object.keys(REGIONS).find((r) => REGIONS[r].split(' ').some((d) => code.startsWith(d))) || null;
};

const FOOD_KINDS = new Set(['restaurant', 'casual_eatery', 'fast_food_restaurant', 'cafe', 'coffee_shop']);
const clean = (s, max) => {
  const text = String(s || '').replace(/\s+/g, ' ').trim();
  return text && text.length <= max ? text : null;
};

// Une fiche n'est publiée que si on sait où elle est, comment elle s'appelle et ce qu'on peut y manger
function build({ source, name, street, zip, city, state, country, lng, lat, halal, vegan, cuisines, tags, phones, websites, socials, hours }) {
  const title = clean(name, 120);
  const region = state || regionOf(zip) || city;
  if (!title || !clean(street, 200) || !clean(zip, 12) || !clean(city, 100) || (!halal && !vegan)) return null;
  const resto = {
    name: title,
    location: { street: clean(street, 200), zip: clean(zip, 12), city: clean(city, 100), state: region, country: country || 'FR' },
    geo: { type: 'Point', coordinates: [lng, lat] },
    cuisines: cuisines || [], // noms, remplacés par leurs identifiants au moment d'enregistrer
    tags: [...new Set(tags || [])].filter((t) => !['halal', 'végétarien', 'végan'].includes(t)).slice(0, 12), // déjà dits par le régime
    halal_certificate: Boolean(halal),
    vegan: Boolean(vegan),
    phone_numbers: cleanPhones(phones).slice(0, 2),
    website: cleanWebsites(websites)[0],
    social_networks: socials || {},
    source,
  };
  return { ...resto, search_words: searchWords(resto), search_norm: normalize([resto.name, resto.location.city, resto.location.zip, ...resto.tags].join(' ')), hours: hours || null };
}

/** @param element  élément Overpass ; @param address  adresse trouvée à partir de la position (peut manquer) */
function fromOsm(element, address) {
  const t = element.tags || {};
  const lat = element.lat ?? element.center?.lat;
  const lng = element.lon ?? element.center?.lon;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || t['disused:amenity'] || t.opening_hours === 'closed') return null;
  const info = fromOsmTags(t, 'FR');
  const own = t['addr:street'] && [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
  return build({
    source: { name: 'osm', id: `osm:${element.type}/${element.id}` },
    name: t.name,
    street: own || address?.street,
    zip: t['addr:postcode'] || address?.zip,
    city: t['addr:city'] || address?.city,
    lng, lat, ...info, vegan: info.vegan,
  });
}

function fromPlace(p) {
  if (!FOOD_KINDS.has(p.kind) || (p.confidence ?? 0) < 0.7) return null;
  return build({
    source: { name: 'overture', id: `overture:${p._id}` },
    name: p.name, street: p.street, zip: p.zip, city: p.city, state: p.country === 'FR' ? null : p.region, country: p.country,
    lng: p.geo.coordinates[0], lat: p.geo.coordinates[1],
    // « halal » écrit dans le nom du resto compte aussi
    halal: p.halal || /(^| )halal( |$)/.test(p.name_norm), vegan: p.vegan,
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

/** Garde une seule fiche par lieu : même nom à moins de 120 m. Les premières de la liste l'emportent et sont complétées par les suivantes. */
function mergeDuplicates(restos) {
  const grid = new Map();
  const kept = [];
  for (const r of restos) {
    const [lng, lat] = r.geo.coordinates;
    const [gx, gy] = [Math.floor(lng * 500), Math.floor(lat * 500)];
    let twin;
    for (let x = gx - 1; x <= gx + 1 && !twin; x += 1) {
      for (let y = gy - 1; y <= gy + 1 && !twin; y += 1) twin = (grid.get(`${x},${y}`) || []).find((o) => metres(o.geo.coordinates, r.geo.coordinates) < 120 && sameName(o.name, r.name));
    }
    if (twin) {
      twin.halal_certificate ||= r.halal_certificate;
      twin.vegan ||= r.vegan;
      twin.website ||= r.website;
      twin.hours ||= r.hours;
      if (!twin.phone_numbers.length) twin.phone_numbers = r.phone_numbers;
      if (!twin.cuisines.length) twin.cuisines = r.cuisines;
      twin.social_networks = { ...r.social_networks, ...twin.social_networks };
      continue;
    }
    kept.push(r);
    const key = `${gx},${gy}`;
    grid.set(key, [...(grid.get(key) || []), r]);
  }
  return kept;
}

module.exports = { fromOsm, fromPlace, mergeDuplicates, regionOf, sameName, metres };
