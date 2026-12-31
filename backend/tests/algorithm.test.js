const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
const app = require('../src/app');
const Cuisine = require('../src/models/Cuisine');
const Follow = require('../src/models/Follow');
const List = require('../src/models/List');
const Resto = require('../src/models/Resto');
const RestoStat = require('../src/models/RestoStat');
const Review = require('../src/models/Review');
const SearchStat = require('../src/models/SearchStat');
const Signal = require('../src/models/Signal');
const User = require('../src/models/User');
const Visit = require('../src/models/Visit');
const { recomputeInsideRating } = require('../src/services/ratings');
const { clearSearchLimit } = require('../src/services/signals');
const { dayKey } = require('../src/services/stats');
const { signToken } = require('../src/services/tokens');
const { forgetTastes } = require('../src/services/tastes');
const { clearTrends } = require('../src/services/trends');
const { clearVocabulary } = require('../src/services/vocabulary');

let mongod;
let cuisine;
let n = 0;
const as = (t) => ({ Authorization: `Bearer ${t}` });
const fresh = () => {
  forgetTastes();
  clearTrends();
  clearVocabulary();
};

async function member() {
  n += 1;
  const name = `membre${n}`; // sans passer par l'inscription, limitée par adresse IP
  const user = await User.create({ username: name, mail: `${name}@test.local`, password: 'motdepasse123' });
  return { token: signToken(user), id: user._id, name };
}
const resto = (name, type, extra = {}) =>
  Resto.create({ name, location: { street: '1 rue Test', city: 'Paris', state: 'IDF', zip: '75001' }, cuisines: type ? [cuisine[type]] : [], halal_certificate: true, ...extra });
const review = (user, r, rating) => Review.create({ user: user.id, resto: r._id, rating });
const feed = async (user, query = '') => {
  const req = request(app).get(`/api/feed?limit=30${query}`);
  const res = await (user ? req.set(as(user.token)) : req);
  expect(res.status).toBe(200);
  return res.body;
};
const names = (page) => page.items.map((r) => r.name);
const call = (user, method, url, body) => request(app)[method](`/api${url}`).set(as(user.token)).send(body);

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Resto.init(), User.init(), Signal.init(), SearchStat.init(), RestoStat.init()]);
  const docs = await Cuisine.create(['Japonaise', 'Italienne', 'Turque', 'Indienne'].map((cuisine_name) => ({ cuisine_name })));
  cuisine = Object.fromEntries(docs.map((c) => [c.cuisine_name, c._id]));
});
beforeEach(async () => {
  await Promise.all([Resto, Review, Visit, List, Follow, Signal, SearchStat, RestoStat].map((M) => M.deleteMany({})));
  clearSearchLimit();
  fresh();
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

describe('the feed learns from what people do', () => {
  it('puts first the cuisines of restos rated highly, and says why', async () => {
    const user = await member();
    const [loved] = await Promise.all([resto('Chez Aiko', 'Japonaise'), resto('Sakura', 'Japonaise'), resto('Roma', 'Italienne'), resto('Delhi', 'Indienne')]);
    await review(user, loved, 5);
    const page = await feed(user);
    expect(page.items[0]).toMatchObject({ name: 'Sakura', why: { type: 'liked', name: 'Chez Aiko' } });
  });

  it('moves away from what was disliked', async () => {
    const user = await member();
    const [bad] = await Promise.all([resto('Mauvais', 'Italienne'), resto('Roma', 'Italienne'), resto('Delhi', 'Indienne')]);
    await review(user, bad, 1);
    const list = names(await feed(user));
    expect(list[0]).toBe('Delhi');
    expect(list.at(-1)).toBe('Mauvais');
  });

  it('learns from searches, without keeping the sentence', async () => {
    const user = await member();
    await Promise.all([resto('Roma', 'Italienne'), resto('Sakura', 'Japonaise', { tags: ['halal', 'ramen'] })]);
    clearVocabulary();
    for (let i = 0; i < 4; i += 1) expect((await call(user, 'post', '/feed/search', { q: 'ramen halal avec Zoé' })).status).toBe(204);
    const kept = await Signal.find({ user: user.id }).lean();
    expect(kept.map((s) => s.kind).sort()).toEqual(['cuisine', 'tag']);
    expect(JSON.stringify(kept)).not.toMatch(/halal|zoé/i);
    expect((await feed(user)).items[0]).toMatchObject({ name: 'Sakura', why: { type: 'searched', name: 'Japonaise' } });
  });

  it('never describes someone by a keyword about religion or health', async () => {
    const user = await member();
    const loved = await resto('Sakura', 'Japonaise', { tags: ['Halal', 'accessible PMR', 'sans gluten', 'terrasse'] });
    await review(user, loved, 5);
    const { body } = await call(user, 'get', '/feed/tastes');
    expect(body.tags.map((t) => t.name)).toEqual(['terrasse']);
  });

  it('prefers the usual area when no position is given', async () => {
    const user = await member();
    const lyon = { location: { street: '1 rue A', city: 'Lyon', state: 'ARA', zip: '69003' } };
    const [known] = await Promise.all([resto('Connu', null, lyon), resto('Paris A', null), resto('Lyon B', null, lyon)]);
    await review(user, known, 5);
    expect(names(await feed(user))[0]).toBe('Lyon B');
  });

  it('gives less weight to a rating based on a single review', async () => {
    const [one, many] = await Promise.all([resto('Un seul avis', null), resto('Valeur sûre', null)]);
    const people = await Promise.all(Array.from({ length: 12 }, member));
    await review(people[0], one, 5);
    await Promise.all(people.map((p) => review(p, many, 4.5)));
    await Promise.all([recomputeInsideRating(one._id), recomputeInsideRating(many._id)]);
    expect(names(await feed(null))[0]).toBe('Valeur sûre');
  });

  it('ticking every cuisine says little: real behaviour takes over', async () => {
    const user = await member();
    const [loved] = await Promise.all([resto('Chez Aiko', 'Japonaise'), resto('Sakura', 'Japonaise'), resto('Roma', 'Italienne')]);
    const extra = await Cuisine.insertMany(Array.from({ length: 30 }, (_, i) => ({ cuisine_name: `Autre ${i}` })));
    await call(user, 'put', '/users/me/preferences', { cuisines: [...Object.values(cuisine), ...extra.map((c) => c._id)] });
    await review(user, loved, 5);
    expect(names(await feed(user))[0]).toBe('Sakura');
    await Cuisine.deleteMany({ cuisine_name: /^Autre/ });
  });
});

describe('reactivity', () => {
  it('takes a new action into account at the next opening of the feed', async () => {
    const user = await member();
    const [a] = await Promise.all([resto('Chez Aiko', 'Japonaise'), resto('Sakura', 'Japonaise'), resto('Roma', 'Italienne', { verified: true })]);
    expect(names(await feed(user))[0]).toBe('Roma');
    const { items } = (await call(user, 'get', '/lists')).body;
    await call(user, 'post', `/lists/${items[0]._id}/restos`, { resto: a._id });
    expect(names(await feed(user))[0]).toBe('Sakura');
  });
});

describe('variety and freshness', () => {
  it('keeps the same order from page to page, without duplicates, even after restos were shown', async () => {
    const user = await member();
    await Promise.all(Array.from({ length: 25 }, (_, i) => resto(`Resto ${i}`, i % 2 ? 'Japonaise' : 'Italienne')));
    const first = (await call(user, 'get', '/feed?limit=8')).body;
    await call(user, 'post', '/feed/seen', { items: first.items.map((r) => ({ resto: r._id })) });
    fresh();
    const all = [...names(first)];
    for (let page = 2; page <= first.pages; page += 1) all.push(...names((await call(user, 'get', `/feed?limit=8&page=${page}&feed=${first.feed}`)).body));
    expect(all).toHaveLength(25);
    expect(new Set(all).size).toBe(25);
  });

  it('lets others through when a resto was shown several times without interest', async () => {
    const user = await member();
    const [a] = await Promise.all([resto('Toujours là', null, { verified: true }), resto('Nouveau', null)]);
    expect(names(await feed(user))[0]).toBe('Toujours là');
    for (let i = 0; i < 4; i += 1) await call(user, 'post', '/feed/seen', { items: [{ resto: a._id, why: 'near' }] });
    fresh();
    expect(names(await feed(user))[0]).toBe('Nouveau');
  });

  it('does not chain the same cuisine or the same brand, and slips in a discovery', async () => {
    const user = await member();
    await Promise.all([
      ...Array.from({ length: 10 }, (_, i) => resto(`Sushi ${i}`, 'Japonaise')),
      ...Array.from({ length: 3 }, () => resto('Grande Chaîne', 'Japonaise', { verified: true })),
      resto('Delhi', 'Indienne'),
    ]);
    await call(user, 'put', '/users/me/preferences', { cuisines: [cuisine.Japonaise] });
    const page = await feed(user);
    expect(names(page).slice(0, 5).filter((x) => x === 'Grande Chaîne')).toHaveLength(1);
    expect(page.items[5]).toMatchObject({ name: 'Delhi', why: { type: 'discover' } });
  });
});

describe('people around', () => {
  it('shows what followed members loved, but nothing from a private journal', async () => {
    const [user, friend] = await Promise.all([member(), member()]);
    const [secret, shared] = await Promise.all([resto('Secret', null), resto('Partagé', null)]);
    await Follow.create([{ follower: user.id, member: friend.id }, { follower: friend.id, member: user.id }]);
    await User.updateOne({ _id: friend.id }, { $set: { 'profile.journal_visibility': 'private' } });
    await Visit.create({ user: friend.id, resto: secret._id, day: '2026-12-01', rating: 5 });
    await review(friend, shared, 5);
    const { items } = await feed(user);
    expect(items[0]).toMatchObject({ name: 'Partagé', why: { type: 'friend', name: friend.name } });
    expect(items[1].why).toBeUndefined();
  });

  it('suggests what people with the same tastes liked, only when there are several of them', async () => {
    const people = await Promise.all(Array.from({ length: 3 }, member));
    const [a, b, gem, solo] = await Promise.all(['A', 'B', 'Pépite', 'Un seul fan'].map((x) => resto(x, null)));
    for (const p of people) await Promise.all([review(p, a, 5), review(p, b, 5)]);
    await Promise.all([review(people[1], gem, 5), review(people[2], gem, 4), review(people[1], solo, 5)]);
    const why = Object.fromEntries((await feed(people[0])).items.map((r) => [r.name, r.why?.type]));
    expect(why['Pépite']).toBe('similar');
    expect(why['Un seul fan']).toBeUndefined();
    await User.updateOne({ _id: people[1].id }, { $set: { learning: false } });
    fresh();
    expect((await feed(people[0])).items.some((r) => r.why?.type === 'similar')).toBe(false);
  });
});

describe('« pas pour moi » and control', () => {
  it('hides a resto from the feed but not from the search, and can be undone', async () => {
    const user = await member();
    const [r] = await Promise.all([resto('Caché', null), resto('Autre', null)]);
    expect((await call(user, 'put', `/feed/hidden/restos/${r._id}`)).status).toBe(204);
    expect(names(await feed(user))).toEqual(['Autre']);
    expect((await call(user, 'get', '/restos?q=Caché')).body.total).toBe(1);
    expect((await call(user, 'get', '/feed/tastes')).body.hidden.map((x) => x.name)).toEqual(['Caché']);
    await call(user, 'delete', `/feed/hidden/restos/${r._id}`);
    expect(names(await feed(user))).toHaveLength(2);
  });

  it('avoids a muted cuisine', async () => {
    const user = await member();
    await Promise.all([resto('Roma', 'Italienne', { verified: true }), resto('Delhi', 'Indienne')]);
    expect(names(await feed(user))[0]).toBe('Roma');
    await call(user, 'put', `/feed/hidden/cuisines/${cuisine.Italienne}`);
    expect(names(await feed(user))[0]).toBe('Delhi');
    expect((await call(user, 'get', '/feed/tastes')).body.avoided).toMatchObject([{ name: 'Italienne', what: 'cuisines' }]);
  });

  it('stops learning and forgets on request', async () => {
    const user = await member();
    const r = await resto('Sakura', 'Japonaise');
    await call(user, 'post', `/restos/${r._id}/events`, { type: 'view' });
    expect(await Signal.countDocuments({ user: user.id })).toBe(1);
    const res = await call(user, 'put', '/feed/learning', { enabled: false });
    expect(res.body.user.learning).toBe(false);
    expect(await Signal.countDocuments({ user: user.id })).toBe(0);
    await call(user, 'post', '/feed/seen', { items: [{ resto: r._id }] });
    await call(user, 'post', '/feed/search', { q: 'japonais' });
    expect(await Signal.countDocuments({ user: user.id })).toBe(0);
    await review(user, r, 5);
    expect((await call(user, 'get', '/feed/tastes')).body).toMatchObject({ learning: false, cuisines: [] });
    await call(user, 'put', '/feed/learning', { enabled: true });
    expect((await call(user, 'get', '/feed/tastes')).body.cuisines[0].name).toBe('Japonaise');
  });

  it('gives the data back and deletes it with the account', async () => {
    const user = await member();
    const r = await resto('Sakura', 'Japonaise');
    await call(user, 'put', `/feed/hidden/restos/${r._id}`);
    expect((await call(user, 'get', '/users/me/export')).body.feed_learning).toHaveLength(1);
    expect((await call(user, 'delete', '/users/me', { password: 'motdepasse123' })).status).toBe(204);
    expect(await Signal.countDocuments({ user: user.id })).toBe(0);
  });

  it('needs an account, and refuses unknown targets', async () => {
    expect((await request(app).get('/api/feed/tastes')).status).toBe(401);
    expect((await request(app).put('/api/feed/learning').send({ enabled: false })).status).toBe(401);
    const user = await member();
    expect((await call(user, 'put', `/feed/hidden/restos/${user.id}`)).status).toBe(404);
    expect((await call(user, 'put', '/feed/hidden/autre/x')).status).toBe(404);
    expect((await call(user, 'put', '/feed/learning', { enabled: 'non' })).status).toBe(400);
    expect((await call(user, 'post', '/feed/seen', { items: [null, { resto: { $gt: '' } }] })).status).toBe(204);
    expect(await Signal.countDocuments({ user: user.id })).toBe(0);
  });
});

describe('trends', () => {
  it('ranks cuisines by what people really look for, and flags what is rising', async () => {
    await Promise.all([...Array.from({ length: 4 }, (_, i) => resto(`Roma ${i}`, 'Italienne')), resto('Delhi', 'Indienne')]);
    expect((await request(app).get('/api/trends')).body.cuisines[0].name).toBe('Italienne');
    const search = (type, days, count) => SearchStat.create({ day: dayKey(new Date(Date.now() - days * 86_400_000)), kind: 'cuisine', ref: cuisine[type], count });
    await Promise.all([search('Indienne', 0, 12), search('Italienne', 1, 8), search('Italienne', 15, 20)]);
    clearTrends();
    expect((await request(app).get('/api/trends')).body.cuisines[0]).toMatchObject({ name: 'Indienne', rising: true, count: 1 });
    expect((await request(app).get('/api/trends')).body.cuisines[1]).toEqual(expect.not.objectContaining({ rising: true }));
  });

  it('counts one search per person and per day', async () => {
    const user = await member();
    await resto('Delhi', 'Indienne');
    for (let i = 0; i < 3; i += 1) await call(user, 'post', '/feed/search', { cuisines: ['Indienne'] });
    expect(await SearchStat.find().lean()).toMatchObject([{ kind: 'cuisine', count: 1 }]);
  });

  it('calls a resto trending when several people are interested, never because of one', async () => {
    const [a, b] = await Promise.all([member(), member()]);
    const [solo, hot] = await Promise.all([resto('Fan unique', null), resto('En vogue', null, { geo: { coordinates: [2.35, 48.85] } }), resto('Calme', null)]);
    await RestoStat.create({ resto: solo._id, day: dayKey(new Date()), views: 4, saves: 5 });
    await Promise.all([a, b].map((u) => Visit.create({ user: u.id, resto: hot._id, day: dayKey(new Date()), rating: 5 })));
    const res = await request(app).get('/api/trends');
    expect(res.body.restos.map((r) => r.name)).toEqual(['En vogue']);
    expect((await request(app).get('/api/trends?lat=45.75&lng=4.85')).body.restos).toEqual([]);
    expect((await request(app).get('/api/trends?lat=48.86&lng=2.35')).body.restos).toHaveLength(1);
    const page = await feed(null, '&trending=1');
    expect(page.items).toMatchObject([{ name: 'En vogue', why: { type: 'trending' } }]);
  });

  it('counts a resto added to a list once per person', async () => {
    const user = await member();
    const r = await resto('Delhi', 'Indienne');
    const { items } = (await call(user, 'get', '/lists')).body;
    for (const l of items) await call(user, 'post', `/lists/${l._id}/restos`, { resto: r._id });
    expect(await RestoStat.findOne({ resto: r._id }).lean()).toMatchObject({ saves: 1 });
  });
});

// Des personnes inventées, aux goûts cachés, utilisent l'appli : leur fil doit leur ressembler bien plus que celui d'un inconnu
describe('quality on simulated people', () => {
  it('finds the hidden tastes from a handful of actions', async () => {
    const types = ['Japonaise', 'Italienne', 'Turque', 'Indienne'];
    const extra = await Cuisine.create(Array.from({ length: 6 }, (_, i) => ({ cuisine_name: `Style ${i}` })));
    const all = [...types.map((t) => cuisine[t]), ...extra.map((c) => c._id)];
    const restos = await Resto.insertMany(Array.from({ length: 300 }, (_, i) => ({ name: `R${i}`, location: { street: 'x', city: 'Paris', state: 'IDF', zip: '75001' }, cuisines: [all[i % 10]], price_range: ['€', '€€', '€€€'][i % 3], halal_certificate: true })));
    const people = await Promise.all(Array.from({ length: 10 }, member));
    const share = (page, love) => page.items.slice(0, 10).filter((r) => love.includes(r.cuisines[0])).length / 10;
    let [mine, stranger, worst] = [0, 0, 0];
    for (const [i, person] of people.entries()) {
      const love = [all[i], all[(i + 3) % 10]].map(String);
      const hate = String(all[(i + 5) % 10]);
      // dix restos au hasard : ouverts, notés ou non selon leurs goûts
      for (let k = 0; k < 10; k += 1) {
        const r = restos[(i * 37 + k * 31) % 300];
        const type = String(r.cuisines[0]);
        if (love.includes(type)) await review(person, r, 5);
        else if (type === hate) await review(person, r, 1);
        else await Signal.create({ user: person.id, kind: 'resto', ref: r._id, seen: 3, seen_at: new Date(), at: new Date() });
      }
      const page = await feed(person);
      mine += share(page, love) / people.length;
      worst += share(page, [hate]) / people.length;
      stranger += share(await feed(null), love) / people.length;
    }
    console.info(`Fil : ${Math.round(mine * 100)} % de cuisines aimées dans les 10 premiers, contre ${Math.round(stranger * 100)} % sans apprentissage`);
    expect(mine).toBeGreaterThan(0.7);
    expect(mine).toBeGreaterThan(2.5 * stranger);
    expect(worst).toBe(0);
    await Cuisine.deleteMany({ cuisine_name: /^Style/ });
  });
});
