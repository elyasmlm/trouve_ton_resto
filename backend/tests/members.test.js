const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
const app = require('../src/app');
const Follow = require('../src/models/Follow');
const List = require('../src/models/List');
const Notification = require('../src/models/Notification');
const Resto = require('../src/models/Resto');
const Review = require('../src/models/Review');
const User = require('../src/models/User');
const Visit = require('../src/models/Visit');

let mongod;
let who;
let restos;
const as = (n) => (n ? { Authorization: `Bearer ${who[n].token}` } : {});
const get = (url, by) => request(app).get(url).set(as(by));
const log = (by, body) => request(app).post('/api/journal').set(as(by)).send(body);
const follow = (by, name, method = 'put') => request(app)[method](`/api/members/${name}/follow`).set(as(by));
const edit = (by, body) => request(app).patch('/api/users/me/profile').set(as(by)).send(body);

async function signup(name, role) {
  const res = await request(app).post('/api/auth/register').send({ username: name, mail: `${name.replace(/\W/g, '')}@test.local`, password: 'motdepasse123' });
  if (role) await User.updateOne({ _id: res.body.user._id }, { role });
  return { token: res.body.token, id: res.body.user._id };
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([User.init(), Resto.init(), Follow.init(), Visit.init(), Review.init()]);
  who = { lea: await signup('lea'), tom: await signup('tom'), max: await signup('max'), root: await signup('root', 'admin'), odd: await signup('Zoé & co/1') };
  const location = { street: '1 rue A', city: 'Paris', state: 'IDF', zip: '75001' };
  restos = await Resto.create(['A', 'B', 'C', 'D', 'E'].map((n) => ({ name: `Resto ${n}`, location, vegan: true })));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await Promise.all([Follow.deleteMany({}), Visit.deleteMany({}), Notification.deleteMany({}), Review.deleteMany({}), User.updateMany({}, { $unset: { profile: '' } }), List.updateMany({}, { restos: [] })]);
});

describe('journal', () => {
  it('logs meals, several times for the same resto, and tidies the lists', async () => {
    const list = (type) => List.findOne({ user: who.lea.id, type }).lean();
    await List.updateOne({ user: who.lea.id, type: 'wishlist' }, { restos: [restos[0]._id] });
    const res = await log('lea', { resto: restos[0]._id, day: '2026-03-01', rating: 4.5, note: 'Top', with: ['Sam'], again: true });
    expect(res.status).toBe(201);
    expect(res.body.visit).toMatchObject({ day: '2026-03-01', rating: 4.5, with: ['Sam'], again: true, resto: { name: 'Resto A' } });
    expect((await log('lea', { resto: restos[0]._id })).status).toBe(201);
    expect(await Visit.countDocuments()).toBe(2);
    expect((await list('eatenlist')).restos.map(String)).toEqual([restos[0].id]);
    expect((await list('wishlist')).restos).toHaveLength(0);
  });

  it('refuses impossible entries', async () => {
    const resto = restos[0]._id;
    for (const bad of [{ day: '2999-01-01' }, { day: '2026-02-30' }, { day: 'hier' }, { rating: 7 }, { rating: 4.3 }, { with: 'Sam' }, { with: ['x'.repeat(41)] }]) expect((await log('lea', { resto, ...bad })).status).toBe(400);
    expect((await log('lea', { resto: new mongoose.Types.ObjectId() })).status).toBe(404);
    expect((await request(app).post('/api/journal').send({ resto })).status).toBe(401);
  });

  it('is edited and deleted by its author only', async () => {
    const { _id } = (await log('lea', { resto: restos[0]._id, rating: 3 })).body.visit;
    const patch = (by, body) => request(app).patch(`/api/journal/${_id}`).set(as(by)).send(body);
    expect((await patch('tom', { rating: 1 })).status).toBe(404);
    expect((await patch('lea', { rating: null, note: 'Revu' })).body.visit).toMatchObject({ note: 'Revu' });
    expect((await Visit.findById(_id)).rating).toBeUndefined();
    expect((await request(app).delete(`/api/journal/${_id}`).set(as('tom'))).status).toBe(404);
    expect((await request(app).delete(`/api/journal/${_id}`).set(as('lea'))).status).toBe(204);
  });

  it('is for friends only by default, then as its author decides', async () => {
    await log('lea', { resto: restos[0]._id, with: ['Sam'] });
    const read = async (by) => (await get('/api/members/lea/journal', by)).status;
    expect(await read()).toBe(403);
    await follow('tom', 'lea');
    expect(await read('tom')).toBe(403); // la suivre ne suffit pas
    await follow('lea', 'tom');
    expect(await read('tom')).toBe(200);
    const [seen] = (await get('/api/members/lea/journal', 'tom')).body.items;
    expect(seen).not.toHaveProperty('with'); // les prénoms restent entre soi
    expect((await get('/api/members/lea/journal', 'lea')).body.items[0].with).toEqual(['Sam']);
    await edit('lea', { journal_visibility: 'private' });
    expect(await read('tom')).toBe(403);
    expect((await get('/api/members/lea', 'tom')).body.journal).toBeNull();
    await edit('lea', { journal_visibility: 'public' });
    expect(await read()).toBe(200);
  });
});

describe('profile', () => {
  it('shows what the member chose, never private data', async () => {
    await edit('lea', { bio: 'Fan de burgers', city: 'Lyon', links: ['https://instagram.com/lea'], favorites: [restos[1]._id, restos[0]._id] });
    await request(app).post(`/api/restos/${restos[0]._id}/reviews`).set(as('lea')).send({ rating: 5 });
    const { body } = await get('/api/members/lea');
    expect(body.member.profile).toEqual({ bio: 'Fan de burgers', city: 'Lyon', links: ['https://instagram.com/lea'] });
    expect(body.favorites.map((r) => r.name)).toEqual(['Resto B', 'Resto A']);
    expect(body.counts).toMatchObject({ reviews: 1, restos: 1, followers: 0 });
    expect(JSON.stringify(body)).not.toMatch(/@test\.local|password|preferences|token/);
    expect((await get('/api/members/lea/reviews')).body.items[0]).toMatchObject({ rating: 5, resto: { name: 'Resto A' } });
  });

  it('validates the fields', async () => {
    const five = restos.map((r) => r._id);
    for (const bad of [{ bio: 'x'.repeat(301) }, { bio: 3 }, { links: ['javascript:alert(1)'] }, { links: ['http://a.fr'] }, { links: ['https://a.fr', 'https://b.fr', 'https://c.fr', 'https://d.fr'] }, { favorites: five }, { favorites: [five[0], five[0]] }, { journal_visibility: 'tous' }]) expect((await edit('lea', bad)).status).toBe(400);
    await edit('lea', { bio: 'Salut' });
    expect((await edit('lea', { bio: '' })).body.user.profile?.bio).toBeUndefined();
  });

  it('works with any username, and answers 404 for strangers', async () => {
    expect((await get(`/api/members/${encodeURIComponent('Zoé & co/1')}`)).status).toBe(200);
    expect((await get('/api/members/personne')).status).toBe(404);
  });

  it('can be reported; only its content is erased', async () => {
    await edit('tom', { bio: 'Insultes' });
    expect((await request(app).post('/api/reports').set(as('lea')).send({ type: 'user', target: who.tom.id, reason: 'inappropriate' })).status).toBe(201);
    const [item] = (await get('/api/admin/reports', 'root')).body.items;
    expect(item).toMatchObject({ type: 'user', content: { username: 'tom' } });
    expect((await request(app).post(`/api/admin/reports/${item.id}/resolve`).set(as('root')).send({ action: 'remove' })).status).toBe(200);
    expect((await get('/api/members/tom')).body.member.profile).toEqual({});
  });
});

describe('following', () => {
  it('tells the member once', async () => {
    expect((await follow('tom', 'lea')).body.relation).toEqual({ me: false, following: true, follows_you: false, friends: false });
    await follow('tom', 'lea', 'delete');
    await follow('tom', 'lea');
    await follow('tom', 'lea');
    expect(await Follow.countDocuments()).toBe(1);
    expect(await Notification.countDocuments({ type: 'new_follower' })).toBe(1);
    expect((await follow('lea', 'lea')).status).toBe(400);
    expect((await get('/api/members/lea/followers', 'lea')).body.items.map((m) => m.username)).toEqual(['tom']);
    expect((await get('/api/members/lea/followers')).status).toBe(401);
  });

  it('lets you remove a follower', async () => {
    await follow('tom', 'lea');
    await request(app).delete('/api/members/tom/follower').set(as('lea'));
    expect(await Follow.countDocuments()).toBe(0);
  });

  it('gathers what followed members do, respecting each journal', async () => {
    await Promise.all([follow('lea', 'tom'), follow('lea', 'max'), follow('tom', 'lea')]);
    await log('tom', { resto: restos[0]._id, note: 'entre amis' }); // ami : visible
    await log('max', { resto: restos[1]._id, note: 'pas ami' }); // ne suit pas lea : caché
    await request(app).post(`/api/restos/${restos[2]._id}/reviews`).set(as('max')).send({ rating: 4, comment: 'avis public' });
    const { items } = (await get('/api/activity', 'lea')).body;
    expect(items.map((i) => [i.type, i.member.username, i.note])).toEqual([['review', 'max', 'avis public'], ['visit', 'tom', 'entre amis']]);
    expect(items[1]).not.toHaveProperty('with');
    expect((await get(`/api/activity?before=${encodeURIComponent(items[0].at)}`, 'lea')).body.items).toHaveLength(1);
  });

  it('quotes, on a resto, the member I follow who liked it', async () => {
    const names = Object.keys(who);
    const [me, friend] = names;
    const resto = await Resto.findOne();
    const quote = async (by) => (await get(`/api/restos/${resto._id}`, by)).body.resto.friend_review;
    await Follow.deleteMany({});
    await Review.deleteMany({});
    const review = await Review.create({ resto: resto._id, user: who[friend].id, rating: 5, comment: 'Le fatteh !' });
    expect(await quote(me)).toBeUndefined();
    await follow(me, friend);
    expect(await quote(me)).toMatchObject({ user: { username: friend }, rating: 5, comment: 'Le fatteh !' });
    expect(await quote()).toBeUndefined();
    await review.updateOne({ rating: 2 });
    expect(await quote(me)).toBeUndefined();
  });

  it('searches members by the start of their name', async () => {
    expect((await get('/api/members?q=LE', 'tom')).body.items.map((m) => m.username)).toEqual(['lea']);
    expect((await get('/api/members?q=.*', 'tom')).body.items).toEqual([]);
    expect((await get('/api/members?q=le')).status).toBe(401);
  });
});

it('forgets everything with the account', async () => {
  const gone = await signup('gone');
  who.gone = gone;
  await Promise.all([follow('gone', 'lea'), follow('lea', 'gone')]);
  await log('gone', { resto: restos[0]._id });
  expect((await get('/api/users/me/export', 'gone')).body).toMatchObject({ journal: [{ day: expect.any(String) }], following: ['lea'] });
  await request(app).delete('/api/users/me').set(as('gone')).send({ password: 'motdepasse123' });
  expect(await Follow.countDocuments()).toBe(0);
  expect(await Visit.countDocuments()).toBe(0);
  expect(await Notification.countDocuments({ 'data.follower': new mongoose.Types.ObjectId(gone.id) })).toBe(0);
});
