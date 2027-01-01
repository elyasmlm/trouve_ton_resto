/*
 * Ajoute des restos à partir des descriptions de vidéos d'un compte qui fait connaître des adresses halal, avec son accord.
 * Le fichier : une liste JSON [{ "lien": "https://www.tiktok.com/@compte/video/123", "date": 1700000000, "description": "…" }].
 *
 *   npm run import:captions -- .cache/tiktok/compte.json                 # montre la liste, n'enregistre rien
 *   npm run import:captions -- .cache/tiktok/compte.json --queue         # envoie les lignes « à voir » dans la vérification de l'équipe
 *   npm run import:captions -- .cache/tiktok/compte.json --save --skip 4,12    # publie les lignes prêtes, sauf la 4 et la 12 (avec --queue, elles partent en vérification)
 *   --since 2025 : les vidéos d'avant cette année sont « à voir », même si tout le reste est sûr
 *   --all-halal : le compte ne montre que du halal, c'est vérifié : le halal n'est plus un motif de doute (description muette, bacon, vieille vidéo)
 *
 * Seuls des faits sont repris (nom, adresse, budget, type de cuisine, halal et ses exceptions), jamais le texte de l'auteur.
 * L'adresse est vérifiée par le service d'adresses de l'État. Un resto déjà sur le site est complété, jamais doublé.
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Find = require('../src/models/Find');
const Place = require('../src/models/Place');
const Resto = require('../src/models/Resto');
const { normalize, escapeRegex } = require('../src/services/placeMapping');
const { metres } = require('../src/services/restoImport');
const { readCaption, closeName } = require('../src/services/captions');
const { locateAddress, knownAt, publishFind } = require('../src/services/finds');

const args = process.argv.slice(2);
const after = (flag) => (args.includes(flag) ? String(args[args.indexOf(flag) + 1] || '').split(',').map(Number).filter(Boolean) : []);
const file = args.find((a) => a.endsWith('.json'));
const [save, queue, allHalal, skip] = [args.includes('--save'), args.includes('--queue'), args.includes('--all-halal'), new Set(after('--skip'))];
const [since = 0] = after('--since');

const OLD = 365 * 86_400_000;

// Par petits paquets, pour ne pas surcharger le service d'adresses
async function inGroups(items, size, work) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(work))));
  return out;
}

// L'enseigne telle qu'elle s'écrit, quand la vidéo ne donne qu'un identifiant (« @chez_sam75 ») ou crie en majuscules
const loud = (name) => name === name.toUpperCase() && name.length > 4;
const shopName = (name) => name.split(/\s+[-–|(]|\s*[|(]/)[0].trim();
function rename(row) {
  const real = shopName((row.known || row.place)?.name || '');
  if ((row.handle || loud(row.name) || /^\p{Ll}/u.test(row.name) || row.name.split(' ').length > real.split(' ').length + 2) && real.length >= 3 && !loud(real)) return { ...row, name: real };
  return (row.handle || /^\p{Ll}/u.test(row.name)) && !real ? { ...row, doubts: ['nom à vérifier', ...row.doubts] } : row;
}

async function study(row) {
  let at = await locateAddress(row);
  let found = at && (await knownAt(row.name, at.coordinates));
  if (!at) {
    // code postal faux (un arrondissement à côté) : accepté seulement si un lieu de ce nom est bien à cette adresse
    at = await locateAddress(row, { wholeArea: true });
    found = at && (await knownAt(row.name, at.coordinates));
    if (!found?.known && !found?.place) return { ...row, doubts: ['adresse introuvable ou sans numéro', ...row.doubts] };
  }
  // le lieu n'est dans aucune base d'aujourd'hui et la vidéo date : il a peut-être fermé
  const old = row.on && Date.now() - row.on > OLD && !found.known && !found.place;
  if (!old && !allHalal && row.on && row.on.getFullYear() < since) return { ...row, at, ...found, doubts: [`vidéo de ${row.on.getFullYear()} : halal à reconfirmer`, ...row.doubts] };
  return { ...row, at, ...found, ...(old && { doubts: [`vidéo de ${row.on.getFullYear()} et aucun lieu connu à cette adresse : peut-être fermé`, ...row.doubts] }) };
}

// Le lieu que le compte a attaché à sa vidéo, quand c'est un vrai resto avec son adresse (et pas « Paris » ou « Tour Eiffel »)
function taggedPlace(lieu) {
  const m = lieu?.category === 'Food and Drink' && lieu.ttTypeNameTiny !== 'Food Court' && String(lieu.address).match(/^(.*?)[\s,]*\b(\d{5})\b/);
  return m ? { name: shopName(lieu.name), street: m[1].replace(/,\s*Paris$/, ''), zip: m[2] } : null;
}

// Une vidéo qui nomme un resto sans son adresse : on la propose s'il n'y en a qu'un de ce nom exact en Île-de-France. Toujours « à voir ».
async function placesNamed(names) {
  const wanted = [...new Set(names.map((n) => normalize(n || '')).filter((n) => n.length >= 4))];
  const found = await Place.find({ name_norm: { $in: wanted }, country: 'FR', zip: /^(75|77|78|9[1-5])/, street: { $exists: true }, confidence: { $gte: 0.6 } }).select('name name_norm street zip geo').lean();
  const out = new Map();
  for (const name of wanted) {
    const same = found.filter((p) => p.name_norm === name);
    if (same.length && same.every((p) => metres(p.geo.coordinates, same[0].geo.coordinates) < 150)) out.set(name, same[0]);
  }
  return out;
}

async function main() {
  if (!file) throw new Error('Donne le fichier : npm run import:captions -- .cache/tiktok/compte.json');
  const videos = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
  await mongoose.connect(process.env.MONGO_URI);

  const rows = [];
  const left = [];
  const seen = new Set();
  const read = videos.map(({ lien, date, description, lieu }) => ({ lien, tagged: taggedPlace(lieu), on: Number(date) ? new Date(date * 1000) : undefined, caption: readCaption(description, String(lien).match(/@([\w.]+)/)?.[1]) }));
  // les vidéos sur un seul resto d'abord : elles en disent plus que les listes
  const named = await placesNamed(read.filter((v) => v.caption.skip && !v.tagged && !/hors|événement|pas halal/.test(v.caption.skip)).map((v) => v.caption.maybe));
  for (const { lien, on, caption, tagged } of [...read.filter((v) => !v.caption.list), ...read.filter((v) => v.caption.list)]) {
    const m = String(lien).match(/^https:\/\/www\.tiktok\.com\/@([\w.]+)\/video\/(\d+)$/);
    if (!m) { left.push(['lien illisible', lien]); continue; }
    const { skip: why, list, maybe, ...about } = caption;
    const closed = /hors|événement|pas halal/.test(why || '');
    const place = why && !closed && (tagged || named.get(normalize(maybe || '')));
    const restos = place ? [{ name: place.name, street: place.street, zip: place.zip, guessed: place !== tagged }] : caption.restos;
    if (why && !place) left.push([why, lien]);
    for (const { odd, guessed, ...r } of restos) {
      const key = `${r.street} ${r.zip || r.city}`.toLowerCase();
      if (seen.has(key)) continue; // même adresse dans une autre vidéo
      seen.add(key);
      const doubts = about.doubts.filter((d) => !allHalal || !/^parle de bacon|^parle d’alcool/.test(d));
      if (guessed) doubts.push('adresse absente de la vidéo, trouvée par le nom');
      if (odd) doubts.push('pas un resto ?');
      // « Les 5 meilleures galettes de Paris » : un classement général, qui ne promet rien
      if (list && !about.halal && allHalal) doubts.push('classement de plusieurs lieux, sans le mot halal');
      if (list && !allHalal) doubts.push('liste de plusieurs restos : halal à vérifier pour celui-ci');
      if (!about.halal && !allHalal) doubts.push('« halal » n’est pas écrit');
      // dans une liste, le prix et la cuisine ne sont pas ceux de chaque resto
      rows.push({ ...r, halal_note: about.note, doubts, ...(!list && { vegan: about.vegan, dry: about.dry, price_range: about.price, cuisines: about.cuisines, tags: about.tags }), by: m[1], url: lien, on, key: `tiktok:${m[2]}${restos.length > 1 ? `:${restos.findIndex((o) => o.street === r.street && o.zip === r.zip) + 1}` : ''}` });
    }
  }
  const ready = [];
  for (const r of (await inGroups(rows, 5, study)).map(rename)) {
    // la même adresse écrite autrement dans deux vidéos : la plus récente suffit
    if (!r.at || !ready.some((o) => o.at && metres(o.at.coordinates, r.at.coordinates) < 60 && closeName(o.name, r.name, r.at.city))) ready.push(r);
  }

  const counts = { add: 0, complete: 0, done: 0, see: 0 };
  const chosen = [];
  const more = []; // fiches déjà publiées, à qui la vidéo apprend une option végé ou « sans alcool »
  const notes = []; // fiches déjà publiées « halal », qu'une autre vidéo nuance
  const unsure = [];
  const handled = new Set(await Find.distinct('key', { key: { $in: ready.map((r) => r.key) } }));
  ready.forEach((r, i) => {
    const n = i + 1;
    const done = handled.has(r.key) || r.known?.spotted || r.known?.verified || r.known?.status === 'rejected';
    const sure = r.at && !done && !r.doubts.length;
    if (r.halal_note && r.known?.spotted && !r.known.halal_note && !r.known.verified) notes.push(r);
    if (r.known?.spotted && !r.known.verified && ((r.vegan && (!r.known.vegan || r.known.vegan_likely)) || (r.dry && !r.known.tags?.includes('sans alcool')))) more.push(r);
    const state = done ? 'déjà traité' : !sure ? 'À VOIR' : r.known ? 'complète' : 'NOUVEAU';
    counts[done ? 'done' : !sure ? 'see' : r.known ? 'complete' : 'add'] += 1;
    if (sure && !skip.has(n)) chosen.push(r);
    if (!sure && !done) unsure.push(r);
    else if (sure && skip.has(n)) unsure.push({ ...r, doubts: ['à relire avant de publier'] });
    console.log([n, state, r.name, r.at ? `${r.at.street}, ${r.at.zip} ${r.at.city}${!r.zip || r.at.zip === r.zip ? '' : ' (code postal corrigé)'}` : `${r.street} ${r.zip || r.city}`, r.halal_note && `halal ${r.halal_note}`, r.price_range, r.cuisines?.join(' + '), r.known && `sur le site : ${r.known.name}${r.known.halal_certificate ? ' (déjà halal)' : ''}`, !r.known && r.place && `connu : ${r.place.name}`, r.doubts.length && `[${r.doubts.join(' ; ')}]`].filter(Boolean).join(' | '));
  });
  // la même liste, à relire tranquillement à côté du fichier
  const line = (r) => `| ${[r.name, `${r.at.street}, ${r.at.zip} ${r.at.city}`, r.halal_note || 'oui', r.price_range || '', r.on ? `${r.on.getMonth() + 1}/${r.on.getFullYear()}` : '', `[vidéo](${r.url})`].map((v) => String(v).replace(/\|/g, '/')).join(' | ')} |`;
  const table = (list) => ['| Resto | Adresse | Halal | Budget | Vidéo de | |', '| --- | --- | --- | --- | --- | --- |', ...list.map(line)].join('\n');
  const [fresh, known] = [chosen.filter((r) => !r.known), chosen.filter((r) => r.known)];
  fs.writeFileSync(path.resolve(file).replace(/\.json$/, '-prets.md'), `# Restos prêts à publier\n\n## Nouveaux (${fresh.length})\n\n${table(fresh)}\n\n## Déjà sur le site, à compléter (${known.length})\n\n${table(known)}\n`);
  for (const [why, link] of left) console.log(`écartée | ${why} | ${link}`);
  console.log(`\n${videos.length} vidéos : ${counts.add} nouveaux restos, ${counts.complete} à compléter, ${counts.see} à voir, ${counts.done} déjà traités, ${left.length} vidéos écartées.`);
  for (const r of notes) console.log(`à nuancer | ${r.known.name} | halal ${r.halal_note} | ${r.url}`);
  if (more.length) console.log(`à enrichir (option végé, sans alcool) : ${more.length} fiches déjà publiées`);
  if (queue) {
    await Find.init();
    for (const { at, known, place, ...r } of unsure) await Find.updateOne({ key: r.key }, { $setOnInsert: { ...r, ...(at && { street: at.street, zip: at.zip, city: at.city }) } }, { upsert: true });
    console.log(`Envoyés en vérification : ${unsure.length}.`);
  }
  if (!save) return;

  for (const r of chosen) await publishFind(r);
  for (const r of notes) await Resto.updateOne({ _id: r.known._id }, { $set: { halal_note: r.halal_note, spotted: { by: r.by, url: r.url, on: r.on } } });
  for (const r of more) {
    const resto = await Resto.findById(r.known._id); // enregistré en entier : les mots de la recherche suivent
    if (r.vegan) resto.set({ vegan: true, vegan_likely: undefined });
    if (r.dry && !resto.tags.includes('sans alcool')) resto.tags.push('sans alcool');
    await resto.save();
  }
  // un resto publié n'a plus rien à faire dans la file, même repéré par un autre compte
  let settled = 0;
  for (const f of await Find.find({ status: 'pending' }).lean()) {
    const twin = await Resto.findOne({ spotted: { $exists: true }, 'location.zip': f.zip, 'location.street': new RegExp(`^${escapeRegex(f.street || '-')}$`, 'i') }).select('name').lean();
    if (twin && closeName(twin.name, f.name, f.city)) settled += (await Find.updateOne({ _id: f._id }, { $set: { status: 'added', resto: twin._id } })).modifiedCount;
  }
  console.log(`Publiés : ${chosen.length}. Fiches nuancées : ${notes.length}, enrichies : ${more.length}. Retirés de la file, déjà publiés : ${settled}.`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
