/*
 * Remplit le catalogue avec les restos halal ou proposant une option végétarienne ou pescétarienne, à partir de données ouvertes :
 *  - OpenStreetMap (France), via Overpass ; l'adresse manquante est retrouvée par le service d'adresses de l'État (data.geopf.fr) ;
 *  - la base locale de lieux (`npm run import:places`).
 * Les pizzerias, italiens, indiens, libanais, crêperies... entrent avec une option végé « probable »,
 * les restos de poisson et de sushi avec une option pescétarienne « probable » (voir services/restoImport.js).
 *
 *   npm run import:restos              # ajoute les nouveaux restos
 *   npm run import:restos -- --dry     # compte sans rien enregistrer
 *   npm run import:restos -- --fresh   # retélécharge OpenStreetMap (sinon la copie de backend/.cache sert 30 jours)
 *
 * Relançable : un resto déjà importé, ou déjà présent sous le même nom au même endroit, n'est jamais modifié.
 * Seule exception : l'option pescétarienne est ajoutée aux fiches importées où personne n'a encore répondu.
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Cuisine = require('../src/models/Cuisine');
const OpenHours = require('../src/models/OpenHours');
const Place = require('../src/models/Place');
const Resto = require('../src/models/Resto');
const { openIndex } = require('../src/utils/openHours');
const { fromOsm, fromPlace, mergeDuplicates, createFinder, deniedByOsm, withoutGuess, LIKELY_OSM, LIKELY_PLACE, LIKELY_NAME, FISH_OSM, FISH_PLACE } = require('../src/services/restoImport');

const CACHE = path.join(__dirname, '../.cache');
const AGENT = { 'User-Agent': 'trouve-ton-resto-import/1.0' };
const args = process.argv.slice(2);
const dry = args.includes('--dry');
const recent = (file) => !args.includes('--fresh') && fs.existsSync(file) && Date.now() - fs.statSync(file).mtimeMs < 30 * 86_400_000;

const FOOD = '["amenity"~"^(restaurant|fast_food|cafe|food_court)$"]["name"]';
const query = (lines) => `[out:json][timeout:180];area["ISO3166-1"="FR"][admin_level=2]->.fr;(${lines.map((l) => `nwr${FOOD}${l}(area.fr);`).join('')});out center tags;`;
const QUERIES = {
  'osm-restos-FR.json': query(['["diet:halal"~"^(yes|only)$"]', '["diet:vegetarian"]', '["diet:vegan"~"^(yes|only)$"]']),
  'osm-cuisines-FR.json': query([`["cuisine"~"(^|[;,]) ?(${LIKELY_OSM.join('|')})( ?[;,]|$)",i][!"diet:vegetarian"]`]),
  'osm-poisson-FR.json': query(['["diet:pescetarian"~"^(yes|only)$"]', `["cuisine"~"(^|[;,]) ?(${FISH_OSM.join('|')})( ?[;,]|$)",i][!"diet:vegetarian"]`]),
};

async function osmElements() {
  const found = new Map();
  for (const [name, text] of Object.entries(QUERIES)) {
    const file = path.join(CACHE, name);
    if (!recent(file)) {
      console.log(`Téléchargement d'OpenStreetMap (${name})…`);
      const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { ...AGENT, 'Content-Type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(text)}`, signal: AbortSignal.timeout(200_000) });
      if (!res.ok) throw new Error(`Overpass a répondu ${res.status}`);
      const body = await res.text();
      JSON.parse(body); // une réponse coupée ne doit pas remplacer la copie
      fs.mkdirSync(CACHE, { recursive: true });
      fs.writeFileSync(file, body);
    }
    for (const e of JSON.parse(fs.readFileSync(file, 'utf8')).elements) found.set(`${e.type}/${e.id}`, e);
  }
  return [...found.values()];
}

// Une ligne CSV, guillemets compris
const splitCsv = (line) => [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1] ?? m[2] ?? '').replace(/""/g, '"'));

// Adresse la plus proche de chaque position, par paquets de 1 000
async function addresses(elements) {
  const file = path.join(CACHE, 'osm-adresses-FR.json');
  const known = recent(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const id = (e) => `${e.type}/${e.id}`;
  const missing = elements.filter((e) => !(id(e) in known) && !(e.tags['addr:street'] && e.tags['addr:postcode'] && e.tags['addr:city']));
  for (let i = 0; i < missing.length; i += 1000) {
    const rows = missing.slice(i, i + 1000).map((e) => [id(e), e.lat ?? e.center.lat, e.lon ?? e.center.lon].join(','));
    const form = new FormData();
    form.append('data', new Blob([`id,lat,lon\n${rows.join('\n')}`], { type: 'text/csv' }), 'positions.csv');
    const res = await fetch('https://data.geopf.fr/geocodage/reverse/csv/', { method: 'POST', headers: AGENT, body: form, signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`Le service d'adresses a répondu ${res.status}`);
    const [head, ...lines] = (await res.text()).trim().split(/\r?\n/);
    const columns = splitCsv(head);
    for (const line of lines) {
      const row = Object.fromEntries(splitCsv(line).map((v, n) => [columns[n], v]));
      // au-delà de 80 m, l'adresse trouvée n'est sans doute pas la bonne
      known[row.id] = row.result_status === 'ok' && Number(row.result_distance) <= 80 ? { street: row.result_name, zip: row.result_postcode, city: row.result_city } : null;
    }
    fs.writeFileSync(file, JSON.stringify(known));
    console.log(`Adresses : ${Math.min(i + 1000, missing.length)} / ${missing.length}`);
  }
  return (e) => known[id(e)];
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  await Promise.all([Resto.init(), OpenHours.init()]);

  const elements = await osmElements();
  const addressOf = await addresses(elements);
  const osm = elements.map((e) => fromOsm(e, addressOf(e)));
  const noVeg = createFinder(deniedByOsm(elements));
  const noFish = createFinder(deniedByOsm(elements, 'pescetarian'));
  const places = (await Place.find({ $or: [{ halal: true }, { vegan: true }, { name_norm: /(^| )halal( |$)/ }, { category: { $in: [...LIKELY_PLACE, ...FISH_PLACE] } }, { name_norm: LIKELY_NAME }] }).lean())
    .map(fromPlace)
    .map((r) => (r?.vegan_likely && noVeg.find(r) ? withoutGuess(r, 'vegan') : r))
    .map((r) => (r?.pescetarian_likely && noFish.find(r) ? withoutGuess(r, 'pescetarian') : r));
  // OpenStreetMap d'abord : ses fiches ont les horaires, et le régime y est indiqué par des gens du coin
  const all = [...osm, ...places].filter(Boolean);
  const guessed = (r) => Boolean(r.vegan_likely || (r.pescetarian_likely && !r.vegan && !r.halal_certificate));
  const found = mergeDuplicates([...all.filter((r) => !guessed(r)), ...all.filter(guessed)]);

  const existing = await Resto.find({ geo: { $exists: true } }).select('name geo phone_numbers location.zip source pescetarian verified').lean();
  const ids = new Map(existing.filter((r) => r.source?.id).map((r) => [r.source.id, r]));
  const here = createFinder(existing);
  const fresh = [];
  const completed = new Map(); // fiches déjà là, à qui il ne manque que l'option pescétarienne
  for (const r of found) {
    const known = ids.get(r.source.id) || here.find(r);
    if (!known) fresh.push(r);
    else if (r.pescetarian && known.source?.name && !known.verified && known.pescetarian === undefined) completed.set(String(known._id), { known, likely: r.pescetarian_likely });
  }
  console.log(`OpenStreetMap : ${osm.filter(Boolean).length} fiches complètes sur ${elements.length}. Base locale : ${places.filter(Boolean).length}.`);
  console.log(`Sans doublons : ${found.length}, dont ${found.filter((r) => r.halal_certificate).length} halal, ${found.filter((r) => r.vegan_likely).length} avec une option végé probable, ${found.filter((r) => r.pescetarian).length} avec une option pescétarienne et ${found.filter((r) => r.hours).length} avec horaires. Nouvelles : ${fresh.length}. Option pescétarienne ajoutée à ${completed.size} fiches déjà là.`);
  if (dry) return;

  for (const { known, likely } of completed.values()) {
    await Resto.collection.updateOne({ _id: known._id, pescetarian: { $exists: false } }, { $set: { pescetarian: true, ...(likely && { pescetarian_likely: true }) } });
  }

  const cuisines = new Map((await Cuisine.find().lean()).map((c) => [c.cuisine_name, c._id]));
  const now = new Date();
  for (let i = 0; i < fresh.length; i += 1000) {
    const batch = fresh.slice(i, i + 1000).map(({ hours, ...r }) => ({
      hours,
      resto: {
        ...r, _id: new mongoose.Types.ObjectId(), cuisines: r.cuisines.map((c) => cuisines.get(c)).filter(Boolean), meal_types: [], status: 'active', verified: false,
        source: { ...r.source, imported_at: now }, add_date: now, created_at: now, updated_at: now,
        ...(r.website === undefined && { website: undefined }),
      },
    }));
    const hours = batch.filter((b) => b.hours).map((b) => ({ _id: new mongoose.Types.ObjectId(), resto: b.resto._id, timezone: b.hours.timezone || 'Europe/Paris', weekly: b.hours.weekly }));
    const hoursOf = new Map(hours.map((h) => [String(h.resto), h]));
    const docs = batch.map(({ resto }) => {
      const h = hoursOf.get(String(resto._id));
      return h ? { ...resto, open_hours: h._id, open_index: openIndex(h) } : resto;
    });
    await Resto.collection.insertMany(docs, { ignoreUndefined: true });
    if (hours.length) await OpenHours.collection.insertMany(hours);
    console.log(`Enregistrés : ${Math.min(i + 1000, fresh.length)} / ${fresh.length}`);
  }
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
