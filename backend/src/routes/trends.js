const express = require('express');
const { trends, hotRestos } = require('../services/trends');

const router = express.Router();

// GET ?lat&lng : cuisines et mots-clés du moment (`rising` : en nette hausse cette semaine), et restos en vogue, autour de la personne si possible
router.get('/', async (req, res, next) => {
  try {
    const [lat, lng] = [req.query.lat, req.query.lng].map((v) => (v === undefined || v === '' ? NaN : Number(v)));
    const near = Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : {};
    const [{ tags, cuisines }, restos] = await Promise.all([trends(), hotRestos(near)]);
    res.set('Cache-Control', 'public, max-age=300');
    res.json({ tags, cuisines, restos });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
