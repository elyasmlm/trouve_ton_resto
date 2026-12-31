const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
const app = require('../src/app');
const User = require('../src/models/User');
const Resto = require('../src/models/Resto');
const Review = require('../src/models/Review');
const List = require('../src/models/List');
const RestoStat = require('../src/models/RestoStat');

let mongod;
let owner;
let fan;
const cuisine = new mongoose.Types.ObjectId();
const as = (u) => ({ Authorization: `Bearer ${u.token}` });
const makeResto = (city = 'Paris') => Resto.create({ name: 'Chez Test', location: { street: '1 rue Test', city, state: 'IDF', zip: '75001' }, cuisines: [cuisine] });
const send = (resto, type, who) => request(app).post(`/api/restos/${resto._id}/events`).set(who ? as(who) : {}).send({ type });
const stats = (resto, who = owner) => request(app).get(`/api/restos/${resto._id}/stats`).set(as(who));

async function signup(name) {
  const res = await request(app).post('/api/auth/register').send({ username: name, mail: `${name}@test.local`, password: 'motdepasse123' });
  return { token: res.body.token, id: res.body.user._id };
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([User.init(), Resto.init(), Review.init(), RestoStat.init()]);
  owner = await signup('owner');
  fan = await signup('fan');
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await Promise.all([Resto.deleteMany({}), Review.deleteMany({}), List.deleteMany({}), RestoStat.deleteMany({})]);
});

const owned = async () => {
  const resto = await makeResto();
  await User.updateOne({ _id: owner.id }, { restos: [resto._id] });
  return resto;
};

describe('resto statistics', () => {
  it('counts a visit once, and not the owner', async () => {
    const resto = await owned();
    expect((await send(resto, 'view')).status).toBe(204);
    await send(resto, 'view');
    await send(resto, 'phone');
    await send(resto, 'website', owner);
    expect((await send(resto, 'nimporte')).status).toBe(400);
    const today = (await stats(resto)).body.stats.days.at(-1);
    expect(today).toMatchObject({ views: 1, phone: 1, website: 0, directions: 0 });
  });

  it('is only visible to the owner', async () => {
    const resto = await owned();
    expect((await request(app).get(`/api/restos/${resto._id}/stats`)).status).toBe(401);
    expect((await stats(resto, fan)).status).toBe(403);
  });

  it('summarises reviews, replies and lists', async () => {
    const resto = await owned();
    await Review.create([
      { resto: resto._id, user: fan.id, rating: 5, reply: { text: 'Merci', user: owner.id, date: new Date() } },
      { resto: resto._id, user: new mongoose.Types.ObjectId(), rating: 2 },
    ]);
    await List.create({ user: fan.id, name: 'Envies', type: 'wishlist', restos: [resto._id] });
    const { stats: s } = (await stats(resto)).body;
    expect(s.rating).toMatchObject({ average: 3.5, total: 2 });
    expect(s.rating.distribution.map((d) => d.count)).toEqual([1, 0, 0, 1, 0]);
    expect(s.months).toHaveLength(12);
    expect(s.months.at(-1)).toMatchObject({ count: 2, average: 3.5 });
    expect(s.replies).toEqual({ unanswered: 1, rate: 50 });
    expect(s.lists).toEqual({ wishlist: 1, eaten: 0, custom: 0 });
    expect(s.peers).toBeNull();
  });

  it('compares with at least 5 rated restos of the same city and cuisine', async () => {
    const resto = await owned();
    for (let i = 0; i < 5; i += 1) {
      const other = await makeResto(i === 0 ? 'PARIS' : 'Paris');
      await Review.create({ resto: other._id, user: fan.id, rating: 4 });
    }
    await Review.create({ resto: (await makeResto('Lyon'))._id, user: fan.id, rating: 1 });
    expect((await stats(resto)).body.stats.peers).toEqual({ average: 4, restos: 5 });
  });
});
