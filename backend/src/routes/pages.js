const express = require('express');
const fs = require('fs');
const path = require('path');
const Resto = require('../models/Resto');
const { pageMeta, SITE } = require('../services/pageMeta');

// Sert le site construit (frontend/dist) avec, dans chaque page, le bon titre et le bon aperçu de lien.
// Sans site construit, ces routes laissent la main : en développement, c'est Vite qui sert les pages.
const router = express.Router();
const siteDir = () => process.env.SITE_DIR || path.join(__dirname, '../../../frontend/dist');

const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const origin = (req) => (process.env.SITE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');

function render(html, meta, base, url) {
  const image = new URL(meta.image || '/apercu.png', `${base}/`).href;
  const tags = [
    `<meta name="description" content="${escape(meta.description)}" />`,
    `<meta property="og:site_name" content="${SITE}" />`,
    '<meta property="og:locale" content="fr_FR" />',
    '<meta property="og:type" content="website" />',
    `<meta property="og:title" content="${escape(meta.title)}" />`,
    `<meta property="og:description" content="${escape(meta.description)}" />`,
    `<meta property="og:image" content="${escape(image)}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    ...(meta.index ? [`<meta property="og:url" content="${escape(url)}" />`, `<link rel="canonical" href="${escape(url)}" />`] : ['<meta name="robots" content="noindex" />']),
    // « < » est écrit autrement : un nom de resto ne peut pas fermer la balise
    ...(meta.data ? [`<script type="application/ld+json">${JSON.stringify(meta.data).replace(/</g, '\\u003c')}</script>`] : []),
  ];
  return html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escape(meta.title)}</title>`)
    .replace(/\s*<meta name="description"[^>]*>/, '')
    .replace('</head>', () => `  ${tags.join('\n    ')}\n  </head>`);
}

router.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(['User-agent: *', 'Disallow: /api/', 'Disallow: /admin', 'Disallow: /compte', 'Disallow: /notifications', `Sitemap: ${origin(req)}/sitemap.xml`, ''].join('\n'));
});

// Plan du site : les fiches visibles, les vérifiées d'abord (50 000 adresses au plus, limite du format)
router.get('/sitemap.xml', async (req, res, next) => {
  try {
    const base = origin(req);
    const restos = await Resto.find({ status: { $ne: 'rejected' } }).sort({ verified: -1, _id: 1 }).limit(49_990).select('updated_at').lean();
    const urls = [`<url><loc>${escape(base)}/</loc></url>`, `<url><loc>${escape(base)}/recherche</loc></url>`, ...restos.map((r) => `<url><loc>${escape(base)}/restos/${r._id}</loc>${r.updated_at ? `<lastmod>${r.updated_at.toISOString().slice(0, 10)}</lastmod>` : ''}</url>`)];
    res.set('Cache-Control', 'public, max-age=3600').type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
  } catch (err) {
    next(err);
  }
});

router.use((req, res, next) => {
  if (/^\/(api|uploads)(\/|$)/.test(req.path)) return next();
  // les fichiers de /assets portent une empreinte dans leur nom : ils ne changent jamais
  return express.static(siteDir(), { index: false, dotfiles: 'deny', setHeaders: (r, file) => r.set('Cache-Control', /[\\/]assets[\\/]/.test(file) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600') })(req, res, next);
});

router.get('/{*page}', async (req, res, next) => {
  try {
    if (/^\/(api|uploads)(\/|$)/.test(req.path) || path.extname(req.path)) return next();
    const file = path.join(siteDir(), 'index.html');
    if (!fs.existsSync(file)) return next();
    const [html, meta] = await Promise.all([fs.promises.readFile(file, 'utf8'), pageMeta(req.path)]);
    const base = origin(req);
    // la page porte déjà sa propre politique de contenu (vite.config.js) ; ici, on interdit seulement de l'afficher dans un autre site
    res.set({ 'Content-Security-Policy': "frame-ancestors 'self'", 'Cache-Control': 'no-cache' });
    res.status(meta.status).type('html').send(render(html, meta, base, base + req.path.replace(/\/+$/, '')));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
