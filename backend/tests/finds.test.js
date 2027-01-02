const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
const app = require('../src/app');
const Cuisine = require('../src/models/Cuisine');
const Find = require('../src/models/Find');
const Place = require('../src/models/Place');
const Resto = require('../src/models/Resto');
const User = require('../src/models/User');
const { publishFind, locateAddress, sameKind } = require('../src/services/finds');

let mongod;
const tokens = {};
const as = (who) => ({ Authorization: `Bearer ${tokens[who]}` });
const geo = { type: 'Point', coordinates: [2.37, 48.86] };
const url = 'https://www.tiktok.com/@bonnes.adresses/video/1';
const find = (extra) => Find.create({ key: 'tiktok:1', name: 'Chez Sam', street: 'Centre des Lilas', zip: '75011', doubts: ['adresse introuvable ou sans numéro'], price_range: '€', cuisines: ['Burger'], by: 'bonnes.adresses', url, ...extra });
const at = { street: '12 Rue des Lilas', zip: '75011', city: 'Paris', state: 'Île-de-France', coordinates: [2.37, 48.86] };
const answer = (features) => jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features }) });
const hit = { geometry: { coordinates: [2.37, 48.86] }, properties: { type: 'housenumber', score: 0.9, name: '12 Rue des Lilas', postcode: '75011', city: 'Paris' } };
const post = (id, decision, body, who = 'root') => request(app).post(`/api/admin/finds/${id}/${decision}`).set(as(who)).send(body);

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Resto.init(), Place.init(), Find.init(), User.init()]);
  for (const name of ['lea', 'root']) tokens[name] = (await request(app).post('/api/auth/register').send({ username: name, mail: `${name}@test.local`, password: 'motdepasse123' })).body.token;
  await User.updateOne({ username: 'root' }, { role: 'admin' });
  await Cuisine.create({ cuisine_name: 'Burger' });
});
afterEach(async () => {
  jest.restoreAllMocks();
  await Promise.all([Find.deleteMany({}), Resto.deleteMany({}), Place.deleteMany({})]);
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

describe('restos spotted in videos', () => {
  it('stays out of the site until the team adds it', async () => {
    const { id } = await find();
    expect((await request(app).get('/api/restos?q=sam')).body.total).toBe(0);
    expect((await request(app).get('/api/admin/finds').set(as('lea'))).status).toBe(403);
    expect((await post(id, 'add', {}, 'lea')).status).toBe(403);
    expect((await request(app).get('/api/admin/finds').set(as('root'))).body).toMatchObject({ total: 1, items: [{ name: 'Chez Sam' }] });
    expect((await request(app).get('/api/admin/stats').set(as('root'))).body.finds).toBe(1);
  });

  it('adds it with the corrected address, and names who spotted it', async () => {
    const { id } = await find();
    answer([hit]);
    const res = await post(id, 'add', { name: 'Chez Sam', street: '12 rue des lilas', zip: '75011', halal_note: 'sauf le wagyu' });
    expect(res.status).toBe(200);
    expect(await Resto.findById(res.body.resto._id).populate('cuisines').lean()).toMatchObject({
      name: 'Chez Sam', halal_certificate: true, halal_note: 'sauf le wagyu', price_range: '€', verified: false, cuisines: [{ cuisine_name: 'Burger' }],
      location: { street: '12 Rue des Lilas', city: 'Paris' }, spotted: { by: 'bonnes.adresses', url }, source: { name: 'tiktok', id: 'tiktok:1' },
    });
    expect((await post(id, 'add', { name: 'Chez Sam', street: '12 rue des lilas', zip: '75011' })).status).toBe(409);
    expect(await Resto.countDocuments()).toBe(1);
  });

  it('refuses an unknown address without losing the find, and can dismiss it', async () => {
    const { id } = await find();
    answer([]);
    expect((await post(id, 'add', { name: 'Chez Sam', street: 'nulle part', zip: '75011' })).body.error).toMatch(/address was not found/);
    expect((await post(id, 'add', { name: 'Chez Sam', street: '12 rue', zip: 'abc' })).status).toBe(400);
    expect((await Find.findById(id)).status).toBe('pending');
    expect((await post(id, 'dismiss')).status).toBe(200);
    expect((await request(app).get('/api/admin/finds').set(as('root'))).body.total).toBe(0);
    expect(await Resto.countDocuments()).toBe(0);
  });

  it('sorts the queue by reason and by account, newest videos first', async () => {
    await find({ key: 'a', name: 'Ancien', on: new Date('2022-01-01'), doubts: ['vidéo de 2022 et aucun lieu connu à cette adresse : peut-être fermé', 'nom à vérifier'] });
    await find({ key: 'b', name: 'Récent', on: new Date('2026-01-01') });
    await find({ key: 'c', name: 'Autre', by: 'un.autre', on: new Date('2024-01-01') });
    const list = async (query) => (await request(app).get(`/api/admin/finds?${query}`).set(as('root'))).body;
    const all = await list('');
    expect(all.items.map((f) => f.name)).toEqual(['Récent', 'Autre', 'Ancien']);
    expect(all.reasons).toMatchObject({ address: 2, closed: 1, name: 1, halal: 0 });
    expect(all.accounts).toEqual([{ by: 'bonnes.adresses', n: 2 }, { by: 'un.autre', n: 1 }]);
    expect((await list('reason=closed')).items.map((f) => f.name)).toEqual(['Ancien']);
    expect(await list('reason=address&by=un.autre')).toMatchObject({ total: 1, reasons: { address: 1, closed: 0 } });
    expect((await list('reason=constructor&by[$ne]=x')).total).toBe(3); // un filtre inconnu est ignoré
  });

  it('dismisses several at once, and can take it back', async () => {
    const ids = (await Promise.all([find({ key: 'a' }), find({ key: 'b' }), find({ key: 'c', status: 'added' })])).map((f) => f.id);
    const move = (name, body, who = 'root') => request(app).post(`/api/admin/finds/${name}`).set(as(who)).send(body);
    expect((await move('dismiss', { ids }, 'lea')).status).toBe(403);
    for (const bad of [{}, { ids: [] }, { ids: ['x'] }, { ids: [{ $ne: null }] }, { ids: Array(51).fill(ids[0]) }]) expect((await move('dismiss', bad)).status).toBe(400);
    expect((await move('publish', { ids })).status).toBe(404);
    expect((await move('dismiss', { ids })).body.moved).toBe(2); // celui qui est déjà sur le site n'y perd rien
    expect((await move('restore', { ids })).body.moved).toBe(2);
    expect((await Find.find({ status: 'added' })).length).toBe(1);
  });

  it('completes the page we already have instead of adding a second one', async () => {
    const location = { street: '12 Rue des Lilas', zip: '75011', city: 'Paris', state: 'IDF' };
    const old = await Resto.create({ name: 'Le Chez Sam Burger', location, geo, vegan: true, price_range: '€€' });
    await publishFind({ key: 'tiktok:2', name: 'Chez Sam', at, price_range: '€', cuisines: ['Burger'], by: 'bonnes.adresses', url });
    expect(await Resto.countDocuments()).toBe(1);
    expect(await Resto.findById(old.id).lean()).toMatchObject({ name: 'Le Chez Sam Burger', halal_certificate: true, vegan: true, price_range: '€€', spotted: { by: 'bonnes.adresses' } });
  });

  it('takes the phone and website from the open place at the same spot', async () => {
    await Place.create({ _id: 'p', name: 'CHEZ SAM', name_norm: 'chez sam', kind: 'restaurant', geo, phones: ['+33102030405'], websites: ['https://chezsam.fr/'], cuisines: ['Burger'] });
    const resto = await publishFind({ key: 'tiktok:3', name: 'Chez Sam', at, by: 'bonnes.adresses', url });
    expect(resto).toMatchObject({ website: 'https://chezsam.fr/', halal_note: undefined });
    expect(resto.phone_numbers[0]).toBe('+33102030405');
  });

  it('never mistakes a boulevard for a street of the same name', async () => {
    const asked = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features: [{ ...hit, properties: { ...hit.properties, name: '42 Rue des Batignolles' } }] }) });
    expect(await locateAddress({ street: '42 Bd des Batignolles', zip: '75017' }, {})).toBeNull();
    expect(decodeURIComponent(asked.mock.calls[0][0])).toContain('42+boulevard+des+Batignolles');
    expect(sameKind('1 Av. Foch', '1 Avenue Foch')).toBe(true);
  });

  it('finds the zip code when only the town is written, and only in that town', async () => {
    answer([hit]);
    expect(await locateAddress({ street: '12 rue des Lilas', zip: '', city: 'Paris' })).toMatchObject({ zip: '75011', city: 'Paris' });
    expect(await locateAddress({ street: '12 rue des Lilas', zip: '', city: 'Stains' })).toBeNull();
  });

  it('adds what the video says about vegetarian options and alcohol', async () => {
    const resto = await publishFind({ key: 'tiktok:5', name: 'Chez Sam', at, vegan: true, dry: true, by: 'bonnes.adresses', url });
    expect(resto).toMatchObject({ vegan: true, tags: ['sans alcool'] });
  });

  it('forgets who said halal once the resto is no longer halal', async () => {
    const resto = await publishFind({ key: 'tiktok:4', name: 'Chez Sam', at, halal_note: 'sauf le wagyu', by: 'bonnes.adresses', url });
    const edit = (body) => request(app).patch(`/api/restos/${resto.id}`).set(as('root')).send(body);
    await edit({ halal_certificate: true, price_range: '€€' });
    expect(await Resto.findById(resto.id).lean()).toMatchObject({ halal_note: 'sauf le wagyu' }); // une autre modification ne l'efface pas
    await edit({ halal_certificate: false, vegan: true });
    const after = await Resto.findById(resto.id).lean();
    expect(after.halal_note).toBeUndefined();
    expect(after.spotted).toBeUndefined();
  });
});
