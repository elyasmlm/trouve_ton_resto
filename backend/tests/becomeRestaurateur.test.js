const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
const app = require('../src/app');
const User = require('../src/models/User');

let mongod;
let token;
let id;
const become = () => request(app).post('/api/users/me/restaurateur').set({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await User.init();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await User.deleteMany({});
  const res = await request(app).post('/api/auth/register').send({ username: 'marcel', mail: 'marcel@test.local', password: 'motdepasse123' });
  token = res.body.token;
  id = res.body.user._id;
});

describe('POST /api/users/me/restaurateur', () => {
  it('requires authentication', async () => {
    expect((await request(app).post('/api/users/me/restaurateur')).status).toBe(401);
  });

  it('turns a member into a restaurateur, and can be repeated', async () => {
    const res = await become();
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('restaurateur');
    expect((await become()).status).toBe(200);
    expect((await User.findById(id).lean()).role).toBe('restaurateur');
  });

  it.each(['admin', 'premium'])('leaves a %s account unchanged', async (role) => {
    await User.updateOne({ _id: id }, { role });
    expect((await become()).status).toBe(409);
    expect((await User.findById(id).lean()).role).toBe(role);
  });
});
