const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
const app = require('../src/app');
const User = require('../src/models/User');
const Resto = require('../src/models/Resto');
const Cuisine = require('../src/models/Cuisine');
const Review = require('../src/models/Review');
const Badge = require('../src/models/Badge');
const Notification = require('../src/models/Notification');
const { BADGES } = require('../src/services/badges');
const { levelFor, xpFor, gradeFor } = require('../src/services/progress');

let mongod;
let user;
let other;
let admin;
let italian;

const as = (u) => ({ Authorization: `Bearer ${u.token}` });
const address = { street: '1 rue Test', city: 'Paris', state: 'IDF', zip: '75001', country: 'FR' };
const makeResto = (extra = {}) => Resto.create({ name: 'Chez Test', location: address, geo: { type: 'Point', coordinates: [2.35, 48.85] }, verified: true, status: 'active', cuisines: [italian._id], ...extra });
const review = (resto, who = user, extra = {}) => request(app).post(`/api/restos/${resto._id}/reviews`).set(as(who)).send({ rating: 4, ...extra });
const progress = async (who = user) => (await request(app).get('/api/users/me/progress').set(as(who))).body;
const got = (p) => p.badges.filter((b) => b.unlocked_at).map((b) => b.code);
const badgeNotes = (who = user) => Notification.countDocuments({ user: who.id, type: 'new_badge' });

async function signup(name, role) {
  const res = await request(app).post('/api/auth/register').send({ username: name, mail: `${name}@test.local`, password: 'motdepasse123' });
  if (role) await User.updateOne({ _id: res.body.user._id }, { role });
  return { token: res.body.token, id: res.body.user._id };
}

// Avis datés d'un jour ordinaire, à midi : un 1er janvier, un 14 juillet ou la nuit, ils débloquent un badge de plus
const createReview = Review.create.bind(Review);
const onPlainDay = (doc) => ({ ...doc, date: new Date('2026-06-10T10:00:00Z') });
Review.create = (docs) => createReview(Array.isArray(docs) ? docs.map(onPlainDay) : onPlainDay(docs));

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([User.init(), Resto.init(), Review.init(), Badge.init()]);
  user = await signup('marcel');
  other = await signup('paulette');
  admin = await signup('chef', 'admin');
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await Promise.all([Resto.deleteMany({}), Review.deleteMany({}), Cuisine.deleteMany({}), Notification.deleteMany({}), User.updateMany({}, { $set: { badges: [], restos: [], exp_points: 0, level: 1 } })]);
  italian = await Cuisine.create({ cuisine_name: 'Italienne' });
});

describe('progress', () => {
  it('has 50 badges with unique codes', () => {
    expect(BADGES).toHaveLength(50);
    expect(new Set(BADGES.map((b) => b.code)).size).toBe(50);
  });

  it('computes levels and grades', () => {
    expect([0, 49, 50, 150, 500].map(levelFor)).toEqual([1, 1, 2, 3, 5]);
    expect(levelFor(1_000_000)).toBe(30);
    expect(gradeFor(1)).toBe('Commis');
    expect(gradeFor(30)).toBe('Légende');
    expect(xpFor(3)).toBe(150);
  });

  it('starts empty and hides secret badges', async () => {
    const res = await progress();
    expect(res).toMatchObject({ xp: 0, level: 1, grade: 'Commis', next_level_xp: 50 });
    expect(got(res)).toEqual([]);
    expect(res.badges.filter((b) => b.name === '???')).toHaveLength(3);
  });

  it('rewards a detailed first review, announces the badges once, and takes points back', async () => {
    const resto = await makeResto();
    expect((await review(resto, user, { comment: 'x'.repeat(200) })).status).toBe(201);
    // avis 10 + détaillé 10 + premier avis du resto 15 + 3 badges bronze 30
    expect((await User.findById(user.id).lean()).exp_points).toBe(65);
    const res = await progress();
    expect(res).toMatchObject({ xp: 65, level: 2 });
    expect(got(res).sort()).toEqual(['detailed_1', 'pioneer_1', 'review_1']);
    await progress();
    expect(await badgeNotes()).toBe(3);

    await Review.deleteMany({});
    const after = await progress();
    expect(after.xp).toBe(0);
    expect(got(after)).toEqual([]);
    expect((await User.findById(user.id).lean()).badges).toHaveLength(0);
  });

  it('gives the pioneer bonus to the first reviewer only', async () => {
    const resto = await makeResto();
    await review(resto);
    await review(resto, other);
    expect(got(await progress())).toContain('pioneer_1');
    expect(got(await progress(other))).not.toContain('pioneer_1');
  });

  it('ignores reviews of your own resto and rejected restos', async () => {
    const mine = await makeResto();
    const bad = await makeResto({ status: 'rejected', verified: false });
    await User.updateOne({ _id: user.id }, { restos: [mine._id] });
    await Review.create([{ resto: mine._id, user: user.id, rating: 5 }, { resto: bad._id, user: user.id, rating: 5 }]);
    const res = await progress();
    expect(got(res)).toEqual(['pro_verified']);
    expect(res.xp).toBe(25);
  });

  it('counts an added resto once an admin verifies it', async () => {
    const resto = await makeResto({ verified: false, added_by: user.id });
    expect((await progress()).xp).toBe(0);
    expect((await request(app).post(`/api/admin/restos/${resto._id}/verify`).set(as(admin))).status).toBe(200);
    const stored = await User.findById(user.id).lean();
    expect(stored.exp_points).toBe(60);
    expect(await badgeNotes()).toBe(1);
  });

  it('gives no XP for list badges', async () => {
    const resto = await makeResto();
    const created = await request(app).post('/api/lists').set(as(user)).send({ name: 'Mes adresses', is_public: true });
    await mongoose.connection.db.collection('lists').updateOne({ _id: new mongoose.Types.ObjectId(created.body.list._id) }, { $set: { restos: [resto._id], is_public: true } });
    const res = await progress();
    expect(got(res)).toEqual(['list_public']);
    expect(res.xp).toBe(0);
  });
});

describe('badges next to the username', () => {
  const show = (codes, who = user) => request(app).put('/api/users/me/showcase').set(as(who)).send({ codes });

  it('shows the chosen badges on reviews, and removes a lost one', async () => {
    const resto = await makeResto();
    await review(resto);
    expect((await show(['review_1', 'pioneer_1'])).body.user.showcase).toEqual(['review_1', 'pioneer_1']);
    const [item] = (await request(app).get(`/api/restos/${resto._id}/reviews`)).body.items;
    expect(item.user.badges.map((b) => b.code)).toEqual(['review_1', 'pioneer_1']);
    expect(item.user.showcase).toBeUndefined();

    await Review.deleteMany({});
    await progress();
    expect((await User.findById(user.id).lean()).showcase).toEqual([]);
  });

  it('refuses locked, repeated or too many badges', async () => {
    expect((await show(['review_100'])).status).toBe(400);
    expect((await show(['a', 'b', 'c', 'd'])).status).toBe(400);
    await review(await makeResto());
    expect((await show(['review_1', 'review_1'])).status).toBe(400);
    expect((await request(app).put('/api/users/me/showcase').send({ codes: [] })).status).toBe(401);
  });
});
