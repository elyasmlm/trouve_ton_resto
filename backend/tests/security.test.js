const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
const app = require('../src/app');
const User = require('../src/models/User');
const MailCode = require('../src/models/MailCode');
const { outbox } = require('../src/services/messaging');

let mongod;
const web = { 'X-Requested-With': 'web' };
const creds = { username: 'alice', mail: 'alice@test.local', password: 'motdepasse123' };
const lastCode = () => outbox.at(-1).text.match(/\d{6}/)[0];

beforeAll(async () => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([User.init(), MailCode.init()]);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

let browser; // garde les cookies comme un navigateur
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), MailCode.deleteMany({})]);
  browser = request.agent(app);
});
const join = () => browser.post('/api/auth/register').set(web).send(creds);

describe('website session', () => {
  it('is an httpOnly cookie, and the token is never in the response', async () => {
    const res = await join();
    expect(res.status).toBe(201);
    expect(res.body.token).toBeUndefined();
    expect(res.headers['set-cookie'][0]).toMatch(/ttr_session=.*HttpOnly.*SameSite=Lax/i);
    const me = await browser.get('/api/users/me');
    expect(me.body.user.username).toBe('alice');
    expect(me.body.token).toBeUndefined();
  });

  it('cannot be used by another site to change something', async () => {
    await join();
    expect((await browser.patch('/api/users/me').send({ username: 'pirate' })).status).toBe(401);
    expect((await browser.patch('/api/users/me').set(web).send({ username: 'alice2' })).status).toBe(200);
  });

  it('ends at logout', async () => {
    await join();
    await browser.post('/api/auth/logout').set(web);
    expect((await browser.get('/api/users/me')).status).toBe(401);
  });

  it('replaces an old token', async () => {
    const { token } = (await request(app).post('/api/auth/register').send(creds)).body;
    const res = await browser.post('/api/auth/session').set({ ...web, Authorization: `Bearer ${token}` });
    expect(res.body.token).toBeUndefined();
    expect((await browser.get('/api/users/me')).status).toBe(200);
  });
});

describe('password', () => {
  it('needs the current one, and disconnects other devices', async () => {
    await join();
    const phone = (await request(app).post('/api/auth/login').send(creds)).body.token;
    const change = (password) => browser.put('/api/users/me/password').set(web).send({ password, new_password: 'nouveau-mot-1' });
    expect((await change('faux')).status).toBe(403);
    expect((await change(creds.password)).status).toBe(200);
    expect((await browser.get('/api/users/me')).status).toBe(200);
    expect((await request(app).get('/api/users/me').set({ Authorization: `Bearer ${phone}` })).status).toBe(401);
    expect((await request(app).post('/api/auth/login').send({ ...creds, password: 'nouveau-mot-1' })).status).toBe(200);
  });
});

describe('mail address', () => {
  const send = (body) => browser.post('/api/users/me/mail/code').set(web).send(body);
  const confirm = (code) => browser.post('/api/users/me/mail/confirm').set(web).send({ code });

  it('is confirmed with the code, which works once', async () => {
    await join();
    expect((await send({})).status).toBe(204);
    const code = lastCode();
    expect((await confirm(code === '000000' ? '000001' : '000000')).status).toBe(400);
    expect((await confirm(code)).body.user.mail_verified).toBe(true);
    expect((await confirm(code)).status).toBe(400);
  });

  it('changes only once the new one is confirmed, and warns the old one', async () => {
    await join();
    expect((await send({ mail: 'neuf@test.local' })).status).toBe(403);
    expect((await send({ mail: 'neuf@test.local', password: creds.password })).status).toBe(204);
    expect((await browser.get('/api/users/me')).body.user.mail).toBe(creds.mail);
    expect((await confirm(lastCode())).body.user).toMatchObject({ mail: 'neuf@test.local', mail_verified: true });
    expect(outbox.at(-1).to).toBe(creds.mail);
  });

  it('cannot take the address of another account', async () => {
    await request(app).post('/api/auth/register').send({ ...creds, username: 'bob', mail: 'bob@test.local' });
    await join();
    expect((await send({ mail: 'bob@test.local', password: creds.password })).status).toBe(409);
  });

  it('must be confirmed to publish, when the check is on', async () => {
    await join();
    process.env.REQUIRE_VERIFIED_MAIL = '1';
    const publish = () => browser.post(`/api/restos/${new mongoose.Types.ObjectId()}/reviews`).set(web).send({ rating: 4 });
    expect((await publish()).status).toBe(403);
    await User.updateOne({ mail: creds.mail }, { mail_verified: true });
    expect((await publish()).status).toBe(404); // passe le contrôle ; ce resto n'existe pas
    delete process.env.REQUIRE_VERIFIED_MAIL;
  });
});
