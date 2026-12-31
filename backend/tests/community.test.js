const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const mongoose = require('mongoose');
const sharp = require('sharp');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ttr-community-'));
const app = require('../src/app');
const Cuisine = require('../src/models/Cuisine');
const Dispute = require('../src/models/Dispute');
const Notification = require('../src/models/Notification');
const Post = require('../src/models/Post');
const Question = require('../src/models/Question');
const Resto = require('../src/models/Resto');
const RestoFollow = require('../src/models/RestoFollow');
const User = require('../src/models/User');
const { dayKey } = require('../src/services/stats');
const { signToken } = require('../src/services/tokens');

let mongod;
let n = 0;
let owner;
let resto;
const day = (offset) => dayKey(new Date(Date.now() + offset * 86_400_000));
const files = () => fs.readdirSync(process.env.UPLOAD_DIR).length;

async function member(extra = {}) {
  n += 1;
  const user = await User.create({ username: `membre${n}`, mail: `m${n}@test.local`, password: 'motdepasse123', ...extra });
  return { id: user._id, name: user.username, auth: { Authorization: `Bearer ${signToken(user)}` } };
}
const newResto = (name, extra = {}) => Resto.create({ name, location: { street: '1 rue Test', city: 'Paris', state: 'IDF', zip: '75001' }, halal_certificate: true, ...extra });
const call = (who, method, url, body) => {
  const req = request(app)[method](`/api${url}`);
  if (who) req.set(who.auth);
  return body ? req.send(body) : req;
};
const publish = (body, who = owner, r = resto) => call(who, 'post', `/restos/${r._id}/posts`, body);
const bell = async (who, type) => (await Notification.find({ user: who.id, type }).lean()).map((x) => x.message);

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Resto.init(), RestoFollow.init(), Post.init(), Question.init()]);
});
beforeEach(async () => {
  await Promise.all([Post, Question, RestoFollow, Notification, Resto].map((M) => M.deleteMany({})));
  resto = await newResto('Chez Sam');
  owner = await member({ role: 'restaurateur', restos: [resto._id] });
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
  fs.rmSync(process.env.UPLOAD_DIR, { recursive: true, force: true });
});

describe('following a resto', () => {
  it('follows without notifications by default, and only warns those who asked', async () => {
    const [quiet, keen] = await Promise.all([member(), member()]);
    const res = await call(quiet, 'put', `/restos/${resto._id}/follow`);
    expect(res.body.community).toMatchObject({ following: true, notify: false, followers: 1 });
    await call(keen, 'put', `/restos/${resto._id}/follow`, { notify: true });
    expect((await call(owner, 'get', `/restos/${resto._id}/posts`)).body.reach).toBe(1);
    expect((await publish({ type: 'dish', text: 'Un nouveau couscous le vendredi' })).status).toBe(201);
    expect(await bell(quiet, 'resto_post')).toEqual([]);
    expect(await bell(keen, 'resto_post')).toEqual(['« Chez Sam » a un nouveau plat : Un nouveau couscous le vendredi']);
  });

  it('keeps a single unread notification per resto', async () => {
    const keen = await member();
    await call(keen, 'put', `/restos/${resto._id}/follow`, { notify: true });
    await publish({ type: 'news', text: 'Première nouvelle' });
    await publish({ type: 'news', text: 'Deuxième nouvelle' });
    expect(await bell(keen, 'resto_post')).toEqual(['« Chez Sam » a une nouvelle : Deuxième nouvelle']);
  });

  it('lists what I follow, and can be undone', async () => {
    const user = await member();
    await call(user, 'put', `/restos/${resto._id}/follow`, { notify: true });
    await call(user, 'put', `/restos/${resto._id}/follow`); // suivre à nouveau ne change pas le réglage
    expect((await call(user, 'get', '/community/following')).body.items).toMatchObject([{ name: 'Chez Sam', notify: true }]);
    expect((await call(user, 'delete', `/restos/${resto._id}/follow`)).body.community).toMatchObject({ following: false, followers: 0 });
    expect((await call(null, 'put', `/restos/${resto._id}/follow`)).status).toBe(401);
    expect((await call(user, 'put', `/restos/${resto._id}/follow`, { notify: 'oui' })).status).toBe(400);
  });
});

describe('posts', () => {
  it('are only written by the resto owner, twice a day at most', async () => {
    const [stranger, admin] = await Promise.all([member({ role: 'restaurateur' }), member({ role: 'admin' })]);
    expect((await publish({ type: 'news', text: 'Pas mon resto' }, stranger)).status).toBe(403);
    expect((await publish({ type: 'news', text: 'Pas mon resto' }, admin)).status).toBe(403);
    for (let i = 0; i < 2; i += 1) expect((await publish({ type: 'news', text: `Nouvelle ${i}` })).status).toBe(201);
    expect((await publish({ type: 'news', text: 'Trop' })).status).toBe(429);
  });

  it('checks what is sent', async () => {
    const bad = [{ type: 'pub', text: 'Bonjour' }, { type: 'news', text: 'ab' }, { type: 'event', text: 'Sans date' }, { type: 'offer', text: 'Passé', day: day(-1) }, { type: 'event', text: 'Date fausse', day: '2027-02-31' }];
    for (const body of bad) expect((await publish(body)).status).toBe(400);
    expect(await Post.countDocuments()).toBe(0);
  });

  it('stores a cleaned photo, and removes it with the post', async () => {
    const image = await sharp({ create: { width: 60, height: 40, channels: 3, background: '#f4c94a' } }).png().toBuffer();
    const res = await call(owner, 'post', `/restos/${resto._id}/posts`).field('type', 'dish').field('text', 'La photo du plat').attach('files', image, 'plat.png');
    expect(res.status).toBe(201);
    expect(res.body.post).toMatchObject({ can_edit: true, photo: { url: expect.stringMatching(/^\/uploads\/.+\.webp$/) } });
    expect(files()).toBe(2);
    expect((await call(await member(), 'delete', `/restos/${resto._id}/posts/${res.body.post._id}`)).status).toBe(403);
    expect((await call(owner, 'delete', `/restos/${resto._id}/posts/${res.body.post._id}`)).status).toBe(204);
    expect(files()).toBe(0);
  });

  it('can be corrected without warning followers twice', async () => {
    const keen = await member();
    await call(keen, 'put', `/restos/${resto._id}/follow`, { notify: true });
    const { post } = (await publish({ type: 'event', text: 'Soirée grillade', day: day(3) })).body;
    await Notification.deleteMany({});
    const res = await call(owner, 'patch', `/restos/${resto._id}/posts/${post._id}`, { text: 'Soirée grillades', type: 'news' });
    expect(res.body.post).toMatchObject({ text: 'Soirée grillades', type: 'news' });
    expect(res.body.post.day).toBeUndefined();
    expect(await Notification.countDocuments()).toBe(0);
  });

  it('counts each like once', async () => {
    const user = await member();
    const { post } = (await publish({ type: 'news', text: 'Bonjour à tous' })).body;
    const url = `/restos/${resto._id}/posts/${post._id}/like`;
    await Promise.all([call(user, 'put', url), call(user, 'put', url)]);
    expect((await call(user, 'get', `/restos/${resto._id}/posts`)).body.items[0]).toMatchObject({ likes: 1, liked: true, can_edit: false });
    await call(user, 'delete', url);
    expect((await call(user, 'delete', url)).body).toEqual({ likes: 0, liked: false });
  });
});

describe('community page', () => {
  it('shows followed restos, or restos around, without what is over', async () => {
    const far = await newResto('À Lyon', { geo: { coordinates: [4.85, 45.75] } });
    const lyon = await member({ role: 'restaurateur', restos: [far._id] });
    await publish({ type: 'news', text: 'Des nouvelles de Paris' });
    await publish({ type: 'offer', text: 'Menu à moitié prix', day: day(0) }, lyon, far);
    await Post.create({ resto: resto._id, user: owner.id, type: 'offer', text: 'Terminé', day: day(-2) });
    const user = await member();
    const texts = async (query, who = user) => (await call(who, 'get', `/community${query}`)).body.items.map((p) => p.text);
    expect(await texts('')).toEqual(['Menu à moitié prix', 'Des nouvelles de Paris']);
    expect(await texts('?lat=45.76&lng=4.84', null)).toEqual(['Menu à moitié prix']);
    expect(await texts('?followed=1')).toEqual([]);
    await call(user, 'put', `/restos/${resto._id}/follow`);
    expect(await texts('?followed=1')).toEqual(['Des nouvelles de Paris']);
    expect((await call(null, 'get', '/community?followed=1')).status).toBe(401);
    expect((await call(user, 'get', '/community?before=hier')).status).toBe(400);
  });

  it('leaves out the restos and cuisines someone does not want', async () => {
    const turkish = await Cuisine.create({ cuisine_name: 'Turque' });
    await Resto.updateOne({ _id: resto._id }, { $set: { cuisines: [turkish._id] } });
    await publish({ type: 'news', text: 'Bonjour à tous' });
    const [a, b] = await Promise.all([member(), member()]);
    await call(a, 'put', `/feed/hidden/restos/${resto._id}`);
    await call(b, 'put', `/feed/hidden/cuisines/${turkish._id}`);
    for (const who of [a, b]) expect((await call(who, 'get', '/community')).body.items).toEqual([]);
  });

  it('hides the posts of a refused resto', async () => {
    await publish({ type: 'news', text: 'Bonjour à tous' });
    await Resto.updateOne({ _id: resto._id }, { $set: { status: 'rejected' } });
    expect((await call(null, 'get', '/community')).body.items).toEqual([]);
    expect((await call(null, 'get', `/restos/${resto._id}/posts`)).status).toBe(404);
  });
});

describe('questions', () => {
  const ask = (who, text = 'On peut réserver en ligne ?') => call(who, 'post', `/restos/${resto._id}/questions`, { text });

  it('goes to the owner, whose answer comes first and warns the member', async () => {
    const [asker, regular] = await Promise.all([member(), member()]);
    const { question } = (await ask(asker)).body;
    expect(await bell(owner, 'question_new')).toEqual(['Question sur « Chez Sam » : On peut réserver en ligne ?']);
    expect((await call(owner, 'get', '/claims/mine')).body.restos[0].questions).toBe(1);
    const url = `/restos/${resto._id}/questions/${question._id}/answer`;
    await call(regular, 'put', url, { text: 'Oui, je l’ai fait' });
    await call(owner, 'put', url, { text: 'Oui, sur notre site' });
    const [item] = (await call(asker, 'get', `/restos/${resto._id}/questions`)).body.items;
    expect(item).toMatchObject({ mine: true, answers: [{ official: true, user: null, text: 'Oui, sur notre site' }, { official: false, user: { username: regular.name } }] });
    expect(await bell(asker, 'question_answered')).toHaveLength(2);
    expect((await call(owner, 'get', '/claims/mine')).body.restos[0].questions).toBe(0);
  });

  it('keeps one answer per person, editable and removable', async () => {
    const [asker, helper] = await Promise.all([member(), member()]);
    const { question } = (await ask(asker)).body;
    const url = `/restos/${resto._id}/questions/${question._id}/answer`;
    await Promise.all([call(helper, 'put', url, { text: 'Oui' }), call(helper, 'put', url, { text: 'Oui !' })]);
    const res = await call(helper, 'put', url, { text: 'Oui, tous les soirs' });
    expect(res.body.question.answers).toMatchObject([{ text: 'Oui, tous les soirs', mine: true }]);
    expect((await call(helper, 'delete', url)).body.question.answers).toEqual([]);
  });

  it('lets the owner fill the page, always with an answer', async () => {
    expect((await ask(owner)).status).toBe(400);
    const res = await call(owner, 'post', `/restos/${resto._id}/questions`, { text: 'Y a-t-il une terrasse ?', answer: 'Oui, dès avril' });
    expect(res.body.question).toMatchObject({ by_resto: true, user: null, answers: [{ official: true }] });
    const other = await member();
    expect((await call(other, 'put', `/restos/${resto._id}/questions/${res.body.question._id}/answer`, { text: 'Non' })).status).toBe(403);
    expect((await call(other, 'delete', `/restos/${resto._id}/questions/${res.body.question._id}`)).status).toBe(403);
    expect((await call(owner, 'delete', `/restos/${resto._id}/questions/${res.body.question._id}`)).status).toBe(204);
  });

  it('does not let the owner erase an embarrassing question', async () => {
    const asker = await member();
    const { question } = (await ask(asker, 'Pourquoi le certificat a disparu ?')).body;
    expect((await call(owner, 'delete', `/restos/${resto._id}/questions/${question._id}`)).status).toBe(403);
    expect((await call(asker, 'delete', `/restos/${resto._id}/questions/${question._id}`)).status).toBe(204);
  });

  it('limits how many are asked in a day', async () => {
    const asker = await member();
    for (let i = 0; i < 5; i += 1) expect((await ask(asker, `Question numéro ${i} ?`)).status).toBe(201);
    expect((await ask(asker)).status).toBe(429);
  });
});

describe('moderation and data', () => {
  it('removes a reported post, question or answer', async () => {
    const [user, admin] = await Promise.all([member(), member({ role: 'admin' })]);
    const { post } = (await publish({ type: 'news', text: 'Publication douteuse' })).body;
    const { question } = (await call(user, 'post', `/restos/${resto._id}/questions`, { text: 'Question douteuse ?' })).body;
    const answered = (await call(owner, 'put', `/restos/${resto._id}/questions/${question._id}/answer`, { text: 'Réponse douteuse' })).body.question;
    const reporter = await member();
    for (const [type, target] of [['post', post._id], ['answer', answered.answers[0]._id], ['question', question._id]]) {
      expect((await call(reporter, 'post', '/reports', { type, target, reason: 'inappropriate' })).status).toBe(201);
    }
    expect((await call(reporter, 'post', '/reports', { type: 'answer', target: post._id, reason: 'spam' })).status).toBe(404);
    const { items } = (await call(admin, 'get', '/admin/reports')).body;
    expect(Object.fromEntries(items.map((i) => [i.type, i.content.text]))).toEqual({ post: 'Publication douteuse', question: 'Question douteuse ?', answer: 'Réponse douteuse' });
    for (const type of ['answer', 'question', 'post']) await call(admin, 'post', `/admin/reports/${items.find((i) => i.type === type).id}/resolve`, { action: 'remove' });
    expect([await Post.countDocuments(), await Question.countDocuments()]).toEqual([0, 0]);
    expect(await bell(owner, 'content_removed')).toHaveLength(2);
    expect(await bell(user, 'content_removed')).toHaveLength(1);
  });

  it('erases what an impostor published when the resto changes hands', async () => {
    const [real, admin, asker] = await Promise.all([member({ role: 'restaurateur' }), member({ role: 'admin' }), member()]);
    await publish({ type: 'news', text: 'Je me fais passer pour le patron' });
    await call(owner, 'post', `/restos/${resto._id}/questions`, { text: 'C’est halal ?', answer: 'Faux' });
    const { question } = (await call(asker, 'post', `/restos/${resto._id}/questions`, { text: 'Ouvert le lundi ?' })).body;
    await call(owner, 'put', `/restos/${resto._id}/questions/${question._id}/answer`, { text: 'Faux aussi' });
    const dispute = await Dispute.create({ resto: resto._id, challenger: real.id, against: [owner.id], siret: '73282932000074', company_name: 'Sam SARL', message: 'C’est mon restaurant' });
    expect((await call(admin, 'post', `/admin/disputes/${dispute._id}/resolve`, { outcome: 'transfer', note: 'Preuve reçue' })).status).toBe(200);
    expect(await Post.countDocuments()).toBe(0);
    expect(await Question.find().lean()).toMatchObject([{ text: 'Ouvert le lundi ?', answers: [] }]);
  });

  it('gives the data back, then deletes it with the account', async () => {
    const user = await member();
    const { post } = (await publish({ type: 'news', text: 'Bonjour à tous' })).body;
    await call(user, 'put', `/restos/${resto._id}/posts/${post._id}/like`);
    await call(user, 'put', `/restos/${resto._id}/follow`);
    await call(user, 'post', `/restos/${resto._id}/questions`, { text: 'Ouvert le lundi ?' });
    const other = (await call(await member(), 'post', `/restos/${resto._id}/questions`, { text: 'Et le mardi ?' })).body.question;
    await call(user, 'put', `/restos/${resto._id}/questions/${other._id}/answer`, { text: 'Oui' });
    expect((await call(user, 'get', '/users/me/export')).body).toMatchObject({ questions: [{ text: 'Ouvert le lundi ?' }], answers: [{ question: 'Et le mardi ?', text: 'Oui' }], restos_followed: [{ notify: false }] });
    expect((await call(user, 'delete', '/users/me', { password: 'motdepasse123' })).status).toBe(204);
    expect(await RestoFollow.countDocuments()).toBe(0);
    expect(await Post.findById(post._id).lean()).toMatchObject({ likes: 0 });
    expect(await Question.find().lean()).toMatchObject([{ text: 'Et le mardi ?', answers: [] }]);
  });

  it('disappears with the resto', async () => {
    const admin = await member({ role: 'admin' });
    await publish({ type: 'news', text: 'Bonjour à tous' });
    await call(admin, 'put', `/restos/${resto._id}/follow`);
    expect((await call(admin, 'delete', `/restos/${resto._id}`)).status).toBe(204);
    expect([await Post.countDocuments(), await RestoFollow.countDocuments()]).toEqual([0, 0]);
  });
});
