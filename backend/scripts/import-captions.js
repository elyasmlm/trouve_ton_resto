/*
 * Ajoute des restos à partir des descriptions de vidéos d'un compte qui fait connaître des adresses halal, avec son accord.
 * Le fichier : une liste JSON [{ "lien": "https://www.tiktok.com/@compte/video/123", "description": "…" }].
 *
 *   npm run import:captions -- .cache/tiktok/compte.json                 # montre la liste, n'enregistre rien
 *   npm run import:captions -- .cache/tiktok/compte.json --queue         # envoie les lignes « à voir » dans la vérification de l'équipe
 *   npm run import:captions -- .cache/tiktok/compte.json --save --skip 4,12    # publie les lignes prêtes, sauf la 4 et la 12
 *   --all-halal : le compte ne montre que du halal, même quand la description ne le dit pas
 *
 * Seuls des faits sont repris (nom, adresse, budget, type de cuisine, halal et ses exceptions), jamais le texte de l'auteur.
 * L'adresse est vérifiée par le service d'adresses de l'État. Un resto déjà sur le site est complété, jamais doublé.
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Find = require('../src/models/Find');
const { readCaption } = require('../src/services/captions');
const { locateAddress, knownAt, publishFind } = require('../src/services/finds');

const args = process.argv.slice(2);
const after = (flag) => (args.includes(flag) ? String(args[args.indexOf(flag) + 1] || '').split(',').map(Number).filter(Boolean) : []);
const file = args.find((a) => a.endsWith('.json'));
const [save, queue, allHalal, skip] = [args.includes('--save'), args.includes('--queue'), args.includes('--all-halal'), new Set(after('--skip'))];

// Par petits paquets, pour ne pas surcharger le service d'adresses
async function inGroups(items, size, work) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(work))));
  return out;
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
  return { ...row, at, ...found };
}

async function main() {
  if (!file) throw new Error('Donne le fichier : npm run import:captions -- .cache/tiktok/compte.json');
  const videos = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
  await mongoose.connect(process.env.MONGO_URI);

  const rows = [];
  const left = [];
  const seen = new Set();
  const read = videos.map(({ lien, description }) => ({ lien, caption: readCaption(description) }));
  // les vidéos sur un seul resto d'abord : elles en disent plus que les listes
  for (const { lien, caption } of [...read.filter((v) => !v.caption.list), ...read.filter((v) => v.caption.list)]) {
    const m = String(lien).match(/^https:\/\/www\.tiktok\.com\/@([\w.]+)\/video\/(\d+)$/);
    if (!m) { left.push(['lien illisible', lien]); continue; }
    const { restos, skip: why, list, ...about } = caption;
    if (why) left.push([why, lien]);
    for (const r of restos) {
      const key = `${r.street} ${r.zip}`.toLowerCase();
      if (seen.has(key)) continue; // même adresse dans une autre vidéo
      seen.add(key);
      const doubts = [...about.doubts];
      if (list && !allHalal) doubts.push('liste de plusieurs restos : halal à vérifier pour celui-ci');
      if (!about.halal && !allHalal) doubts.push('« halal » n’est pas écrit');
      // dans une liste, le prix et la cuisine ne sont pas ceux de chaque resto
      rows.push({ ...r, halal_note: about.note, doubts, ...(!list && { price_range: about.price, cuisines: about.cuisines, tags: about.tags }), by: m[1], url: lien, key: `tiktok:${m[2]}${restos.length > 1 ? `:${restos.indexOf(r) + 1}` : ''}` });
    }
  }
  const ready = await inGroups(rows, 5, study);

  const counts = { add: 0, complete: 0, done: 0, see: 0 };
  const chosen = [];
  const unsure = [];
  const handled = new Set(await Find.distinct('key', { key: { $in: ready.map((r) => r.key) } }));
  ready.forEach((r, i) => {
    const n = i + 1;
    const done = handled.has(r.key) || r.known?.spotted || r.known?.verified || r.known?.status === 'rejected';
    const sure = r.at && !done && !r.doubts.length;
    const state = done ? 'déjà traité' : !sure ? 'À VOIR' : r.known ? 'complète' : 'NOUVEAU';
    counts[done ? 'done' : !sure ? 'see' : r.known ? 'complete' : 'add'] += 1;
    if (sure && !skip.has(n)) chosen.push(r);
    if (!sure && !done) unsure.push(r);
    console.log([n, state, r.name, r.at ? `${r.at.street}, ${r.at.zip} ${r.at.city}${r.at.zip === r.zip ? '' : ' (code postal corrigé)'}` : `${r.street} ${r.zip}`, r.halal_note && `halal ${r.halal_note}`, r.price_range, r.cuisines?.join(' + '), r.known && `sur le site : ${r.known.name}${r.known.halal_certificate ? ' (déjà halal)' : ''}`, !r.known && r.place && `connu : ${r.place.name}`, r.doubts.length && `[${r.doubts.join(' ; ')}]`].filter(Boolean).join(' | '));
  });
  for (const [why, link] of left) console.log(`écartée | ${why} | ${link}`);
  console.log(`\n${videos.length} vidéos : ${counts.add} nouveaux restos, ${counts.complete} à compléter, ${counts.see} à voir, ${counts.done} déjà traités, ${left.length} vidéos écartées.`);
  if (queue) {
    await Find.init();
    for (const { at, known, place, ...r } of unsure) await Find.updateOne({ key: r.key }, { $setOnInsert: { ...r, ...(at && { street: at.street, zip: at.zip, city: at.city }) } }, { upsert: true });
    console.log(`Envoyés en vérification : ${unsure.length}.`);
  }
  if (!save) return;

  for (const r of chosen) await publishFind(r);
  console.log(`Publiés : ${chosen.length}.`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
