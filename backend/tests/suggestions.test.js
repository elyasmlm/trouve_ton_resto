const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
const app = require('../src/app');
const Cuisine = require('../src/models/Cuisine');
const Notification = require('../src/models/Notification');
const OpenHours = require('../src/models/OpenHours');
const Resto = require('../src/models/Resto');
const Suggestion = require('../src/models/Suggestion');
const User = require('../src/models/User');

let mongod;
let who;
let burger;
let resto;
const as = (name) => ({ Authorization: `Bearer ${who[name].token}` });

async function signup(name, role) {
  const res = await request(app).post('/api/auth/register').send({ username: name, mail: `${name}@test.local`, password: 'motdepasse123' });
  if (role) await User.updateOne({ _id: res.body.user._id }, { role });
  return { token: res.body.token, id: res.body.user._id };
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([User.init(), Resto.init(), Suggestion.init()]);
  who = { lea: await signup('lea'), tom: await signup('tom'), chef: await signup('chef', 'restaurateur'), root: await signup('root', 'admin') };
  burger = await Cuisine.create({ cuisine_name: 'Burger' });
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await Promise.all([Resto.deleteMany({}), Suggestion.deleteMany({}), Notification.deleteMany({}), OpenHours.deleteMany({})]);
  resto = await Resto.create({ name: 'Chez Sam', location: { street: '1 rue A', city: 'Paris', state: 'IDF', zip: '75001' }, geo: { coordinates: [2.3, 48.8] }, halal_certificate: true, verified: true, price_range: '€' });
  await User.updateOne({ _id: who.chef.id }, { restos: [] });
});

const owned = () => User.updateOne({ _id: who.chef.id }, { restos: [resto._id] });
const send = (changes, { by = 'lea', ...rest } = {}) => request(app).post(`/api/restos/${resto._id}/suggestions`).set(as(by)).send({ changes, ...rest });
const todo = async (by, qs = '') => (await request(app).get(`/api/suggestions/todo${qs}`).set(as(by))).body.items;
const act = (id, action, by, body = {}) => request(app).post(`/api/suggestions/${id}/${action}`).set(as(by)).send(body);
const now = () => Resto.findById(resto._id).lean();

describe('proposing', () => {
  it('keeps only real differences and changes nothing on the page', async () => {
    const res = await send({ name: 'Chez Sam', price_range: '€€', location: { street: '2 rue B' }, siret: '123' });
    expect(res.status).toBe(201);
    expect(Object.keys(res.body.suggestion.changes).sort()).toEqual(['location', 'price_range']);
    expect(res.body.suggestion.changes.price_range).toEqual({ from: '€', to: '€€' });
    expect((await now()).price_range).toBe('€');
  });

  it('refuses empty, invalid or duplicate ones', async () => {
    expect((await request(app).post(`/api/restos/${resto._id}/suggestions`).send({ changes: { price_range: '€€' } })).status).toBe(401);
    for (const changes of [{}, { name: 'Chez Sam' }, { name: '' }, { website: 'javascript:alert(1)' }, { cuisines: [String(new mongoose.Types.ObjectId())] }, { weekly: { mon: [{ open: 'midi', close: '14:00' }] } }, 'x']) {
      expect((await send(changes)).status).toBe(400);
    }
    expect((await send({ price_range: '€€' })).status).toBe(201);
    expect((await send({ price_range: '€€€' })).status).toBe(409);
    expect((await send({ price_range: '€€€' }, { by: 'tom' })).status).toBe(201);
  });

  it('is pointless for someone who can edit the page', async () => {
    await owned();
    expect((await send({ price_range: '€€' }, { by: 'chef' })).status).toBe(409);
  });

  it('can be withdrawn by its author only', async () => {
    const id = (await send({ price_range: '€€' })).body.suggestion._id;
    expect((await request(app).delete(`/api/suggestions/${id}`).set(as('tom'))).status).toBe(403);
    expect((await request(app).delete(`/api/suggestions/${id}`).set(as('lea'))).status).toBe(204);
  });
});

describe('deciding', () => {
  it('belongs to the owner when there is one, and to moderation otherwise', async () => {
    await send({ price_range: '€€' });
    expect(await todo('root', '?all=1')).toHaveLength(1);
    await owned();
    expect(await todo('root', '?all=1')).toHaveLength(0);
    const [mine] = await todo('chef');
    expect(mine.user.username).toBe('lea');
    expect((await act(mine._id, 'accept', 'tom')).status).toBe(403);
    expect((await act(mine._id, 'accept', 'chef')).status).toBe(200);
    expect((await now()).price_range).toBe('€€');
    expect(await Notification.countDocuments({ user: who.lea.id, type: 'suggestion_accepted' })).toBe(1);
    expect((await act(mine._id, 'reject', 'chef', { reason: 'trop tard' })).status).toBe(409);
    expect((await request(app).get('/api/suggestions/todo?all=1').set(as('lea'))).status).toBe(403);
  });

  it('goes to moderation when the owner does not answer for two weeks', async () => {
    await owned();
    await send({ price_range: '€€' });
    await Suggestion.collection.updateMany({}, { $set: { created_at: new Date(Date.now() - 15 * 86_400_000) } });
    expect(await todo('root', '?all=1')).toHaveLength(1);
  });

  it('never lets the owner decide about halal or vegetarian', async () => {
    await owned();
    expect((await send({ halal_certificate: false, vegan: true })).status).toBe(400); // il faut dire comment on le sait
    const id = (await send({ halal_certificate: false, vegan: true }, { note: 'Demandé sur place hier' })).body.suggestion._id;
    expect(await todo('chef')).toHaveLength(0);
    expect(await Notification.countDocuments({ user: who.chef.id, type: 'suggestion_info' })).toBe(1);
    expect((await act(id, 'accept', 'chef')).status).toBe(403);
    expect(await todo('root', '?all=1')).toHaveLength(1);
    await act(id, 'accept', 'root');
    expect(await now()).toMatchObject({ halal_certificate: false, vegan: true, status: 'active' });
    const fish = (await send({ vegan: false, pescetarian: true }, { note: 'Que du poisson à la carte' })).body.suggestion;
    expect(fish).toMatchObject({ diet: true, changes: { pescetarian: { from: false, to: true } } });
  });

  it('hides a resto that is neither halal nor vegetarian friendly', async () => {
    const id = (await send({ halal_certificate: false }, { note: 'Le gérant me l’a dit' })).body.suggestion._id;
    await act(id, 'accept', 'root');
    expect(await now()).toMatchObject({ status: 'rejected', verified: false });
    expect((await request(app).get('/api/restos?q=sam')).body.total).toBe(0);
  });

  it('can accept only part of it, address and hours included', async () => {
    const weekly = { mon: [{ open: '12:00', close: '14:00' }] };
    const id = (await send({ name: 'Faux nom', location: { street: '9 rue Neuve' }, cuisines: [String(burger._id)], weekly }, { geo: { lat: 48.9, lng: 2.4 } })).body.suggestion._id;
    expect((await act(id, 'accept', 'root', { fields: ['inconnu'] })).status).toBe(400);
    const res = await act(id, 'accept', 'root', { fields: ['location', 'cuisines', 'weekly'] });
    expect(res.body.suggestion.applied.sort()).toEqual(['cuisines', 'location', 'weekly']);
    const page = await now();
    expect(page).toMatchObject({ name: 'Chez Sam', location: { street: '9 rue Neuve', city: 'Paris' }, geo: { coordinates: [2.4, 48.9] } });
    expect((await OpenHours.findOne({ resto: resto._id }).lean()).weekly.mon).toEqual([{ open: '12:00', close: '14:00' }]);
    expect((await request(app).get('/api/restos?q=burger')).body.total).toBe(1);
  });

  it('needs a reason to refuse, given to the author', async () => {
    const id = (await send({ price_range: '€€' })).body.suggestion._id;
    expect((await act(id, 'reject', 'root')).status).toBe(400);
    await act(id, 'reject', 'root', { reason: 'Le menu est à 9 €' });
    expect((await Notification.findOne({ user: who.lea.id, type: 'suggestion_rejected' })).message).toMatch(/menu est à 9/);
    expect((await now()).price_range).toBe('€');
    expect((await send({ price_range: '€€' })).status).toBe(201); // on peut en reproposer une
  });
});
