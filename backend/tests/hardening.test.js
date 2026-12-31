const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
const app = require('../src/app');
const Challenge = require('../src/models/Challenge');
const Claim = require('../src/models/Claim');
const List = require('../src/models/List');
const Photo = require('../src/models/Photo');
const Resto = require('../src/models/Resto');
const Review = require('../src/models/Review');
const User = require('../src/models/User');
const { visitorOf } = require('../src/middleware/rateLimit');
const live = require('../src/services/live');
const { signToken } = require('../src/services/tokens');

let mongod;
let n = 0;

const as = (u) => ({ Authorization: `Bearer ${signToken(u)}` });
const account = (extra) => User.create({ username: `compte${(n += 1)}`, mail: `c${n}@test.local`, password: 'motdepasse123', ...extra });
const resto = (extra) => Resto.create({ name: 'Chez Test', location: { street: '1 rue Test', city: 'Paris', state: 'IDF', zip: '75000' }, vegan: true, ...extra });
const register = (username, mail = `n${(n += 1)}@test.local`) => request(app).post('/api/auth/register').send({ username, mail, password: 'motdepasse123' });

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([User.init(), Resto.init(), List.init()]);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

it('is not frozen by a huge mail address', async () => {
  const mail = `a@${'.'.repeat(150_000)}@`;
  const start = Date.now();
  expect((await register('toto', mail)).status).toBe(400);
  expect((await request(app).post('/api/auth/forgot-password').send({ mail })).status).toBe(400);
  expect(Date.now() - start).toBeLessThan(1500);
});

it('refuses usernames that hide characters or pose as the team', async () => {
  for (const name of ['Lea\u200B', 'zz\u202Eael', 'le\u3164a', 'Admin', 'M\u00F3derateur', 'Trouve Ton Resto', '\u00C9quipe TTR', 'Support']) expect((await register(name)).status).toBe(400);
  expect((await register('Chez Zo\u00E9 & fils')).status).toBe(201);
  expect((await register('Adminette')).status).toBe(201);
});

it('takes as long for an unknown address as for a wrong password', async () => {
  const user = await account();
  const time = async (mail) => {
    const start = performance.now();
    await request(app).post('/api/auth/login').send({ mail, password: 'mauvais' });
    return performance.now() - start;
  };
  const known = Math.min(await time(user.mail), await time(user.mail));
  const unknown = Math.min(await time('personne@test.local'), await time('personne@test.local'));
  expect(unknown).toBeGreaterThan(known / 3);
});

it('counts a whole IPv6 block as one visitor', () => {
  const of = (ip) => visitorOf({ ip });
  expect(of('2001:db8:1:2::1')).toBe(of('2001:0db8:1:2:ffff:1:2:3'));
  expect(of('2001:db8:1:2::1')).not.toBe(of('2001:db8:1:3::1'));
  expect(of('::ffff:10.0.0.1')).toBe('10.0.0.1');
  expect(of('10.0.0.2')).toBe('10.0.0.2');
});

it('keeps daily and total limits under simultaneous requests', async () => {
  const user = await account();
  const send = (i) => request(app).post('/api/restos').set(as(user)).send({ name: `Resto ${i}`, vegan: true, location: { street: 'a', city: 'b', state: 'c', zip: '1' } });
  const results = await Promise.all(Array.from({ length: 16 }, (_, i) => send(i)));
  expect(results.filter((r) => r.status === 201)).toHaveLength(10);
  expect(results.filter((r) => r.status === 429)).toHaveLength(6);
});

it('allows five tries per code, even simultaneous', async () => {
  const user = await account({ role: 'restaurateur' });
  const claim = await Claim.create({ user: user._id, resto: (await resto())._id, siret: '73282932000074', company_name: 'Test' });
  await request(app).post(`/api/claims/${claim._id}/verification`).set(as(user)).send({ channel: 'email', target: 'resto@test.local' });
  const challenge = await Challenge.findOne({ ref: claim._id });
  const { confirmChallenge } = require('../src/services/challenges');
  const tries = await Promise.allSettled(Array.from({ length: 30 }, () => confirmChallenge(challenge, 'abcdef', user._id)));
  expect(tries.filter((t) => t.reason?.status === 400)).toHaveLength(5);
});

it('does not say who added, owns or shares things', async () => {
  const [author, owner, reader] = [await account(), await account(), await account()];
  const r = await resto({ added_by: author._id, siret: '73282932000074' });
  await Review.create({ resto: r._id, user: reader._id, rating: 4, reply: { text: 'Merci', user: owner._id, date: new Date() } });
  const list = await List.create({ user: author._id, name: 'Publique', is_public: true, restos: [r._id], collaborators: [reader._id] });
  const get = async (url, who) => (await request(app).get(url).set(who ? as(who) : {})).body;
  for (const body of [await get(`/api/restos/${r._id}`), await get('/api/restos?city=Paris'), await get('/api/feed?city=Paris'), await get(`/api/lists/${list._id}`), await get(`/api/restos/${r._id}/reviews`)]) {
    const text = JSON.stringify(body);
    expect(text).toContain(String(r._id));
    expect(text).not.toMatch(/siret|added_by|search_norm/);
    expect(text).not.toContain(String(owner._id));
  }
  expect((await get(`/api/lists/${list._id}`)).list.collaborators).toEqual([]);
  expect((await get(`/api/lists/${list._id}`, reader)).list.collaborators).toHaveLength(1);
  expect((await get(`/api/restos/${r._id}`, author)).resto.added_by).toBe(String(author._id));
});

it('hides reviews and photos of a refused resto', async () => {
  const user = await account();
  const r = await resto({ status: 'rejected' });
  await Photo.create({ resto: r._id, user: user._id, url: 'https://exemple.fr/a.jpg' });
  for (const what of ['reviews', 'photos', 'ratings']) expect((await request(app).get(`/api/restos/${r._id}/${what}`)).status).toBe(404);
  expect((await request(app).post(`/api/restos/${r._id}/reviews`).set(as(user)).send({ rating: 5 })).status).toBe(404);
});

it('bounds what can be written on a page', async () => {
  const user = await account();
  const r = await resto({ added_by: user._id });
  const patch = async (body) => (await request(app).patch(`/api/restos/${r._id}`).set(as(user)).send(body)).status;
  expect(await patch({ tags: Array(31).fill('a') })).toBe(400);
  expect(await patch({ price_range: 'gratuit' })).toBe(400);
  expect(await patch({ location: { street: 'a'.repeat(201) } })).toBe(400);
  expect(await patch({ price_range: '€€', tags: ['terrasse'] })).toBe(200);
});

it('is never stored by a shared cache, and closes live connections with the session', async () => {
  const user = await account();
  expect((await request(app).get('/api/users/me').set(as(user))).headers['cache-control']).toBe('private, no-cache');
  const res = { set() {}, flushHeaders() {}, write() {}, on() {}, end: jest.fn() };
  live.join('g', user._id, res);
  await request(app).post('/api/auth/logout-all').set(as(user));
  expect(res.end).toHaveBeenCalled();
});
