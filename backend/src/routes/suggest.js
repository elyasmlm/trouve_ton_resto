const express = require('express');
const Resto = require('../models/Resto');
const { normalize, escapeRegex } = require('../services/placeMapping');
const vocabulary = require('../services/vocabulary');

const router = express.Router();

// GET /api/suggest?q=piz : propositions pendant la frappe (restos, cuisines, mots-clés)
router.get('/', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 100) : '';
    const tokens = normalize(q).split(' ').filter(Boolean).slice(0, 6);
    res.set('Cache-Control', 'public, max-age=30');
    if (!tokens.length || normalize(q).length < 2) return res.json({ restos: [], cuisines: [], tags: [] });
    const last = tokens[tokens.length - 1];

    const [restos, cuisines, tags] = await Promise.all([
      Resto.find({ status: { $ne: 'rejected' }, $and: tokens.map((t) => ({ search_words: new RegExp(`^${escapeRegex(t)}`) })) })
        .sort({ verified: -1, name: 1 })
        .limit(5)
        .select('name location.city')
        .lean(),
      vocabulary.cuisines(),
      vocabulary.tagCounts(),
    ]);

    res.json({
      restos: restos.map((r) => ({ _id: r._id, name: r.name, city: r.location && r.location.city })),
      cuisines: cuisines.filter((c) => c.norm.startsWith(last)).slice(0, 3).map((c) => ({ _id: c.id, name: c.name })),
      tags: tags.filter((t) => t.norm.startsWith(last)).slice(0, 4).map((t) => t.tag),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
