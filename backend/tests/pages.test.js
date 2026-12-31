const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
process.env.SITE_URL = 'https://resto.test';
process.env.SITE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
fs.mkdirSync(path.join(process.env.SITE_DIR, 'assets'));
fs.writeFileSync(path.join(process.env.SITE_DIR, 'index.html'), '<!doctype html><html><head><meta name="description" content="ancienne" /><title>Site</title></head><body><div id="root"></div></body></html>');
fs.writeFileSync(path.join(process.env.SITE_DIR, 'assets', 'app-1.js'), 'ok');

const app = require('../src/app');
const Cuisine = require('../src/models/Cuisine');
const List = require('../src/models/List');
const Resto = require('../src/models/Resto');
const User = require('../src/models/User');
const { setSourceRating } = require('../src/services/ratings');

let mongod;
let resto;
let user;
const location = { street: '1 rue A', city: 'Paris', state: 'IDF', zip: '75001' };

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  const burger = await Cuisine.create({ cuisine_name: 'Burger' });
  resto = await Resto.create({ name: 'Chez "Sam" </script><b>', location, cuisines: [burger._id], price_range: '€', halal_certificate: true, geo: { coordinates: [2.3, 48.8] }, source: { name: 'osm', id: 'osm:node/1' } });
  user = await User.create({ username: 'lea', mail: 'lea@test.local', password: 'motdepasse123' });
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
  fs.rmSync(process.env.SITE_DIR, { recursive: true });
});

const get = (url) => request(app).get(url);

describe('pages', () => {
  it('describes a resto, honestly and safely', async () => {
    await setSourceRating(resto._id, 'inside', 4.5, 12);
    const { status, text, headers } = await get(`/restos/${resto._id}`);
    expect(status).toBe(200);
    expect(text).toContain('<title>Chez &quot;Sam&quot; &lt;/script&gt;&lt;b&gt;, Paris | Trouve Ton Resto</title>');
    expect(text).toContain('Burger · € · Halal (à confirmer) · ★ 4,5/5 (12 avis) · 1 rue A, 75001 Paris');
    expect(text).toContain(`<link rel="canonical" href="https://resto.test/restos/${resto._id}" />`);
    expect(text).toContain('<meta property="og:image" content="https://resto.test/apercu.png" />');
    expect(text).not.toContain('ancienne');
    expect(text).not.toContain('</script><b>');
    const data = JSON.parse(text.match(/ld\+json">(.*?)<\/script>/)[1]);
    expect(data).toMatchObject({ '@type': 'Restaurant', name: resto.name, aggregateRating: { ratingValue: 4.5, reviewCount: 12 } });
    expect(headers['content-security-policy']).toBe("frame-ancestors 'self'");
  });

  it('answers 404 without details for a hidden or unknown resto', async () => {
    const hidden = await Resto.create({ name: 'Caché', location, vegan: true, status: 'rejected' });
    for (const id of [hidden._id, new mongoose.Types.ObjectId(), 'nimporte']) {
      const { status, text } = await get(`/restos/${id}`);
      expect(status).toBe(404);
      expect(text).toContain('noindex');
      expect(text).not.toContain('Caché');
    }
  });

  it('shows a public list, and gives nothing away about a private one', async () => {
    const open = await List.create({ user: user._id, name: 'Mes burgers', is_public: true, restos: [resto._id] });
    const secret = await List.create({ user: user._id, name: 'Demande en mariage' });
    expect((await get(`/listes/${open._id}`)).text).toContain('Mes burgers, une liste de lea');
    const { text } = await get(`/listes/${secret._id}`);
    expect(text).not.toMatch(/mariage|lea/);
    expect(text).toContain('noindex');
  });

  it('keeps account pages out of search engines', async () => {
    expect((await get('/compte')).text).toContain('noindex');
    expect((await get('/recherche')).text).toContain('<title>Recherche et carte | Trouve Ton Resto</title>');
    expect((await get('/recherche')).text).not.toContain('noindex');
  });

  it('serves files, the site map and robots.txt, and leaves the API alone', async () => {
    expect((await get('/assets/app-1.js')).headers['cache-control']).toMatch(/immutable/);
    expect((await get('/assets/absent.js')).status).toBe(404);
    const map = (await get('/sitemap.xml')).text;
    expect(map).toContain(`https://resto.test/restos/${resto._id}`);
    expect((map.match(/<url>/g) || []).length).toBe(3); // accueil, recherche et le seul resto visible
    expect((await get('/robots.txt')).text).toContain('Sitemap: https://resto.test/sitemap.xml');
    expect((await get('/api/nope')).body).toEqual({ error: 'Not found' });
  });
});
