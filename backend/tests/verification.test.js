const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
const app = require('../src/app');
const sirene = require('../src/services/sirene');
const { outbox } = require('../src/services/messaging');
const challenges = require('../src/services/challenges');
const User = require('../src/models/User');
const Resto = require('../src/models/Resto');
const Place = require('../src/models/Place');
const Claim = require('../src/models/Claim');
const Dispute = require('../src/models/Dispute');
const Challenge = require('../src/models/Challenge');
const Notification = require('../src/models/Notification');

let mongod;
let owner;
let rival;
let fan;
let root;

const address = { street: '1 rue Test', city: 'Paris', state: 'IDF', zip: '75000' };
const as = (u) => ({ Authorization: `Bearer ${u.token}` });
const makeSiret = (first13) => [...Array(10).keys()].map((k) => `${first13}${k}`).find((s) => sirene.isValidSiret(s));
const SIRET_OWNER = makeSiret('1234567890123');
const SIRET_RIVAL = makeSiret('9876543210987');
const found = (siret, extra = {}) => ({ status: 'found', siret, legal_name: 'SARL CHEZ CHEF', trade_names: [], active: true, naf: '56.10A', address: '1 RUE TEST 75000 PARIS', directors: [], ...extra });
const lastCode = () => outbox[outbox.length - 1].text.match(/\b(\d{6})\b/)[1];

async function signup(name, role) {
  const res = await request(app).post('/api/auth/register').send({ username: name, mail: `${name}@test.local`, password: 'motdepasse123', ...(role === 'restaurateur' && { role }) });
  if (role === 'admin') await User.updateOne({ _id: res.body.user._id }, { role });
  return { token: res.body.token, id: res.body.user._id };
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Resto.init(), User.init(), Claim.init(), Place.init(), Dispute.init()]);
  owner = await signup('owner', 'restaurateur');
  rival = await signup('rival', 'restaurateur');
  fan = await signup('fan');
  root = await signup('root', 'admin');
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await Promise.all([Claim.deleteMany({}), Dispute.deleteMany({}), Challenge.deleteMany({}), Place.deleteMany({}), Notification.deleteMany({}), Resto.deleteMany({}), User.updateMany({}, { $set: { restos: [] } })]);
  outbox.length = 0;
  jest.spyOn(sirene, 'lookupSiret').mockImplementation(async (siret) => found(siret));
});

afterEach(() => jest.restoreAllMocks());

describe('contact helpers', () => {
  it('masks e-mails and phone numbers', () => {
    expect(challenges.mask('email', 'marcel@chezmarcel.fr')).toBe('m***@c***.fr');
    expect(challenges.mask('sms', '+33612345678')).toBe('+33 6 ** ** ** 78');
  });

  it('normalizes phone numbers and rejects nonsense', () => {
    expect(challenges.normalizePhone('06 12 34 56 78')).toBe('+33612345678');
    expect(challenges.normalizePhone('+33 (0)1 23 45 67 89'.replace('(0)', ''))).toBe('+33123456789');
    expect(challenges.normalizePhone('abc')).toBeNull();
    expect(challenges.normalizePhone('123')).toBeNull();
  });
});

describe('claim proof by code', () => {
  let resto;
  let claim;

  beforeEach(async () => {
    resto = await Resto.create({ name: 'Chez Chef', location: address, vegan: true, website: 'https://www.chezchef.fr', geo: { type: 'Point', coordinates: [2.35, 48.85] } });
    claim = (await request(app).post('/api/claims').set(as(owner)).send({ resto: resto._id, siret: SIRET_OWNER, company_name: 'SARL Chez Chef' })).body.claim;
  });

  const start = (body, user = owner) => request(app).post(`/api/claims/${claim._id}/verification`).set(as(user)).send(body);
  const confirm = (code, user = owner) => request(app).post(`/api/claims/${claim._id}/verification/confirm`).set(as(user)).send({ code });

  it('sends a code to the typed e-mail, and records the proof once the code is entered', async () => {
    expect((await start({ channel: 'email', target: 'pas un mail' })).status).toBe(400);
    const res = await start({ channel: 'email', target: 'Contact@ChezChef.fr' });
    expect(res.status).toBe(201);
    expect(res.body.challenge).toMatchObject({ channel: 'email', masked: 'c***@c***.fr', source: 'typed', status: 'pending', attempts_left: 5 });
    expect(JSON.stringify(res.body)).not.toContain('contact@chezchef.fr');
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ channel: 'email', to: 'contact@chezchef.fr' });

    expect((await confirm('000000')).status).toBe(400); // mauvais code
    const ok = await confirm(lastCode());
    expect(ok.status).toBe(200);
    expect(ok.body.proof).toMatchObject({ channel: 'email', masked: 'c***@c***.fr', source: 'typed', same_domain: true });

    const list = await request(app).get('/api/admin/claims').set(as(root));
    expect(list.body.items[0].proof).toMatchObject({ same_domain: true, challenge: { target: 'contact@chezchef.fr', source: 'typed' } });
  });

  it('flags an e-mail whose domain differs from the resto website', async () => {
    await start({ channel: 'email', target: 'someone@gmail.com' });
    expect((await confirm(lastCode())).body.proof.same_domain).toBe(false);
  });

  it('proposes the contacts known for the resto, masked, and sends to the one chosen', async () => {
    await Place.create({ _id: 'p1', name: 'Chez Chef', name_norm: 'chez chef', geo: { type: 'Point', coordinates: [2.3501, 48.8501] }, emails: ['marcel@chezchef.fr'], phones: ['01 23 45 67 89'] });
    await Place.create({ _id: 'p2', name: 'Autre Resto', name_norm: 'autre resto', geo: { type: 'Point', coordinates: [2.3501, 48.8501] }, emails: ['voisin@autre.fr'] });
    const res = await request(app).get(`/api/claims/${claim._id}/contacts`).set(as(owner));
    expect(res.status).toBe(200);
    expect(res.body.items.map((c) => [c.channel, c.masked, c.from])).toEqual([
      ['email', 'm***@c***.fr', 'base de lieux'],
      ['sms', '+33 1 ** ** ** 89', 'base de lieux'],
    ]);
    expect(JSON.stringify(res.body)).not.toContain('marcel@chezchef.fr');

    const sent = await start({ channel: 'email', index: 0 });
    expect(sent.body.challenge.source).toBe('known');
    expect(outbox[0].to).toBe('marcel@chezchef.fr');
    expect((await start({ channel: 'email', index: 1 })).status).toBe(400); // l'index 1 est un numéro, pas un e-mail
    await confirm(lastCode());
    expect((await Claim.findById(claim._id)).proof).toMatchObject({ source: 'known', same_domain: true });
  });

  it('keeps the hourly limit when the request is cancelled and sent again', async () => {
    for (let i = 0; i < 3; i += 1) expect((await start({ channel: 'email', target: `a${i}@b.fr` })).status).toBe(201);
    await request(app).delete(`/api/claims/${claim._id}`).set(as(owner)).expect(204);
    claim = (await request(app).post('/api/claims').set(as(owner)).send({ resto: resto._id, siret: SIRET_OWNER, company_name: 'SARL Chez Chef' })).body.claim;
    expect((await start({ channel: 'email', target: 'autre@b.fr' })).status).toBe(429);
    expect(outbox).toHaveLength(3);
  });

  it('limits the codes sent to one recipient, whoever asks', async () => {
    for (let i = 0; i < 3; i += 1) await start({ channel: 'email', target: 'victime@b.fr' }).expect(201);
    const other = (await request(app).post('/api/claims').set(as(rival)).send({ resto: resto._id, siret: SIRET_RIVAL, company_name: 'SARL Chez Chef' })).body.claim;
    const res = await request(app).post(`/api/claims/${other._id}/verification`).set(as(rival)).send({ channel: 'email', target: 'victime@b.fr' });
    expect(res.status).toBe(429);
    expect(outbox).toHaveLength(3);
  });

  it('limits one account across restos', async () => {
    const send = async (n) => {
      const r = await Resto.create({ name: `Resto ${n}`, location: address, vegan: true });
      const c = (await request(app).post('/api/claims').set(as(owner)).send({ resto: r._id, siret: SIRET_OWNER, company_name: 'SARL Chez Chef' })).body.claim;
      return request(app).post(`/api/claims/${c._id}/verification`).set(as(owner)).send({ channel: 'email', target: `r${n}@b.fr` });
    };
    for (let i = 0; i < 10; i += 1) expect((await send(i)).status).toBe(201);
    expect((await send(10)).status).toBe(429);
  });

  it('does not let simultaneous requests go over the limit', async () => {
    const all = await Promise.all([0, 1, 2, 3, 4, 5].map((i) => start({ channel: 'email', target: `p${i}@b.fr` })));
    expect(all.filter((r) => r.status === 201).length).toBeLessThanOrEqual(3);
    expect(outbox.length).toBeLessThanOrEqual(3);
  });

  it('is limited to three codes an hour, five wrong guesses and fifteen minutes per code', async () => {
    for (let i = 0; i < 3; i += 1) expect((await start({ channel: 'email', target: 'a@b.fr' })).status).toBe(201);
    expect((await start({ channel: 'email', target: 'a@b.fr' })).status).toBe(429);

    for (let i = 0; i < 5; i += 1) expect((await confirm('111111')).status).toBe(400);
    expect((await confirm(lastCode())).status).toBe(429); // trop d'essais : même le bon code est refusé

    await Challenge.deleteMany({});
    await start({ channel: 'email', target: 'a@b.fr' });
    await Challenge.updateOne({}, { $set: { expires_at: new Date(Date.now() - 1000) } });
    expect((await confirm(lastCode())).status).toBe(410);
  });

  it('only works for the author of a pending claim', async () => {
    expect((await start({ channel: 'email', target: 'a@b.fr' }, rival)).status).toBe(404);
    expect((await start({ channel: 'email', target: 'a@b.fr' }, fan)).status).toBe(403);
    expect((await confirm('123456', owner)).status).toBe(404); // aucun code envoyé
  });
});

describe('usurpation reports (disputes)', () => {
  let resto;

  // le resto appartient à « owner » ; « rival » prétend que c'est le sien
  beforeEach(async () => {
    resto = await Resto.create({ name: 'Chez Chef', location: address, vegan: true, siret: SIRET_OWNER, verified: true });
    await User.updateOne({ _id: owner.id }, { $set: { restos: [resto._id] } });
  });

  const report = (body = {}, user = rival) =>
    request(app).post('/api/disputes').set(as(user)).send({ resto: resto._id, siret: SIRET_RIVAL, company_name: 'SARL Chez Chef', message: 'Ce restaurant est le mien, ce compte n’y a aucun droit.', ...body });

  it('can be sent by another restaurateur, and warns the owner and the admins', async () => {
    const res = await report();
    expect(res.status).toBe(201);
    const stored = await Dispute.findOne();
    expect(stored).toMatchObject({ siret: SIRET_RIVAL, same_siret_as_resto: false, status: 'open' });
    expect(stored.checks.company_name_match).toBe(true);
    expect(await Notification.countDocuments({ user: owner.id, type: 'dispute_opened' })).toBe(1);
    expect(await Notification.countDocuments({ user: root.id, type: 'dispute_report' })).toBe(1);
    expect((await request(app).get('/api/admin/stats').set(as(root))).body.disputes).toBe(1);
  });

  it('is refused for consumers, the owner themselves, a resto without owner, and invalid input', async () => {
    expect((await report({}, fan)).status).toBe(403);
    expect((await report({}, owner)).status).toBe(409);
    expect((await report({ message: 'court' })).status).toBe(400);
    expect((await report({ siret: '123' })).status).toBe(400);
    const free = await Resto.create({ name: 'Libre', location: address, vegan: true });
    expect((await report({ resto: free._id })).status).toBe(409);
    expect((await report()).status).toBe(201);
    expect((await report()).status).toBe(409); // déjà signalé
  });

  describe('once reported', () => {
    let dispute;
    beforeEach(async () => {
      await report();
      dispute = await Dispute.findOne();
    });
    const adminStart = (body, user = root) => request(app).post(`/api/admin/disputes/${dispute._id}/verification`).set(as(user)).send(body);
    const verify = (code, user) => request(app).post(`/api/disputes/${dispute._id}/verify`).set(as(user)).send({ code });

    it('lets the admin type the restaurant contact himself, then sends a code to it and warns both parties', async () => {
      expect((await adminStart({ channel: 'email', target: 'resto@chezchef.fr' }, owner)).status).toBe(403);
      expect((await adminStart({ channel: 'email', target: 'oups' })).status).toBe(400);
      const res = await adminStart({ channel: 'email', target: 'resto@chezchef.fr' });
      expect(res.status).toBe(200);
      expect(outbox.at(-1)).toMatchObject({ channel: 'email', to: 'resto@chezchef.fr' });
      expect((await Dispute.findById(dispute._id)).status).toBe('verifying');
      for (const u of [owner, rival]) {
        const note = await Notification.findOne({ user: u.id, type: 'dispute_verification' });
        expect(note.message).toContain('r***@c***.fr');
        expect(note.message).not.toContain('resto@chezchef.fr');
      }
      const list = await request(app).get('/api/admin/disputes').set(as(root));
      expect(list.body.items[0]).toMatchObject({ challenger: { username: 'rival' }, challenge: { target: 'resto@chezchef.fr', source: 'admin' } });
      expect(list.body.items[0].against.map((u) => u.username)).toEqual(['owner']);
    });

    it('records which party entered the right code; outsiders and wrong codes are refused', async () => {
      await adminStart({ channel: 'email', target: 'resto@chezchef.fr' });
      const code = lastCode();
      expect((await verify(code, fan)).status).toBe(404);
      expect((await verify('000000', rival)).status).toBe(400);
      const ok = await verify(code, rival);
      expect(ok.body).toMatchObject({ status: 'verified', verified_role: 'challenger' });
      expect(await Notification.countDocuments({ user: root.id, type: 'dispute_verified' })).toBe(1);
      expect((await verify(code, owner)).status).toBe(409); // déjà validé
    });

    it('shows each party their own side only', async () => {
      await adminStart({ channel: 'email', target: 'resto@chezchef.fr' });
      const asRival = (await request(app).get('/api/disputes/mine').set(as(rival))).body.items[0];
      const asOwner = (await request(app).get('/api/disputes/mine').set(as(owner))).body.items[0];
      expect(asRival).toMatchObject({ role: 'challenger', status: 'verifying', challenge: { masked: 'r***@c***.fr', attempts_left: 5 } });
      expect(asOwner).toMatchObject({ role: 'owner', status: 'verifying' });
      expect(asOwner.message).toBeUndefined();
      expect(JSON.stringify(asOwner)).not.toContain('rival');
      expect((await request(app).get('/api/disputes/mine').set(as(fan))).body.items).toEqual([]);
    });

    it('moves the resto to the challenger when the admin decides so', async () => {
      const res = await request(app).post(`/api/admin/disputes/${dispute._id}/resolve`).set(as(root)).send({ outcome: 'transfer', note: 'Code saisi par le signalant' });
      expect(res.status).toBe(200);
      expect((await User.findById(owner.id)).restos).toHaveLength(0);
      expect((await User.findById(rival.id)).restos.map(String)).toEqual([String(resto._id)]);
      expect((await Resto.findById(resto._id)).siret).toBe(SIRET_RIVAL);
      expect(await Notification.countDocuments({ user: rival.id, type: 'dispute_resolved' })).toBe(1);
      expect((await Notification.findOne({ user: owner.id, type: 'dispute_resolved' })).message).toContain('n’est plus rattaché');
      expect((await request(app).get('/api/admin/disputes').set(as(root))).body.total).toBe(0);
      expect((await request(app).post(`/api/admin/disputes/${dispute._id}/resolve`).set(as(root)).send({ outcome: 'keep', note: 'déjà fait' })).status).toBe(404);
    });

    it('keeps the owner when the admin confirms the existing link', async () => {
      await request(app).post(`/api/admin/disputes/${dispute._id}/resolve`).set(as(root)).send({ outcome: 'keep', note: 'Le propriétaire a validé le code' }).expect(200);
      expect((await User.findById(owner.id)).restos.map(String)).toEqual([String(resto._id)]);
      expect((await User.findById(rival.id)).restos).toHaveLength(0);
      expect((await Resto.findById(resto._id)).siret).toBe(SIRET_OWNER);
      expect((await Notification.findOne({ user: owner.id, type: 'dispute_resolved' })).message).toContain('confirmé');
    });

    it('needs a valid outcome, a note, and an admin', async () => {
      const url = `/api/admin/disputes/${dispute._id}/resolve`;
      expect((await request(app).post(url).set(as(root)).send({ outcome: 'transfer' })).status).toBe(400);
      expect((await request(app).post(url).set(as(root)).send({ outcome: 'nope', note: 'abcd' })).status).toBe(400);
      expect((await request(app).post(url).set(as(owner)).send({ outcome: 'keep', note: 'abcd' })).status).toBe(403);
    });
  });

  it('exposes whether a resto has an owner, without saying who', async () => {
    const detail = (await request(app).get(`/api/restos/${resto._id}`)).body.resto;
    expect(detail.has_owner).toBe(true);
    expect(JSON.stringify(detail)).not.toContain(owner.id);
    const free = await Resto.create({ name: 'Libre', location: address, vegan: true });
    expect((await request(app).get(`/api/restos/${free._id}`)).body.resto.has_owner).toBe(false);
  });
});
