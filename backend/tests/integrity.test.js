const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
const app = require('../src/app');
const User = require('../src/models/User');
const Resto = require('../src/models/Resto');
const Claim = require('../src/models/Claim');
const Report = require('../src/models/Report');
const Notification = require('../src/models/Notification');
const { signToken } = require('../src/services/tokens');

let mongod;
let member;
let owner;
let admin;

const location = { street: '1 rue Test', city: 'Paris', state: 'IDF', zip: '75000' };
const as = (u) => ({ Authorization: `Bearer ${signToken(u)}` });
const account = (username, extra) => User.create({ username, mail: `${username}@test.local`, password: 'motdepasse123', ...extra });
const resto = (extra) => Resto.create({ name: 'Chez Test', location, vegan: true, ...extra });

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([User.init(), Resto.init()]);
  [member, owner, admin] = [await account('lea'), await account('patron', { role: 'restaurateur' }), await account('chef', { role: 'admin' })];
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

describe('usernames', () => {
  it('cannot be copied by changing the case, at sign-up or later', async () => {
    const copy = await request(app).post('/api/auth/register').send({ username: 'LEA', mail: 'autre@test.local', password: 'motdepasse123' });
    expect(copy.status).toBe(409);
    expect((await request(app).patch('/api/users/me').set(as(owner)).send({ username: 'Lea' })).status).toBe(409);
  });

  it('can change case on its own account', async () => {
    const res = await request(app).patch('/api/users/me').set(as(member)).send({ username: 'Lea' });
    expect(res.body.user.username).toBe('Lea');
  });
});

describe('a refused resto', () => {
  it('is neither shown nor counted in lists, and comes back when restored', async () => {
    const [kept, refused] = [await resto(), await resto()];
    const list = (await request(app).post('/api/lists').set(as(member)).send({ name: 'Envies' })).body.list;
    for (const r of [kept, refused]) await request(app).post(`/api/lists/${list._id}/restos`).set(as(member)).send({ resto: r._id });
    const seen = async () => {
      const detail = (await request(app).get(`/api/lists/${list._id}`).set(as(member))).body;
      const inIndex = (await request(app).get('/api/lists').set(as(member))).body.items.find((l) => l._id === list._id);
      return [detail.restos.length, detail.list.count, inIndex.count];
    };
    expect(await seen()).toEqual([2, 2, 2]);
    await request(app).post(`/api/admin/restos/${refused._id}/reject`).set(as(admin)).send({ reason: 'Doublon' });
    expect(await seen()).toEqual([1, 1, 1]);
    expect((await request(app).post(`/api/lists/${list._id}/restos`).set(as(member)).send({ resto: refused._id })).status).toBe(404);
    await request(app).post(`/api/admin/restos/${refused._id}/restore`).set(as(admin));
    expect(await seen()).toEqual([2, 2, 2]);
  });

  it('is announced to its restaurateur, who can still open the page', async () => {
    const mine = await resto({ verified: true });
    await User.updateOne({ _id: owner._id }, { restos: [mine._id] });
    await request(app).post(`/api/admin/restos/${mine._id}/reject`).set(as(admin)).send({ reason: 'Adresse introuvable' });
    expect(await Notification.countDocuments({ user: owner._id, type: 'resto_rejected' })).toBe(1);
    expect((await request(app).get(`/api/restos/${mine._id}`).set(as(owner))).status).toBe(200);
    expect((await request(app).get(`/api/restos/${mine._id}`).set(as(member))).status).toBe(404);
    expect((await request(app).get('/api/claims/mine').set(as(owner))).body.restos[0].rejection_reason).toBe('Adresse introuvable');
  });
});

it('deleting a resto leaves nothing pointing to it', async () => {
  const gone = await resto();
  await User.updateOne({ _id: owner._id }, { restos: [gone._id] });
  await Claim.collection.insertOne({ user: member._id, resto: gone._id, status: 'pending' });
  await Report.create([{ reporter: member._id, type: 'resto', target: gone._id, resto: gone._id, reason: 'closed' }, { reporter: owner._id, type: 'resto', target: gone._id, resto: gone._id, reason: 'closed', status: 'resolved' }]);
  await Notification.create({ user: member._id, type: 'new_review', message: 'Un avis', data: { resto: gone._id } });
  expect((await request(app).delete(`/api/restos/${gone._id}`).set(as(admin))).status).toBe(204);
  expect((await User.findById(owner._id)).restos).toHaveLength(0);
  expect(await Claim.countDocuments({ resto: gone._id })).toBe(0);
  expect((await Report.find({ resto: gone._id })).map((r) => r.status)).toEqual(['resolved']); // déjà traité : compte dans les badges
  expect(await Notification.countDocuments({ 'data.resto': gone._id })).toBe(0);
});

it('answers clearly to simultaneous edits and to unreadable text', async () => {
  const shared = await resto({ added_by: member._id });
  const save = (name) => request(app).patch(`/api/restos/${shared._id}`).set(as(member)).send({ name, tags: [name] });
  const statuses = (await Promise.all(Array.from({ length: 6 }, (_, i) => save(`Nom ${i}`)))).map((r) => r.status);
  expect(statuses).toContain(200);
  expect(statuses.every((s) => s === 200 || s === 409)).toBe(true);
  expect((await request(app).get('/api/restos?city=%00')).status).toBe(400);
});
