const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
const app = require('../src/app');
const auth = require('../src/routes/auth');
const { outbox } = require('../src/services/messaging');
const User = require('../src/models/User');
const PasswordReset = require('../src/models/PasswordReset');

let mongod;
let token;
const mail = 'marcel@test.local';
const post = (path, body) => request(app).post(`/api/auth/${path}`).send(body);
const login = (password, who = mail) => post('login', { mail: who, password });
const lastCode = () => outbox[outbox.length - 1].text.match(/\b(\d{6})\b/)[1];
const otherThan = (code) => (code === '000000' ? '111111' : '000000');
const forgot = async (who = mail) => {
  const res = await post('forgot-password', { mail: who });
  await auth.sendsSettled();
  return res;
};

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([User.init(), PasswordReset.init()]);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), PasswordReset.deleteMany({})]);
  outbox.length = 0;
  auth.resetLimits();
  token = (await post('register', { username: 'marcel', mail, password: 'ancien-motdepasse' })).body.token;
});

describe('login attempts', () => {
  it('blocks an account after 5 failures, even with the right password', async () => {
    for (let i = 0; i < 5; i += 1) expect((await login('mauvais-motdepasse')).status).toBe(401);
    const res = await login('ancien-motdepasse');
    expect(res.status).toBe(429);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('counts simultaneous attempts', async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => login('mauvais-motdepasse')));
    expect(results.filter((r) => r.status === 401)).toHaveLength(5);
  });

  it('does not count successful logins', async () => {
    for (let i = 0; i < 8; i += 1) expect((await login('ancien-motdepasse')).status).toBe(200);
  });

  it('blocks an address that tries many accounts', async () => {
    for (let i = 0; i < 30; i += 1) expect((await login('mauvais-motdepasse', `x${i}@test.local`)).status).toBe(401);
    expect((await login('ancien-motdepasse')).status).toBe(429);
  });

  it('limits account creation per address', async () => {
    for (let i = 0; i < 19; i += 1) await post('register', {});
    expect((await post('register', {})).status).toBe(429);
  });
});

describe('forgotten password', () => {
  it('answers the same way for an unknown address and sends nothing', async () => {
    expect((await forgot('personne@test.local')).status).toBe(204);
    expect(outbox).toHaveLength(0);
  });

  it('changes the password with the code, once, and signs out every device', async () => {
    expect((await forgot()).status).toBe(204);
    const code = lastCode();
    const body = { mail, code, password: 'nouveau-motdepasse' };
    expect((await post('reset-password', body)).status).toBe(204);
    expect((await login('nouveau-motdepasse')).status).toBe(200);
    expect((await login('ancien-motdepasse')).status).toBe(401);
    expect((await request(app).get('/api/users/me').set({ Authorization: `Bearer ${token}` })).status).toBe(401);
    expect((await post('reset-password', body)).status).toBe(400);
  });

  it('gives up after 5 wrong codes', async () => {
    await forgot();
    const code = lastCode();
    for (let i = 0; i < 5; i += 1) expect((await post('reset-password', { mail, code: otherThan(code), password: 'nouveau-motdepasse' })).status).toBe(400);
    expect((await post('reset-password', { mail, code, password: 'nouveau-motdepasse' })).status).toBe(400);
  });

  it('refuses an expired code and a short password', async () => {
    await forgot();
    const code = lastCode();
    expect((await post('reset-password', { mail, code, password: 'court' })).status).toBe(400);
    await PasswordReset.updateMany({}, { $set: { expires_at: new Date(Date.now() - 1000) } });
    expect((await post('reset-password', { mail, code, password: 'nouveau-motdepasse' })).status).toBe(400);
  });

  it('sends at most 3 codes an hour to an account', async () => {
    for (let i = 0; i < 5; i += 1) expect((await forgot()).status).toBe(204);
    expect(outbox).toHaveLength(3);
  });
});
