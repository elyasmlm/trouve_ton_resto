const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
const app = require('../src/app');
const sirene = require('../src/services/sirene');
const User = require('../src/models/User');
const Resto = require('../src/models/Resto');
const Claim = require('../src/models/Claim');
const Notification = require('../src/models/Notification');

let mongod;
let chef;
let rival;
let fan;
let root;

const address = { street: '1 rue Test', city: 'Paris', state: 'IDF', zip: '75000' };
const as = (u) => ({ Authorization: `Bearer ${u.token}` });
const base = { name: 'Chez Chef', location: address, vegan: true };

// SIRET valides (clé de Luhn) fabriqués à partir de 13 chiffres
const makeSiret = (first13) => [...Array(10).keys()].map((k) => `${first13}${k}`).find((s) => sirene.isValidSiret(s));
const SIRET = makeSiret('1234567890123');
const SIRET_2 = makeSiret('9876543210987');
const proof = (extra = {}) => ({ siret: SIRET, company_name: 'SARL Chez Chef', ...extra });

// Ce que l'API Sirene répondrait pour un établissement ouvert, de la restauration, à la bonne adresse
const sireneFound = (extra = {}) => ({
  status: 'found',
  siret: SIRET,
  legal_name: 'SARL CHEZ CHEF',
  trade_names: ['CHEZ CHEF'],
  active: true,
  naf: '56.10A',
  address: '1 RUE TEST 75000 PARIS',
  directors: ['MARIE CHEF'],
  ...extra,
});

async function signup(name, extra = {}, role) {
  const res = await request(app).post('/api/auth/register').send({ username: name, mail: `${name}@test.local`, password: 'motdepasse123', ...extra });
  if (role) await User.updateOne({ _id: res.body.user._id }, { role });
  return { token: res.body.token, id: res.body.user._id, role: res.body.user.role };
}

let lookup;
beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Resto.init(), User.init(), Claim.init()]);
  chef = await signup('chef', { role: 'restaurateur' });
  rival = await signup('rival', { role: 'restaurateur' });
  fan = await signup('fan');
  root = await signup('root', {}, 'admin');
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await Promise.all([Claim.deleteMany({}), Notification.deleteMany({}), Resto.deleteMany({}), User.updateMany({}, { $set: { restos: [] } })]);
  lookup = jest.spyOn(sirene, 'lookupSiret').mockResolvedValue(sireneFound());
});

afterEach(() => jest.restoreAllMocks());

const claim = (user, restoId, extra = {}) => request(app).post('/api/claims').set(as(user)).send({ resto: restoId, ...proof(), ...extra });

describe('registration role', () => {
  it('lets a visitor pick consumer or restaurateur, never admin or premium', async () => {
    expect(chef.role).toBe('restaurateur');
    expect(fan.role).toBe('user');
    expect((await signup('sneaky', { role: 'admin' })).role).toBe('user');
    expect((await signup('sneaky2', { role: 'premium' })).role).toBe('user');
  });
});

describe('profile name', () => {
  it('can be changed freely, within 3 to 30 characters and if not taken', async () => {
    const me = await signup('groupe');
    const ok = await request(app).patch('/api/users/me').set(as(me)).send({ username: '  Groupe Bon Goût  ' });
    expect(ok.status).toBe(200);
    expect(ok.body.user.username).toBe('Groupe Bon Goût');
    expect((await request(app).patch('/api/users/me').set(as(me)).send({ username: 'ab' })).status).toBe(400);
    expect((await request(app).patch('/api/users/me').set(as(me)).send({ username: 'x'.repeat(31) })).status).toBe(400);
    expect((await request(app).patch('/api/users/me').set(as(me)).send({ username: 'chef' })).status).toBe(409);
    expect((await request(app).patch('/api/users/me').send({ username: 'anonyme' })).status).toBe(401);
  });
});

describe('SIRET check', () => {
  it('accepts only well-formed SIRET numbers (14 digits, Luhn key), with spaces tolerated', () => {
    expect(sirene.isValidSiret(SIRET)).toBe(true);
    expect(sirene.isValidSiret(`${SIRET.slice(0, 3)} ${SIRET.slice(3, 6)} ${SIRET.slice(6, 9)} ${SIRET.slice(9)}`)).toBe(true);
    expect(sirene.isValidSiret(SIRET.slice(0, 13) + ((Number(SIRET[13]) + 1) % 10))).toBe(false);
    expect(sirene.isValidSiret('35600000000048')).toBe(true); // siège de La Poste (Luhn)
    expect(sirene.isValidSiret('35600000000015')).toBe(true); // autre établissement : somme des chiffres = 20
    expect(sirene.isValidSiret('35600000000016')).toBe(false);
    expect(sirene.isValidSiret('1234')).toBe(false);
    expect(sirene.isValidSiret('abcdefghijklmn')).toBe(false);
  });

  it('compares company names loosely (legal forms and small words ignored)', () => {
    expect(sirene.similarNames('Chez Marcel SARL', 'SARL CHEZ MARCEL')).toBe(true);
    expect(sirene.similarNames('Le Bistrot de Marcel', 'BISTROT MARCEL')).toBe(true);
    expect(sirene.similarNames('Dupont Holding', 'SARL CHEZ MARCEL')).toBe(false);
  });
});

describe('claims', () => {
  it('are reserved to restaurateur accounts and need a real resto', async () => {
    const resto = await Resto.create(base);
    expect((await request(app).post('/api/claims').send({ resto: resto._id, ...proof() })).status).toBe(401);
    expect((await claim(fan, resto._id)).status).toBe(403);
    expect((await claim(chef, 'nope')).status).toBe(400);
    expect((await claim(chef, new mongoose.Types.ObjectId())).status).toBe(404);
    const hidden = await Resto.create({ ...base, name: 'Refusé', status: 'rejected' });
    expect((await claim(chef, hidden._id)).status).toBe(404);
  });

  it('need a valid SIRET and a company name', async () => {
    const resto = await Resto.create(base);
    expect((await request(app).post('/api/claims').set(as(chef)).send({ resto: resto._id })).status).toBe(400);
    expect((await claim(chef, resto._id, { siret: '12345' })).status).toBe(400);
    expect((await claim(chef, resto._id, { siret: SIRET.slice(0, 13) + ((Number(SIRET[13]) + 1) % 10) })).status).toBe(400);
    expect((await claim(chef, resto._id, { company_name: 'x' })).status).toBe(400);
    expect((await claim(chef, resto._id, { company_name: undefined })).status).toBe(400);
    expect(lookup).not.toHaveBeenCalled();
    expect(await Claim.countDocuments()).toBe(0);
  });

  it('are refused when the SIRET is unknown or closed, but kept when the directory is unreachable', async () => {
    const resto = await Resto.create(base);
    lookup.mockResolvedValueOnce({ status: 'not_found' });
    expect((await claim(chef, resto._id)).status).toBe(400);
    lookup.mockResolvedValueOnce(sireneFound({ active: false }));
    expect((await claim(chef, resto._id)).status).toBe(400);
    expect(await Claim.countDocuments()).toBe(0);
    lookup.mockResolvedValueOnce({ status: 'unavailable' });
    const res = await claim(chef, resto._id);
    expect(res.status).toBe(201);
    expect(res.body.claim.checks).toEqual({ status: 'unavailable' });
  });

  it('are refused when the SIRET already belongs to another resto', async () => {
    await Resto.create({ ...base, name: 'Déjà pris', siret: SIRET });
    const other = await Resto.create(base);
    expect((await claim(chef, other._id)).status).toBe(409);
  });

  it('start pending with the Sirene comparison stored, and warn the admins', async () => {
    const resto = await Resto.create(base);
    const res = await claim(chef, resto._id, { siret: ` ${SIRET.slice(0, 7)} ${SIRET.slice(7)} ` });
    expect(res.status).toBe(201);
    expect(res.body.claim).toMatchObject({ status: 'pending', siret: SIRET, company_name: 'SARL Chez Chef' });
    expect(res.body.claim.checks).toMatchObject({ status: 'found', active: true, restaurant_activity: true, zip_match: true, street_match: true, company_name_match: true, resto_name_match: true });
    expect((await claim(chef, resto._id)).status).toBe(409);
    const notes = await Notification.find({ user: root.id, type: 'claim_request' });
    expect(notes).toHaveLength(1);
    expect(notes[0].message).toContain('chef');
    // en attente : aucun droit sur le resto
    expect((await request(app).patch(`/api/restos/${resto._id}`).set(as(chef)).send({ name: 'Piraté' })).status).toBe(403);
    const mine = (await request(app).get('/api/claims/mine').set(as(chef))).body;
    expect(mine.restos).toEqual([]);
    expect(mine.claims).toHaveLength(1);
    expect(mine.claims[0].resto.name).toBe('Chez Chef');
  });

  it('flag, without refusing, a company name or an address that does not match', async () => {
    const resto = await Resto.create(base);
    lookup.mockResolvedValueOnce(sireneFound({ address: '9 AVENUE DES FLEURS 69001 LYON', naf: '70.10Z' }));
    const res = await claim(chef, resto._id, { company_name: 'Dupont Holding' });
    expect(res.status).toBe(201);
    expect(res.body.claim.checks).toMatchObject({ restaurant_activity: false, zip_match: false, street_match: false, company_name_match: false });
  });

  it('can be cancelled by their author while pending, and by nobody else', async () => {
    const resto = await Resto.create(base);
    const created = (await claim(chef, resto._id)).body.claim;
    expect((await request(app).delete(`/api/claims/${created._id}`).set(as(rival))).status).toBe(404);
    expect((await request(app).delete(`/api/claims/${created._id}`).set(as(chef))).status).toBe(204);
    expect(await Claim.countDocuments()).toBe(0);
  });

  it('give ownership once an admin approves: the fiche is certified, carries the SIRET and is editable', async () => {
    const resto = await Resto.create(base);
    const created = (await claim(chef, resto._id)).body.claim;

    expect((await request(app).get('/api/admin/claims').set(as(chef))).status).toBe(403);
    const list = await request(app).get('/api/admin/claims').set(as(root));
    expect(list.body.total).toBe(1);
    expect(list.body.items[0]).toMatchObject({ siret: SIRET, company_name: 'SARL Chez Chef', user: { username: 'chef' }, resto: { name: 'Chez Chef' }, checks: { company_name_match: true } });
    expect((await request(app).get('/api/admin/stats').set(as(root))).body.claims).toBe(1);

    expect((await request(app).post(`/api/admin/claims/${created._id}/approve`).set(as(fan))).status).toBe(403);
    expect((await request(app).post(`/api/admin/claims/${created._id}/approve`).set(as(root))).status).toBe(200);

    const stored = await Resto.findById(resto._id);
    expect(stored.verified).toBe(true);
    expect(stored.siret).toBe(SIRET);
    expect((await User.findById(chef.id)).restos.map(String)).toContain(String(resto._id));
    expect(await Notification.countDocuments({ user: chef.id, type: 'claim_approved' })).toBe(1);
    expect((await request(app).patch(`/api/restos/${resto._id}`).set(as(chef)).send({ name: 'Chez Chef 2' })).status).toBe(200);
    expect((await request(app).post(`/api/admin/claims/${created._id}/approve`).set(as(root))).status).toBe(404); // déjà traitée
    expect((await request(app).get('/api/claims/mine').set(as(chef))).body.restos.map((r) => r.name)).toEqual(['Chez Chef 2']);
  });

  it('cannot be approved if another resto took the SIRET in the meantime', async () => {
    const resto = await Resto.create(base);
    const created = (await claim(chef, resto._id)).body.claim;
    await Resto.create({ ...base, name: 'Arrivé avant', siret: SIRET });
    expect((await request(app).post(`/api/admin/claims/${created._id}/approve`).set(as(root))).status).toBe(409);
    expect((await User.findById(chef.id)).restos).toHaveLength(0);
  });

  it('can be refused with a reason', async () => {
    const resto = await Resto.create({ ...base, name: 'Pris' });
    const created = (await claim(rival, resto._id, { siret: SIRET_2 })).body.claim;
    expect((await request(app).post(`/api/admin/claims/${created._id}/reject`).set(as(root)).send({})).status).toBe(400);
    expect((await request(app).post(`/api/admin/claims/${created._id}/reject`).set(as(root)).send({ reason: 'Preuve manquante' })).status).toBe(200);
    expect((await User.findById(rival.id)).restos).toHaveLength(0);
    const note = await Notification.findOne({ user: rival.id, type: 'claim_rejected' });
    expect(note.message).toContain('Preuve manquante');
    expect((await request(app).get('/api/admin/claims').set(as(root))).body.total).toBe(0);
  });
});

describe('"C\'est mon resto" on creation', () => {
  it('creates the resto unverified and asks the admin to validate the link, SIRET included', async () => {
    const res = await request(app).post('/api/restos').set(as(chef)).send({ ...base, name: 'Ma Table', mine: true, ...proof() });
    expect(res.status).toBe(201);
    expect(res.body.resto.verified).toBe(false);
    expect(res.body.claim).toMatchObject({ status: 'pending', siret: SIRET });
    expect((await User.findById(chef.id)).restos).toHaveLength(0);
    expect(await Notification.countDocuments({ user: root.id, type: 'claim_request' })).toBe(1);

    await request(app).post(`/api/admin/claims/${res.body.claim._id}/approve`).set(as(root)).expect(200);
    expect((await Resto.findById(res.body.resto._id)).verified).toBe(true);
    expect((await User.findById(chef.id)).restos.map(String)).toContain(res.body.resto._id);
  });

  it('creates nothing when the SIRET is missing, wrong or unknown', async () => {
    expect((await request(app).post('/api/restos').set(as(chef)).send({ ...base, mine: true })).status).toBe(400);
    expect((await request(app).post('/api/restos').set(as(chef)).send({ ...base, mine: true, ...proof({ siret: '123' }) })).status).toBe(400);
    lookup.mockResolvedValueOnce({ status: 'not_found' });
    expect((await request(app).post('/api/restos').set(as(chef)).send({ ...base, mine: true, ...proof() })).status).toBe(400);
    expect(await Resto.countDocuments()).toBe(0);
    expect(await Claim.countDocuments()).toBe(0);
  });

  it('is refused to consumers, and without the box a fiche stays unverified and unowned', async () => {
    expect((await request(app).post('/api/restos').set(as(fan)).send({ ...base, mine: true, ...proof() })).status).toBe(403);
    const plain = await request(app).post('/api/restos').set(as(rival)).send({ ...base, name: 'Pas mon resto' });
    expect(plain.status).toBe(201);
    expect(plain.body.resto.verified).toBe(false);
    expect(plain.body.claim).toBeUndefined();
    expect((await User.findById(rival.id)).restos.map(String)).not.toContain(plain.body.resto._id);
  });
});

describe('resending a refused request', () => {
  it('replaces the refused request with a new pending one', async () => {
    const resto = await Resto.create(base);
    const first = (await claim(chef, resto._id)).body.claim;
    await request(app).post(`/api/admin/claims/${first._id}/reject`).set(as(root)).send({ reason: 'SIRET du mauvais établissement' }).expect(200);

    const again = await claim(chef, resto._id, { company_name: 'Chez Chef SAS' });
    expect(again.status).toBe(201);
    expect(again.body.claim).toMatchObject({ status: 'pending', company_name: 'Chez Chef SAS' });
    expect(await Claim.countDocuments({ user: chef.id, resto: resto._id })).toBe(1);
    expect((await claim(chef, resto._id)).status).toBe(409); // déjà en attente
  });

  it('keeps the refusal when the new request is invalid', async () => {
    const resto = await Resto.create(base);
    const first = (await claim(chef, resto._id)).body.claim;
    await request(app).post(`/api/admin/claims/${first._id}/reject`).set(as(root)).send({ reason: 'Preuve insuffisante' }).expect(200);
    expect((await claim(chef, resto._id, { siret: '12345' })).status).toBe(400);
    expect((await Claim.findById(first._id)).status).toBe('rejected');
  });
});
