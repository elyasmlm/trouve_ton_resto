#!/usr/bin/env node
/**
 * Calcule les champs de recherche (`search_norm`, `search_words`, `open_index`) des restos créés avant leur introduction.
 * Sans danger à relancer. Usage : npm run backfill:search
 */
require('dotenv').config();
const mongoose = require('mongoose');
const Resto = require('../src/models/Resto');
const OpenHours = require('../src/models/OpenHours');
const { normalize, searchWords } = require('../src/services/placeMapping');
const { openIndex } = require('../src/utils/openHours');

(async () => {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI manquant (backend/.env)');
  await mongoose.connect(process.env.MONGO_URI);
  let updated = 0;
  for await (const r of Resto.find().select('+search_words +open_index').lean()) {
    const text = normalize([r.name, r.location && r.location.city, r.location && r.location.zip, ...(r.tags || [])].join(' '));
    const words = searchWords(r);
    const hours = r.open_index ? null : await OpenHours.findOne({ resto: r._id }).lean();
    if (r.search_norm !== text || String(r.search_words) !== String(words) || hours) {
      await Resto.updateOne({ _id: r._id }, { $set: { search_norm: text, search_words: words, ...(hours && { open_index: openIndex(hours) }) } }, { timestamps: false });
      updated += 1;
    }
  }
  console.log(`${updated} resto(s) mis à jour.`);
  await mongoose.disconnect();
})().catch(async (err) => {
  console.error('Erreur :', err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});