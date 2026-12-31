const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
const app = require('../src/app');
const AdView = require('../src/models/AdView');
const Campaign = require('../src/models/Campaign');
const Cuisine = require('../src/models/Cuisine');
const Dispute = require('../src/models/Dispute');
const Notification = require('../src/models/Notification');
const Resto = require('../src/models/Resto');
const Signal = require('../src/models/Signal');
const User = require('../src/models/User');
const { clearGuestViews } = require('../src/services/ads');
const { forgetTastes } = require('../src/services/tastes');
const { signToken } = require('../src/services/tokens');
const { clearVocabulary } = require('../src/services/vocabulary');

let mongod;
let cuisine;
let owner;
let star; // le resto sponsorisé : italien, à Paris, bien noté
let n = 0;
const PARIS = { lat: 48.86, lng: 2.35 };
const near = 'lat=48.86&lng=2.35&radius=25';

async function member(extra = {}) {
  n += 1;
  const user = await User.create({ username: `membre${n}`, mail: `m${n}@test.local`, password: 'motdepasse123', ...extra });
  return { id: user._id, name: user.username, auth: { Authorization: `Bearer ${signToken(user)}` } };
}
const newResto = (name, type, extra = {}) =>
  Resto.create({ name, location: { street: '1 rue Test', city: 'Paris', state: 'IDF', zip: '75001' }, geo: { coordinates: [PARIS.lng, PARIS.lat] }, cuisines: [cuisine[type]], price_range: '€€', halal_certificate: true, verified: true, ...extra });
const call = (who, method, url, body) => {
  const req = request(app)[method](`/api${url}`);
  if (who) req.set(who.auth);
  return body ? req.send(body) : req;
};
const run = (extra = {}) => Campaign.create({ resto: star._id, user: owner.id, views: 500, status: 'active', ...extra });
const adIn = async (who, query) => (await call(who, 'get', `/restos?ads=1&sort=for_you&limit=12&${query}`)).body.ad;
const feedAds = async (who, query = near) => (await call(who, 'get', `/feed?limit=30&${query}`)).body.items.map((r, i) => (r.ad ? [i, r.name] : null)).filter(Boolean);
const seen = (who, ad) => call(who, 'post', '/ads/view', { token: ad.token });
const italianLover = () => member({ preferences: { cuisines: [cuisine.Italienne] } });

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Resto.init(), Campaign.init(), AdView.init(), Signal.init()]);
  const docs = await Cuisine.create(['Italienne', 'Japonaise'].map((cuisine_name) => ({ cuisine_name })));
  cuisine = Object.fromEntries(docs.map((c) => [c.cuisine_name, c._id]));
});
beforeEach(async () => {
  await Promise.all([Resto, Campaign, AdView, Signal, Notification].map((M) => M.deleteMany({})));
  await Promise.all(Array.from({ length: 14 }, (_, i) => newResto(`Roma ${i}`, 'Italienne', { rating: { google_rating: 5 } })));
  // moins bien noté que les autres : il n'arrive pas dans les premiers tout seul
  star = await newResto('Etoile', 'Italienne', { rating: { google_rating: 4.2 } });
  owner = await member({ role: 'restaurateur', restos: [star._id] });
  clearGuestViews();
  forgetTastes();
  clearVocabulary();
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

describe('rule 1: matches the whole search, where the person is', () => {
  it('shows a matching resto next to the results, never inside them', async () => {
    await run();
    const { body } = await call(null, 'get', `/restos?ads=1&sort=for_you&limit=12&q=italien&${near}`);
    expect(body.ad).toMatchObject({ name: 'Etoile', ad: { at: 3, why: 'search', token: expect.any(String) } });
    expect(body.ad.distance).toBeLessThan(10);
    const plain = (await call(null, 'get', `/restos?sort=for_you&limit=12&q=italien&${near}`)).body;
    expect(plain.ad).toBeUndefined();
    expect(body.items.map((r) => r.name)).toEqual(plain.items.map((r) => r.name));
  });

  it.each([
    ['another cuisine', 'q=japonais'],
    ['another budget', 'q=italien&price=1'],
    ['a diet it does not have', 'q=italien&vegan=true'],
    ['opening hours it does not have', 'q=italien&open=now'],
    ['words nobody understood', 'q=italien xyzqwk'],
  ])('stays out of a search for %s', async (_, query) => {
    await Promise.all(Array.from({ length: 12 }, (__, i) => newResto(`Tokyo ${i}`, 'Japonaise', { price_range: '€', vegan: true })));
    await run();
    expect(await adIn(null, `${query}&${near}`)).toBeUndefined();
  });

  it('needs to know that the resto is around', async () => {
    await run();
    expect(await adIn(null, 'q=italien')).toBeUndefined(); // aucune idée d'où est la personne
    expect(await adIn(null, 'q=italien paris')).toMatchObject({ name: 'Etoile' });
    expect(await adIn(null, 'q=italien&lat=45.75&lng=4.85')).toBeUndefined();
  });

  it('stays out when someone just browses, or picked a strict order', async () => {
    await run();
    expect(await adIn(null, near)).toBeUndefined();
    expect((await call(null, 'get', `/restos?ads=1&sort=rating&limit=12&q=italien&${near}`)).body.ad).toBeUndefined();
    expect(await adIn(null, `q=les mieux notés italien&${near}`)).toBeUndefined();
    expect(await adIn(null, `q=italien&page=2&${near}`)).toBeUndefined();
  });

  it('refuses a page that ticks every cuisine to match everyone', async () => {
    await run();
    await Resto.updateOne({ _id: star._id }, { $set: { cuisines: [cuisine.Italienne, cuisine.Japonaise, ...Array.from({ length: 3 }, () => new mongoose.Types.ObjectId())] } });
    expect(await adIn(null, `q=italien&${near}`)).toBeUndefined();
  });
});

describe('rule 2: one in ten, never first', () => {
  it('stays out of short result lists', async () => {
    await run();
    await Resto.deleteMany({ name: /^Roma [5-9]$/ });
    expect(await adIn(null, `q=italien&${near}`)).toBeUndefined();
  });

  it('spaces them in the feed', async () => {
    const user = await italianLover();
    await run();
    const second = await newResto('Deuxième', 'Italienne', { rating: { google_rating: 4.2 } });
    await run({ resto: second._id });
    expect(await feedAds(user)).toHaveLength(1); // seize restos : une seule place
    await Promise.all(Array.from({ length: 10 }, (_, i) => newResto(`Napoli ${i}`, 'Italienne', { rating: { google_rating: 5 } })));
    const ads = await feedAds(user);
    expect(ads.map(([at]) => at)).toEqual([4, 14]);
    const { items } = (await call(user, 'get', `/feed?limit=30&${near}`)).body;
    expect(new Set(items.map((r) => r._id)).size).toBe(items.length);
  });

  it('does not charge a resto the feed already puts forward', async () => {
    const user = await italianLover();
    await Resto.updateOne({ _id: star._id }, { $set: { verified: true, 'rating.google_rating': 5, website: 'https://x.fr' } });
    await Resto.updateMany({ _id: { $ne: star._id } }, { $set: { verified: false, 'rating.google_rating': 3 } });
    await run();
    expect(await feedAds(user)).toEqual([]);
  });
});

describe('rule 3: in the feed, only for the right tastes, nearby and well rated', () => {
  it('checks all three', async () => {
    const [fan, other] = await Promise.all([italianLover(), member({ preferences: { cuisines: [cuisine.Japonaise] } })]);
    await run();
    expect(await feedAds(fan)).toEqual([[4, 'Etoile']]);
    expect(await feedAds(other)).toEqual([]);
    expect(await feedAds(null)).toEqual([]);
    expect(await feedAds(fan, '')).toEqual([]); // position et habitudes inconnues
    expect(await feedAds(fan, `${near}&trending=1`)).toEqual([]);
    await Resto.updateOne({ _id: star._id }, { $set: { 'rating.google_rating': 3.9 } });
    expect(await feedAds(fan)).toEqual([]);
    // une bonne note quelque part n'efface pas une mauvaise ailleurs
    await Resto.updateOne({ _id: star._id }, { $set: { 'rating.google_rating': 4.8, 'rating.tripadvisor_rating': 2 } });
    expect(await feedAds(fan)).toEqual([]);
    // deux avis du site ne suffisent pas
    await Resto.updateOne({ _id: star._id }, { $set: { rating: { inside_rating: 5, inside_count: 2 } } });
    expect(await feedAds(fan)).toEqual([]);
  });

  it('stops when the page is no longer verified', async () => {
    await run();
    await Resto.updateOne({ _id: star._id }, { $set: { verified: false } });
    expect(await adIn(null, `q=italien&${near}`)).toBeUndefined();
  });

  it('respects a cuisine or a resto someone does not want', async () => {
    const [a, b] = await Promise.all([italianLover(), italianLover()]);
    await run();
    await call(a, 'put', `/feed/hidden/cuisines/${cuisine.Italienne}`);
    await call(b, 'put', `/feed/hidden/restos/${star._id}`);
    for (const who of [a, b]) {
      expect(await feedAds(who)).toEqual([]);
      expect(await adIn(who, `q=italien&${near}`)).toBeUndefined();
    }
  });
});

describe('rule 4: twice a week at most, and « Masquer »', () => {
  it('stops after two views for the same person', async () => {
    const user = await member();
    await run();
    for (let i = 0; i < 2; i += 1) await seen(user, (await adIn(user, `q=italien&${near}`)).ad);
    expect(await adIn(user, `q=italien&${near}`)).toBeUndefined();
    expect(await adIn(await member(), `q=italien&${near}`)).toBeDefined();
    await AdView.updateMany({}, { $set: { at: new Date(Date.now() - 8 * 86_400_000) } });
    expect(await adIn(user, `q=italien&${near}`)).toBeDefined();
  });

  it('applies to visitors without an account too', async () => {
    await run();
    for (let i = 0; i < 2; i += 1) await seen(null, (await adIn(null, `q=italien&${near}`)).ad);
    expect(await adIn(null, `q=italien&${near}`)).toBeUndefined();
    expect((await AdView.find().lean()).every((v) => v.user === undefined)).toBe(true);
  });

  it('hides the ad for good, but the resto can still be found', async () => {
    const user = await member();
    await run();
    expect((await call(user, 'put', `/ads/hidden/${star._id}`)).status).toBe(204);
    expect(await adIn(user, `q=italien&${near}`)).toBeUndefined();
    expect((await call(user, 'get', '/restos?q=Etoile')).body.total).toBe(1);
    expect((await call(user, 'get', '/feed/tastes')).body.hidden_ads.map((r) => r.name)).toEqual(['Etoile']);
    await call(user, 'delete', `/ads/hidden/${star._id}`);
    expect(await adIn(user, `q=italien&${near}`)).toBeDefined();
    expect(await adIn(null, `q=italien&${near}&ads_hidden=${star._id}`)).toBeUndefined();
  });
});

describe('rule 5: only useful views are counted', () => {
  it('counts a view once, with proof that it was served to that person', async () => {
    const [user, other] = await Promise.all([member(), member()]);
    const campaign = await run();
    const { ad } = await adIn(user, `q=italien&${near}`);
    expect((await Campaign.findById(campaign._id)).used).toBe(0); // servi, pas encore vu
    await Promise.all([seen(user, ad), seen(user, ad)]);
    await seen(other, ad);
    await seen(user, { token: 'faux' });
    await seen(user, { token: signToken(await User.findById(user.id)) });
    expect((await Campaign.findById(campaign._id)).used).toBe(1);
    await call(user, 'post', '/ads/open', { token: ad.token });
    await call(user, 'post', '/ads/open', { token: ad.token });
    expect(await Campaign.findById(campaign._id).lean()).toMatchObject({ used: 1, opens: 1 });
  });

  it('does not count what goes over two views a week', async () => {
    const user = await member();
    const campaign = await run();
    const ads = [];
    for (let i = 0; i < 3; i += 1) ads.push((await adIn(user, `q=italien&${near}`)).ad); // trois onglets ouverts en même temps
    for (const ad of ads) await seen(user, ad);
    expect((await Campaign.findById(campaign._id)).used).toBe(2);
  });

  it('ends when every view is used, and tells the owner', async () => {
    const user = await member();
    const campaign = await run({ used: 499, opens: 40 });
    await seen(user, (await adIn(user, `q=italien&${near}`)).ad);
    expect(await Campaign.findById(campaign._id).lean()).toMatchObject({ status: 'ended', used: 500 });
    expect((await Notification.findOne({ user: owner.id, type: 'campaign_done' }).lean()).message).toBe('La mise en avant de « Etoile » est terminée : 500 vues utiles, 40 ouvertures.');
    expect(await adIn(await member(), `q=italien&${near}`)).toBeUndefined();
  });

  it('is never shown to its own owner', async () => {
    await run();
    expect(await adIn(owner, `q=italien&${near}`)).toBeUndefined();
  });

  it('money never changes the order of real results', async () => {
    const names = async () => (await call(null, 'get', `/restos?sort=rating&limit=20&${near}`)).body.items.map((r) => r.name);
    const before = await names();
    await run();
    expect(await names()).toEqual(before);
  });
});

describe('asking for a campaign', () => {
  const ask = (who = owner, views = 500) => call(who, 'post', '/campaigns', { resto: star._id, views });

  it('is for the owner of a verified resto, one at a time', async () => {
    expect((await ask(await member())).status).toBe(403);
    expect((await ask(owner, 12)).status).toBe(400);
    expect((await ask()).status).toBe(201);
    expect((await ask()).status).toBe(409);
    await Campaign.deleteMany({});
    await Resto.updateOne({ _id: star._id }, { $set: { verified: false } });
    expect((await ask()).status).toBe(409);
  });

  it('starts only once accepted, then can be paused, resumed and stopped', async () => {
    const admin = await member({ role: 'admin' });
    const { campaign } = (await ask()).body;
    expect(await adIn(null, `q=italien&${near}`)).toBeUndefined();
    expect((await call(owner, 'post', `/campaigns/${campaign._id}/resume`)).status).toBe(409); // on ne se lance pas soi-même
    expect((await call(owner, 'post', `/admin/campaigns/${campaign._id}/activate`)).status).toBe(403);
    expect((await call(admin, 'get', '/admin/campaigns')).body.items).toMatchObject([{ status: 'pending', resto: { name: 'Etoile' }, user: { username: owner.name } }]);
    expect((await call(admin, 'post', `/admin/campaigns/${campaign._id}/activate`)).status).toBe(200);
    expect((await call(admin, 'post', `/admin/campaigns/${campaign._id}/activate`)).status).toBe(409);
    expect(await adIn(null, `q=italien&${near}`)).toBeDefined();
    await call(owner, 'post', `/campaigns/${campaign._id}/pause`);
    expect(await adIn(null, `q=italien&${near}`)).toBeUndefined();
    await call(owner, 'post', `/campaigns/${campaign._id}/resume`);
    expect((await call(owner, 'post', `/campaigns/${campaign._id}/stop`)).body.campaign.status).toBe('ended');
    expect((await call(owner, 'get', `/campaigns?resto=${star._id}`)).body).toMatchObject({ items: [{ status: 'ended' }], packs: [500, 1500, 5000], ready: { verified: true, cuisines: true, rated: true } });
  });

  it('can be refused with a reason', async () => {
    const admin = await member({ role: 'admin' });
    const { campaign } = (await ask()).body;
    expect((await call(admin, 'post', `/admin/campaigns/${campaign._id}/reject`, {})).status).toBe(400);
    await call(admin, 'post', `/admin/campaigns/${campaign._id}/reject`, { reason: 'Fiche à compléter' });
    expect((await Notification.findOne({ user: owner.id, type: 'campaign_rejected' }).lean()).message).toContain('Fiche à compléter');
  });

  it('stops when the resto changes hands, and leaves with the account', async () => {
    const [admin, real, viewer] = await Promise.all([member({ role: 'admin' }), member({ role: 'restaurateur' }), member()]);
    const campaign = await run();
    const dispute = await Dispute.create({ resto: star._id, challenger: real.id, against: [owner.id], siret: '73282932000074', company_name: 'Sam SARL', message: 'C’est mon restaurant' });
    await seen(viewer, (await adIn(viewer, `q=italien&${near}`)).ad);
    await call(admin, 'post', `/admin/disputes/${dispute._id}/resolve`, { outcome: 'transfer', note: 'Preuve reçue' });
    expect((await Campaign.findById(campaign._id)).status).toBe('ended');
    expect((await call(viewer, 'get', '/users/me/export')).body.sponsored_seen).toHaveLength(1);
    await call(viewer, 'delete', '/users/me', { password: 'motdepasse123' });
    expect(await AdView.countDocuments()).toBe(0);
  });
});
