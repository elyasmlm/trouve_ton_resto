const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
const app = require('../src/app');
const User = require('../src/models/User');
const Resto = require('../src/models/Resto');
const Rating = require('../src/models/Rating');
const Review = require('../src/models/Review');
const Notification = require('../src/models/Notification');

let mongod;
let resto;
let tokens;
let users;

const address = { street: '1 rue Test', city: 'Paris', state: 'IDF', zip: '75000' };
const as = (token) => ({ Authorization: `Bearer ${token}` });

async function signup(name, role) {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ username: name, mail: `${name}@test.local`, password: 'motdepasse123' });
  if (role) await User.updateOne({ _id: res.body.user._id }, { role });
  return { token: res.body.token, id: res.body.user._id };
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Resto.init(), User.init(), Review.init(), Rating.init()]);
  resto = await Resto.create({ name: 'Le Bistrot', location: address });

  const [alice, bob, admin, owner] = [
    await signup('alice'),
    await signup('bob'),
    await signup('root', 'admin'),
    await signup('owner', 'restaurateur'),
  ];
  await User.updateOne({ _id: owner.id }, { restos: [resto._id] });
  users = { alice, bob, admin, owner };
  tokens = { alice: alice.token, bob: bob.token, admin: admin.token, owner: owner.token };
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

const reviewsUrl = () => `/api/restos/${resto.id}/reviews`;
const insideRating = async () => (await Resto.findById(resto._id).lean()).rating?.inside_rating;

describe('reviews', () => {
  let aliceReview;

  it('requires authentication and a valid rating', async () => {
    expect((await request(app).post(reviewsUrl()).send({ rating: 4 })).status).toBe(401);
    for (const rating of [0, 6, 4.3, 'bon', undefined]) {
      const res = await request(app).post(reviewsUrl()).set(as(tokens.alice)).send({ rating });
      expect(res.status).toBe(400);
    }
    expect((await request(app).post(`/api/restos/${new mongoose.Types.ObjectId()}/reviews`).set(as(tokens.alice)).send({ rating: 4 })).status).toBe(404);
  });

  it('adds a review and updates the site rating', async () => {
    const res = await request(app).post(reviewsUrl()).set(as(tokens.alice)).send({ rating: 4, comment: 'Très bon' });
    expect(res.status).toBe(201);
    aliceReview = res.body.review;
    expect(await insideRating()).toBe(4);

    await request(app).post(reviewsUrl()).set(as(tokens.bob)).send({ rating: 3.5 });
    expect(await insideRating()).toBe(3.8); // moyenne de 4 et 3.5, arrondie à 0.1
    const stored = await Rating.findOne({ resto: resto._id, source: 'inside' });
    expect(stored).toMatchObject({ value: 3.8, total_reviews: 2 });
  });

  it('allows only one review per user and resto', async () => {
    const res = await request(app).post(reviewsUrl()).set(as(tokens.alice)).send({ rating: 1 });
    expect(res.status).toBe(409);
  });

  it('forbids owners from reviewing their own resto', async () => {
    const res = await request(app).post(reviewsUrl()).set(as(tokens.owner)).send({ rating: 5 });
    expect(res.status).toBe(403);
  });

  it('lets the resto owner (or an admin) reply to a review, and warns the author once', async () => {
    const url = `${reviewsUrl()}/${aliceReview._id}/reply`;
    expect((await request(app).put(url).send({ text: 'Merci !' })).status).toBe(401);
    expect((await request(app).put(url).set(as(tokens.bob)).send({ text: 'Je ne suis pas le patron' })).status).toBe(403);
    expect((await request(app).put(url).set(as(tokens.owner)).send({ text: '   ' })).status).toBe(400);
    expect((await request(app).put(url).set(as(tokens.owner)).send({ text: 'x'.repeat(1001) })).status).toBe(400);

    const first = await request(app).put(url).set(as(tokens.owner)).send({ text: '  Merci pour votre visite !  ' });
    expect(first.status).toBe(200);
    expect(first.body.review.reply).toMatchObject({ text: 'Merci pour votre visite !', user: users.owner.id });

    await request(app).put(url).set(as(tokens.admin)).send({ text: 'Réponse corrigée' }).expect(200);
    const notes = await Notification.find({ user: users.alice.id, type: 'review_reply' });
    expect(notes).toHaveLength(1);
    expect(notes[0].message).toContain('Le Bistrot');

    const listed = (await request(app).get(reviewsUrl())).body.items.find((r) => r._id === aliceReview._id);
    expect(listed.reply.text).toBe('Réponse corrigée');

    const removed = await request(app).delete(url).set(as(tokens.owner));
    expect(removed.status).toBe(200);
    expect(removed.body.review.reply).toBeUndefined();
    expect((await request(app).delete(url).set(as(tokens.alice))).status).toBe(403);
  });

  it('returns my own review, or null, and requires authentication', async () => {
    expect((await request(app).get(`${reviewsUrl()}/mine`)).status).toBe(401);
    const mine = await request(app).get(`${reviewsUrl()}/mine`).set(as(tokens.alice));
    expect(mine.body.review).toMatchObject({ rating: 4, comment: 'Très bon' });
    expect((await request(app).get(`${reviewsUrl()}/mine`).set(as(tokens.admin))).body.review).toBeNull();
  });

  it('lists reviews publicly with the author username only', async () => {
    const res = await request(app).get(reviewsUrl());
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 2, page: 1, pages: 1 });
    const mine = res.body.items.find((r) => r.comment === 'Très bon');
    expect(mine.user).toEqual({ _id: users.alice.id, username: 'alice' });
  });

  it('lets only the author or an admin edit or delete', async () => {
    const url = `${reviewsUrl()}/${aliceReview._id}`;
    expect((await request(app).patch(url).set(as(tokens.bob)).send({ rating: 1 })).status).toBe(403);
    expect((await request(app).delete(url).set(as(tokens.bob))).status).toBe(403);

    const edit = await request(app).patch(url).set(as(tokens.alice)).send({ rating: 5 });
    expect(edit.status).toBe(200);
    expect(await insideRating()).toBe(4.3); // 5 et 3.5

    expect((await request(app).delete(url).set(as(tokens.admin))).status).toBe(204);
    expect(await insideRating()).toBe(3.5);
    expect((await request(app).get(url.replace(/\/[^/]+$/, '/pas-un-id'))).status).toBeLessThan(500);
  });

  it('removes the site rating when the last review is deleted', async () => {
    const [last] = await Review.find({ resto: resto._id });
    expect((await request(app).delete(`${reviewsUrl()}/${last.id}`).set(as(tokens.admin))).status).toBe(204);
    expect(await insideRating()).toBeUndefined();
    expect(await Rating.countDocuments({ resto: resto._id, source: 'inside' })).toBe(0);
  });
});

describe('ratings from external sources', () => {
  const url = (source) => `/api/restos/${resto.id}/ratings/${source}`;

  it('is reserved to admins and validates input', async () => {
    expect((await request(app).put(url('google')).send({ value: 4 })).status).toBe(401);
    expect((await request(app).put(url('google')).set(as(tokens.alice)).send({ value: 4 })).status).toBe(403);
    expect((await request(app).put(url('inside')).set(as(tokens.admin)).send({ value: 4 })).status).toBe(400);
    expect((await request(app).put(url('google')).set(as(tokens.admin)).send({ value: 9 })).status).toBe(400);
    expect((await request(app).put(url('google')).set(as(tokens.admin)).send({ value: '4' })).status).toBe(400);
  });

  it('stores the rating and the resto summary', async () => {
    const res = await request(app).put(url('google')).set(as(tokens.admin)).send({ value: 4.6, total_reviews: 120 });
    expect(res.status).toBe(200);
    expect(res.body.rating).toMatchObject({ source: 'google', value: 4.6, total_reviews: 120 });
    const list = await request(app).get(`/api/restos/${resto.id}/ratings`);
    expect(list.body.items).toHaveLength(1);
    expect((await Resto.findById(resto._id).lean()).rating.google_rating).toBe(4.6);

    await request(app).put(url('google')).set(as(tokens.admin)).send({ value: 4.4 });
    expect(await Rating.countDocuments({ resto: resto._id, source: 'google' })).toBe(1);
  });
});

describe('criteria and helpful votes', () => {
  let place;
  const url = () => `/api/restos/${place.id}/reviews`;
  const post = (who, body) => request(app).post(url()).set(as(tokens[who])).send(body);
  const list = async (qs = '', who) => (await request(app).get(`${url()}${qs}`).set(who ? as(tokens[who]) : {})).body.items;

  beforeEach(async () => {
    place = await Resto.create({ name: 'Critères', location: address });
  });

  it('averages each criterion over the people who rated it', async () => {
    await post('alice', { rating: 4, scores: { food: 5, service: 3, inconnu: 1 } });
    const { body } = await post('bob', { rating: 3, scores: { food: 4 } });
    expect((await Resto.findById(place._id)).criteria).toEqual({ food: { average: 4.5, count: 2 }, service: { average: 3, count: 1 } });
    await request(app).patch(`${url()}/${body.review._id}`).set(as(tokens.bob)).send({ scores: { price: 2, food: null } });
    expect((await Resto.findById(place._id)).criteria).toEqual({ food: { average: 5, count: 1 }, service: { average: 3, count: 1 }, price: { average: 2, count: 1 } });
  });

  it('refuses impossible scores, and removes the averages with the last review', async () => {
    for (const scores of [{ food: 6 }, { food: 4.3 }, { food: 'top' }, 'top', [5]]) expect((await post('alice', { rating: 4, scores })).status).toBe(400);
    const { body } = await post('alice', { rating: 4, scores: { food: 5 } });
    await request(app).delete(`${url()}/${body.review._id}`).set(as(tokens.alice));
    expect((await Resto.findById(place._id)).criteria).toBeUndefined();
  });

  it('counts one helpful vote per person, never on your own review', async () => {
    const { body } = await post('alice', { rating: 4 });
    const vote = (who, method = 'put') => request(app)[method](`${url()}/${body.review._id}/helpful`).set(as(tokens[who]));
    expect((await vote('alice')).status).toBe(403);
    await Promise.all([vote('bob'), vote('bob')]);
    expect((await vote('bob')).body).toEqual({ helpful: 1, voted: true });
    expect((await list('', 'bob'))[0]).toMatchObject({ helpful: 1, voted: true });
    const [seen] = await list();
    expect(seen.voted).toBeUndefined();
    expect(seen).not.toHaveProperty('helpful_by');
    await vote('bob', 'delete');
    expect((await vote('bob', 'delete')).body).toEqual({ helpful: 0, voted: false });
  });

  it('sorts reviews', async () => {
    await post('alice', { rating: 2 });
    const { body } = await post('bob', { rating: 5 });
    await request(app).put(`${url()}/${(await list('?sort=worst'))[0]._id}/helpful`).set(as(tokens.bob));
    expect((await list('?sort=best')).map((r) => r.rating)).toEqual([5, 2]);
    expect((await list('?sort=worst')).map((r) => r.rating)).toEqual([2, 5]);
    expect((await list('?sort=helpful')).map((r) => r.rating)).toEqual([2, 5]);
    expect((await list())[0]._id).toBe(body.review._id);
    expect((await request(app).get(`${url()}?sort=nimporte`)).status).toBe(400);
  });
});
