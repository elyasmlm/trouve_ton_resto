const express = require('express');
const vocabulary = require('../services/vocabulary');

const router = express.Router();

// Mots-clés tendance (v1) : tags et cuisines les plus présents dans le catalogue.
// Un vrai classement par recherches / vues viendra avec les statistiques.
router.get('/', async (req, res, next) => {
  try {
    const [tags, cuisines] = await Promise.all([vocabulary.tagCounts(), vocabulary.cuisineCounts()]);
    res.set('Cache-Control', 'public, max-age=300');
    res.json({ tags: tags.slice(0, 10).map(({ tag, count }) => ({ tag, count })), cuisines: cuisines.slice(0, 6) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
