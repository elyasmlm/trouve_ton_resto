const http = require('http');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
const app = require('../src/app');
const Follow = require('../src/models/Follow');
const Group = require('../src/models/Group');
const Message = require('../src/models/Message');
const Notification = require('../src/models/Notification');
const OpenHours = require('../src/models/OpenHours');
const Outing = require('../src/models/Outing');
const Resto = require('../src/models/Resto');
const User = require('../src/models/User');

let mongod;
let who;
let restos;
let id;
const as = (n) => ({ Authorization: `Bearer ${who[n].token}` });
const call = (by, method, url, body) => request(app)[method](`/api/groups${url}`).set(as(by)).send(body);
const see = async (by) => (await call(by, 'get', `/${id}`)).body;
const befriend = (a, b) => Follow.create([{ follower: who[a].id, member: who[b].id }, { follower: who[b].id, member: who[a].id }]);

async function signup(name, role) {
  const res = await request(app).post('/api/auth/register').send({ username: name, mail: `${name}@test.local`, password: 'motdepasse123' });
  if (role) await User.updateOne({ _id: res.body.user._id }, { role });
  return { token: res.body.token, id: res.body.user._id };
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([User.init(), Resto.init(), Group.init(), Follow.init()]);
  who = { lea: await signup('lea'), tom: await signup('tom'), max: await signup('max'), root: await signup('root', 'admin') };
  const location = { street: '1 rue A', city: 'Paris', state: 'IDF', zip: '75001' };
  restos = await Resto.create(['A', 'B', 'C'].map((n) => ({ name: `Resto ${n}`, location, vegan: true })));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await Promise.all([Group, Outing, Message, Notification, Follow].map((M) => M.deleteMany({})));
  id = (await call('lea', 'post', '', { name: 'Les affamés' })).body.group._id;
  const { invite_code: code } = (await see('lea')).group;
  await call('tom', 'post', `/join/${code}`);
});

const start = async (body = {}) => (await call('lea', 'post', `/${id}/outings`, body)).body.outing._id;
const propose = async (by, outing, resto) => call(by, 'post', `/${id}/outings/${outing}/choices`, { resto: resto._id });
const vote = (by, outing, choice, v) => call(by, 'put', `/${id}/outings/${outing}/choices/${choice}/vote`, { vote: v });
const choiceOf = async (outing, resto) => (await see('lea')).outings.find((o) => o._id === outing).choices.find((c) => c.resto._id === String(resto._id));

describe('group', () => {
  it('is invisible to anyone outside', async () => {
    for (const [method, url] of [['get', ''], ['get', '/live'], ['get', '/messages'], ['post', '/messages'], ['post', '/outings'], ['patch', ''], ['delete', '']]) expect((await call('max', method, `/${id}${url}`, { text: 'x' })).status).toBe(404);
    expect((await call('root', 'get', `/${id}`)).status).toBe(404); // même la modération
    expect((await request(app).get(`/api/groups/${id}`)).status).toBe(401);
  });

  it('is joined with a link, which can be renewed', async () => {
    const { invite_code: old } = (await see('lea')).group;
    expect((await call('max', 'get', `/join/${old}`)).body.group).toMatchObject({ name: 'Les affamés', members: 2, owner: 'lea', joined: false });
    expect((await call('tom', 'patch', `/${id}`, { new_invite: true })).status).toBe(403);
    await call('lea', 'patch', `/${id}`, { new_invite: true });
    expect((await call('max', 'post', `/join/${old}`)).status).toBe(404);
    const { invite_code: code } = (await see('lea')).group;
    await Promise.all([call('max', 'post', `/join/${code}`), call('max', 'post', `/join/${code}`)]);
    expect((await see('max')).group.members.map((m) => m.username).sort()).toEqual(['lea', 'max', 'tom']);
  });

  it('only lets you add friends directly', async () => {
    expect((await call('lea', 'post', `/${id}/members`, { username: 'max' })).status).toBe(403);
    await befriend('lea', 'max');
    expect((await call('lea', 'post', `/${id}/members`, { username: 'max' })).status).toBe(200);
    expect(await Notification.countDocuments({ user: who.max.id, type: 'group_added' })).toBe(1);
  });

  it('survives its creator leaving, and disappears with the last member', async () => {
    expect((await call('tom', 'delete', `/${id}/members/${who.lea.id}`)).status).toBe(403);
    await call('lea', 'delete', `/${id}/members/${who.lea.id}`);
    expect((await see('tom')).group.is_owner).toBe(true);
    await call('tom', 'delete', `/${id}/members/${who.tom.id}`);
    expect([await Group.countDocuments(), await Message.countDocuments()]).toEqual([0, 0]);
  });

  it('keeps a removed member out, even with the old link', async () => {
    const { invite_code: code } = (await see('lea')).group;
    await call('lea', 'delete', `/${id}/members/${who.tom.id}`);
    expect((await call('tom', 'get', `/${id}`)).status).toBe(404);
    expect((await call('tom', 'post', `/join/${code}`)).status).toBe(404);
  });

  it('never leaks private data about members', async () => {
    expect(JSON.stringify(await see('tom'))).not.toMatch(/@test\.local|preferences|password/);
  });
});

describe('outing', () => {
  it('collects proposals and votes, best first', async () => {
    const o = await start({ title: 'Vendredi soir' });
    expect((await propose('lea', o, restos[0])).status).toBe(201);
    expect((await propose('tom', o, restos[0])).status).toBe(409);
    await propose('tom', o, restos[1]);
    const [a, b] = [await choiceOf(o, restos[0]), await choiceOf(o, restos[1])];
    expect(a).toMatchObject({ mine: 'yes', score: 2 }); // proposer, c'est voter pour
    await vote('tom', o, a._id, 'no');
    await vote('lea', o, b._id, 'maybe');
    const [outing] = (await see('lea')).outings;
    expect(outing.choices.map((c) => [c.resto.name, c.score])).toEqual([['Resto B', 3], ['Resto A', 0]]);
    expect(outing.choices[1].votes).toEqual({ yes: [who.lea.id], maybe: [], no: [who.tom.id] });
    await vote('tom', o, a._id, null);
    expect((await choiceOf(o, restos[0])).score).toBe(2);
    expect((await vote('tom', o, a._id, 'bof')).status).toBe(400);
  });

  it('is decided by its host: the favourite, a chosen one, or a draw between equals', async () => {
    const o = await start();
    expect((await call('lea', 'post', `/${id}/outings/${o}/decide`)).status).toBe(400); // rien de proposé
    await propose('tom', o, restos[0]);
    await propose('tom', o, restos[1]);
    const b = await choiceOf(o, restos[1]);
    await vote('lea', o, b._id, 'yes');
    expect((await call('tom', 'post', `/${id}/outings/${o}/decide`)).status).toBe(403);
    const { outing } = (await call('lea', 'post', `/${id}/outings/${o}/decide`)).body;
    expect(outing).toMatchObject({ status: 'decided', winner: { name: 'Resto B' }, drawn: false });
    expect((await vote('tom', o, b._id, 'no')).status).toBe(409);
    expect((await propose('tom', o, restos[2])).status).toBe(409);
    expect((await call('lea', 'post', `/${id}/outings/${o}/decide`)).status).toBe(409);
    expect(await Notification.countDocuments({ user: who.tom.id, type: 'outing_decided' })).toBe(1);

    const tie = await start();
    await propose('tom', tie, restos[0]);
    await propose('tom', tie, restos[1]);
    expect((await call('lea', 'post', `/${id}/outings/${tie}/decide`)).body.outing.drawn).toBe(true);
    const picked = await start();
    await propose('tom', picked, restos[0]);
    await propose('lea', picked, restos[2]);
    expect((await call('lea', 'post', `/${id}/outings/${picked}/decide`, { choice: (await choiceOf(picked, restos[2]))._id })).body.outing.winner.name).toBe('Resto C');
  });

  it('says who will be open at that time', async () => {
    const when = new Date(Date.now() + 2 * 86_400_000);
    const o = await start({ when });
    await propose('lea', o, restos[0]);
    await propose('lea', o, restos[1]);
    const always = [{ open: '00:00', close: '00:00' }];
    await OpenHours.create({ resto: restos[0]._id, timezone: 'Europe/Paris', weekly: Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, always])) });
    expect((await choiceOf(o, restos[0])).resto.open).toBe(true);
    expect((await choiceOf(o, restos[1])).resto.open).toBeNull(); // horaires inconnus
    expect((await call('lea', 'post', `/${id}/outings`, { when: '2001-01-01' })).status).toBe(400);
  });

  it('forgets the votes of someone who leaves', async () => {
    const o = await start();
    await propose('tom', o, restos[0]);
    await call('tom', 'delete', `/${id}/members/${who.tom.id}`);
    expect((await choiceOf(o, restos[0])).score).toBe(0);
  });

  it('lists my open outings with everyone’s votes, to vote without opening the group', async () => {
    const o = await start({ title: 'Midi' });
    await propose('tom', o, restos[0]);
    const { items } = (await call('tom', 'get', '/outings/votes')).body;
    expect(items).toEqual([expect.objectContaining({ _id: o, title: 'Midi', group: { _id: id, name: 'Les affamés' } })]);
    expect(items[0].choices[0]).toMatchObject({ resto: { _id: restos[0].id }, votes: { no: [] } });
    expect((await call('max', 'get', '/outings/votes')).body.items).toEqual([]);
  });

  it('lists my open outings, to propose from a resto page', async () => {
    const o = await start({ title: 'Midi' });
    await propose('tom', o, restos[0]);
    expect((await call('tom', 'get', '/outings/open')).body.items).toEqual([expect.objectContaining({ _id: o, title: 'Midi', group: { _id: id, name: 'Les affamés' }, restos: [restos[0].id] })]);
    expect((await call('max', 'get', '/outings/open')).body.items).toEqual([]);
  });

  it('suggests restos for the whole group', async () => {
    expect((await call('lea', 'get', `/${id}/ideas`)).status).toBe(400);
    expect((await call('lea', 'get', `/${id}/ideas?city=paris`)).body.items.length).toBe(3);
  });
});

describe('chat', () => {
  it('counts unread messages and notifies once', async () => {
    for (const text of ['Salut', 'On mange où ?']) await call('lea', 'post', `/${id}/messages`, { text });
    expect((await call('tom', 'get', '')).body.items[0].unread).toBe(2);
    expect((await call('lea', 'get', '')).body.items[0].unread).toBe(0);
    expect(await Notification.countDocuments({ user: who.tom.id, type: 'group_message' })).toBe(1);
    await call('tom', 'post', `/${id}/read`);
    expect((await call('tom', 'get', '')).body.items[0].unread).toBe(0);
    for (const text of ['', '   ', 'x'.repeat(1001), 3]) expect((await call('lea', 'post', `/${id}/messages`, { text })).status).toBe(400);
  });

  it('pages back, and lets you delete your own messages', async () => {
    await Message.insertMany(Array.from({ length: 55 }, (_, i) => ({ group: id, user: who.lea.id, text: `m${i}` })));
    const { messages, more } = await see('tom');
    expect([messages.length, more, messages.at(-1).text]).toEqual([50, true, 'm54']);
    const older = (await call('tom', 'get', `/${id}/messages?before=${messages[0]._id}`)).body;
    expect(older.more).toBe(false);
    expect(older.messages.at(-1).text).toBe('m4');
    expect((await call('tom', 'delete', `/${id}/messages/${messages[0]._id}`)).status).toBe(404);
    expect((await call('lea', 'delete', `/${id}/messages/${messages[0]._id}`)).status).toBe(204);
  });

  it('can be reported by members only', async () => {
    const { message } = (await call('lea', 'post', `/${id}/messages`, { text: 'Insulte' })).body;
    const report = (by) => request(app).post('/api/reports').set(as(by)).send({ type: 'message', target: message._id, reason: 'inappropriate' });
    expect((await report('max')).status).toBe(404);
    expect((await report('tom')).status).toBe(201);
    const [item] = (await request(app).get('/api/admin/reports').set(as('root'))).body.items;
    expect(item.content).toMatchObject({ text: 'Insulte', user: { username: 'lea' } });
    await request(app).post(`/api/admin/reports/${item.id}/resolve`).set(as('root')).send({ action: 'remove' });
    expect(await Message.exists({ _id: message._id })).toBeNull();
  });

  it('arrives live, and stops when you are removed', async () => {
    const server = app.listen(0);
    const events = [];
    let ended;
    const closed = new Promise((resolve) => (ended = resolve));
    await new Promise((ready) => {
      http.get({ port: server.address().port, path: `/api/groups/${id}/live`, headers: as('tom') }, (res) => {
        res.setEncoding('utf8');
        res.on('data', (d) => events.push(d));
        res.on('end', ended);
        ready();
      });
    });
    await call('lea', 'post', `/${id}/messages`, { text: 'En direct' });
    expect(await Notification.countDocuments({ user: who.tom.id, type: 'group_message' })).toBe(0); // il regarde déjà
    await call('lea', 'delete', `/${id}/members/${who.tom.id}`);
    await closed;
    expect(events.join('')).toMatch(/event: message\ndata: .*En direct/);
    expect(events.join('')).toContain('event: gone');
    await new Promise((resolve) => server.close(resolve));
  });
});

it('leaves its groups with the account', async () => {
  who.gone = await signup('gone');
  await call('gone', 'post', `/join/${(await see('lea')).group.invite_code}`);
  await call('gone', 'post', `/${id}/messages`, { text: 'Je pars' });
  expect((await request(app).get('/api/users/me/export').set(as('gone'))).body.messages).toHaveLength(1);
  expect((await request(app).delete('/api/users/me').set(as('gone')).send({ password: 'motdepasse123' })).status).toBe(204);
  expect((await see('lea')).group.members).toHaveLength(2);
  expect(await Message.countDocuments({ text: 'Je pars' })).toBe(0);
});
