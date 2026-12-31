const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
const app = require('../src/app');
const User = require('../src/models/User');
const Resto = require('../src/models/Resto');
const Review = require('../src/models/Review');
const List = require('../src/models/List');
const Notification = require('../src/models/Notification');

let mongod;
const as = (u) => ({ Authorization: `Bearer ${u.token}` });
const remove = (u, password) => request(app).delete('/api/users/me').set(as(u)).send({ password });

async function signup(name) {
  const res = await request(app).post('/api/auth/register').send({ username: name, mail: `${name}@test.local`, password: 'motdepasse123' });
  return { token: res.body.token, id: res.body.user._id };
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([User.init(), Resto.init(), Review.init(), List.init()]);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

describe('account data', () => {
  it('exports the data without any password', async () => {
    const lea = await signup('lea');
    const res = await request(app).get('/api/users/me/export').set(as(lea));
    expect(res.status).toBe(200);
    expect(res.body.account.mail).toBe('lea@test.local');
    expect(res.body.lists).toHaveLength(2);
    expect(JSON.stringify(res.body)).not.toMatch(/password|token_version/);
  });

  it('refuses a wrong password', async () => {
    const tom = await signup('tom');
    expect((await remove(tom, 'mauvais-mot')).status).toBe(403);
    expect(await User.exists({ _id: tom.id })).toBeTruthy();
  });

  it('erases the account and what it published, and keeps the rest', async () => {
    const gone = await signup('gone');
    const stays = await signup('stays');
    const resto = await Resto.create({ name: 'Chez Test', added_by: gone.id, location: { street: '1 rue Test', city: 'Paris', state: 'IDF', zip: '75001' } });
    for (const [who, rating] of [[gone, 1], [stays, 5]]) {
      await request(app).post(`/api/restos/${resto._id}/reviews`).set(as(who)).send({ rating });
    }
    const shared = await List.create({ user: stays.id, name: 'Amis', collaborators: [gone.id] });
    const review = await Review.findOne({ user: gone.id });
    await Notification.create({ user: stays.id, type: 'new_review', message: 'gone a donné son avis', data: { review: review._id } });

    expect((await remove(gone, 'motdepasse123')).status).toBe(204);

    expect(await User.exists({ _id: gone.id })).toBeNull();
    expect(await Review.countDocuments()).toBe(1);
    expect(await List.countDocuments({ user: gone.id })).toBe(0);
    expect((await List.findById(shared._id)).collaborators).toHaveLength(0);
    expect(await Notification.countDocuments({ message: /gone/ })).toBe(0);
    const after = await Resto.findById(resto._id);
    expect(after.added_by).toBeUndefined();
    expect(after.rating.inside_rating).toBe(5);
    expect((await request(app).get('/api/users/me').set(as(gone))).status).toBe(401);
  });

  it('does not delete an admin account', async () => {
    const boss = await signup('boss');
    await User.updateOne({ _id: boss.id }, { role: 'admin' });
    expect((await remove(boss, 'motdepasse123')).status).toBe(409);
  });
});
