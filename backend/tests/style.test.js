const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const mongoose = require('mongoose');
const sharp = require('sharp');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'style-'));
const app = require('../src/app');
const List = require('../src/models/List');
const Resto = require('../src/models/Resto');
const User = require('../src/models/User');

let mongod;
let who;
let png;
let gif;
const as = (n) => ({ Authorization: `Bearer ${who[n].token}` });
const files = () => fs.readdirSync(process.env.UPLOAD_DIR);
// lu en mémoire : sharp garde un fichier ouvert, ce qui empêcherait de le supprimer sous Windows
const metaOf = (url) => sharp(fs.readFileSync(path.join(process.env.UPLOAD_DIR, path.basename(url)))).metadata();
const send = (by, url, buffer) => request(app).put(url).set(as(by)).attach('files', buffer, 'x.png');
const style = (by, body) => request(app).patch('/api/users/me/style').set(as(by)).send(body);
const page = async (name) => (await request(app).get(`/api/members/${name}`)).body.member;

async function signup(name, role) {
  const res = await request(app).post('/api/auth/register').send({ username: name, mail: `${name}@test.local`, password: 'motdepasse123' });
  if (role) await User.updateOne({ _id: res.body.user._id }, { role });
  return { token: res.body.token, id: res.body.user._id };
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await User.init();
  who = { lea: await signup('lea'), vip: await signup('vip', 'premium') };
  png = await sharp({ create: { width: 600, height: 200, channels: 3, background: '#c33' } }).withExif({ IFD0: { Copyright: 'secret' } }).png().toBuffer();
  const frame = (background) => sharp({ create: { width: 40, height: 40, channels: 3, background } }).png().toBuffer();
  gif = await sharp([await frame('#f00'), await frame('#00f')], { join: { animated: true } }).gif().toBuffer();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
  fs.rmSync(process.env.UPLOAD_DIR, { recursive: true, force: true });
});

describe('pictures', () => {
  it('crops the avatar, drops its metadata and replaces the old one', async () => {
    expect((await send('lea', '/api/users/me/avatar', png)).status).toBe(200);
    const [first] = files();
    expect((await send('lea', '/api/users/me/avatar', png)).status).toBe(200);
    expect(files()).toHaveLength(2); // l'image et sa miniature, l'ancienne est partie
    expect(files()).not.toContain(first);
    const { avatar } = (await page('lea')).profile.style;
    const meta = await metaOf(avatar);
    expect(meta).toMatchObject({ width: 320, height: 320, format: 'webp' });
    expect(meta.exif).toBeUndefined();
    await request(app).delete('/api/users/me/avatar').set(as('lea'));
    expect(files()).toHaveLength(0);
  });

  it('keeps an animation for premium members only', async () => {
    expect((await send('lea', '/api/users/me/avatar', gif)).status).toBe(415);
    expect((await send('vip', '/api/users/me/avatar', gif)).status).toBe(200);
    const pages = async () => (await metaOf((await page('vip')).profile.style.avatar)).pages || 1;
    expect(await pages()).toBe(2);
    await User.updateOne({ _id: who.vip.id }, { role: 'user' }); // plus premium : l'image fixe
    expect(await pages()).toBe(1);
    await User.updateOne({ _id: who.vip.id }, { role: 'premium' });
    expect((await send('vip', '/api/users/me/avatar', Buffer.from('pas une image du tout'))).status).toBe(415);
  });

  it('lets premium members use their own banner', async () => {
    expect((await send('lea', '/api/users/me/banner', png)).status).toBe(403);
    expect((await send('vip', '/api/users/me/banner', png)).status).toBe(200);
    expect((await page('vip')).profile.style.banner.url).toMatch(/^\/uploads\//);
    const before = files().length;
    await style('vip', { banner: 'nappe' });
    expect((await page('vip')).profile.style.banner).toEqual({ preset: 'nappe' });
    expect(files()).toHaveLength(before - 2);
  });
});

describe('style', () => {
  it('is free for the basics', async () => {
    expect((await style('lea', { banner: 'pois', theme: 'menthe', app_theme: 'sombre' })).status).toBe(200);
    expect((await page('lea')).profile.style).toEqual({ banner: { preset: 'pois' }, theme: 'menthe' });
    for (const paid of [{ theme: 'ocean' }, { theme: 'perso', color: '#112233' }, { frame: 'or' }, { app_theme: 'minuit' }]) expect((await style('lea', paid)).status).toBe(403);
    for (const bad of [{ banner: 'x' }, { theme: 'x' }, { app_theme: 'x' }]) expect((await style('lea', bad)).status).toBe(400);
    await style('lea', { theme: null, banner: null });
    expect((await page('lea')).profile.style).toBeUndefined();
  });

  it('hides premium choices, without losing them, when the member is no longer premium', async () => {
    expect((await style('vip', { theme: 'perso', color: '#112233', frame: 'or' })).status).toBe(200);
    expect((await style('vip', { color: 'red;}' })).status).toBe(400);
    expect((await page('vip')).profile.style).toMatchObject({ theme: 'perso', color: '#112233', frame: 'or' });
    await User.updateOne({ _id: who.vip.id }, { role: 'user' });
    const shown = (await page('vip')).profile.style;
    expect(shown).not.toHaveProperty('theme');
    expect(shown).not.toHaveProperty('frame');
    await User.updateOne({ _id: who.vip.id }, { role: 'premium' });
    expect((await page('vip')).profile.style.frame).toBe('or');
  });

  it('gives list covers to premium members', async () => {
    const mine = async (by) => (await request(app).get('/api/lists').set(as(by))).body.items[0];
    const cover = (by, id, body) => request(app).put(`/api/lists/${id}/cover`).set(as(by)).send(body);
    expect((await cover('lea', (await mine('lea'))._id, { preset: 'nappe' })).status).toBe(403);
    const list = await mine('vip');
    expect(list.thumbs).toEqual([]);
    expect((await cover('vip', list._id, { preset: 'nappe' })).body.list.cover).toEqual({ preset: 'nappe' });
    expect((await send('vip', `/api/lists/${list._id}/cover`, png)).body.list.cover.url).toMatch(/^\/uploads\//);
    expect((await cover('vip', list._id, { preset: null })).body.list.cover).toBeUndefined();
    expect((await List.findById(list._id).lean()).cover).toBeUndefined();
  });
});

describe('year recap', () => {
  it('sums up the year for everyone, in detail for premium members', async () => {
    const location = { street: '1 rue A', city: 'Paris', state: 'IDF', zip: '75001' };
    const [a, b] = await Resto.create([{ name: 'A', location, vegan: true }, { name: 'B', location: { ...location, city: 'Lyon' }, vegan: true }]);
    const log = (by, resto, day, extra) => request(app).post('/api/journal').set(as(by)).send({ resto: resto._id, day, ...extra });
    for (const by of ['lea', 'vip']) {
      await log(by, a, '2025-03-01', { rating: 5, with: ['Sam'], again: true });
      await log(by, a, '2025-03-08', { rating: 4, with: ['Sam', 'Inès'] });
      await log(by, b, '2025-07-01', { rating: 3 });
      await log(by, b, '2024-07-01');
    }
    const recap = async (by, year = 2025) => (await request(app).get(`/api/journal/recap/${year}`).set(as(by))).body.recap;
    const free = await recap('lea');
    expect(free).toMatchObject({ meals: 3, restos: 2, cities: 2, average: 4 });
    expect(free.years).toEqual(expect.arrayContaining([2025, 2024]));
    expect(free).not.toHaveProperty('details');
    const { details } = await recap('vip');
    expect(details.months[2]).toBe(2);
    expect(details.best.map((x) => [x.resto.name, x.rating])).toEqual([['A', 5], ['B', 3]]);
    expect(details.often).toMatchObject([{ resto: { name: 'A' }, times: 2 }]);
    expect(details.company[0]).toEqual({ name: 'Sam', count: 2 });
    expect((await request(app).get('/api/journal/recap/3000').set(as('lea'))).status).toBe(400);
  });
});

it('removes every picture with the account', async () => {
  await send('vip', '/api/users/me/banner', png);
  await request(app).delete('/api/users/me').set(as('vip')).send({ password: 'motdepasse123' });
  expect(files()).toHaveLength(0);
});
