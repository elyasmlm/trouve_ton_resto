const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'test-secret';
const app = require('../src/app');
const Question = require('../src/models/Question');
const Resto = require('../src/models/Resto');
const RestoStat = require('../src/models/RestoStat');
const Review = require('../src/models/Review');
const SearchStat = require('../src/models/SearchStat');
const User = require('../src/models/User');
const { rules } = require('../src/services/advice');
const { dayKey } = require('../src/services/stats');
const { signToken } = require('../src/services/tokens');

// Un resto dont la fiche est complète et où il n'y a rien à signaler
const calm = {
  id: 'r', hours: true, closedDays: [], photos: 5, cuisines: 1, price: '€€', phone: 1, website: 'https://x.fr', description: 'Bien', ratings: [], unanswered: 0, unansweredLow: 0, criteria: {},
  views: 0, contacts: 0, byWeekday: [1, 1, 1, 1, 1, 1, 1], peerRates: [], eaten: 0, waiting: 0, faq: 3, followers: 0, lastPost: 2, wanted: [],
};
const advise = (facts) => rules({ ...calm, ...facts });
const keys = (facts) => advise(facts).map((t) => t.key);
const notes = (rating, age, n) => Array.from({ length: n }, () => ({ rating, age }));

describe('advice rules', () => {
  it('says nothing when there is nothing to say', () => {
    expect(advise({})).toEqual([]);
  });

  it('puts first what people are waiting for, then what hides the page', () => {
    const list = advise({ waiting: 2, unansweredLow: 1, unanswered: 4, hours: false, photos: 1, faq: 0 });
    expect(list.map((t) => t.key)).toEqual(['questions', 'bad_reviews', 'hours', 'photos']);
    expect(list[0]).toMatchObject({ level: 'high', title: 'Réponds à 2 questions', action: { to: '/restos/r?onglet=faq' } });
    expect(list[1].title).toBe('Réponds à 1 avis mitigé');
  });

  it('groups what is missing on the page, and explains what it costs', () => {
    expect(advise({ price: undefined, description: '', phone: 0, website: undefined })[0].text).toBe('Il manque le budget, un téléphone ou un site et la description. Sans ça, tu disparais dès que quelqu’un filtre par budget.');
    expect(advise({ description: '' })[0]).toMatchObject({ level: 'low', text: 'Il manque la description.' });
  });

  it('does not conclude from too few reviews', () => {
    expect(keys({ ratings: [...notes(2, 10, 4), ...notes(5, 200, 10)] })).toEqual([]);
    expect(keys({ criteria: { service: { average: 1, count: 4 }, food: { average: 5, count: 4 } } })).toEqual([]);
  });

  it('spots a falling or rising rating', () => {
    expect(advise({ ratings: [...notes(3, 10, 5), ...notes(4.5, 200, 5)] })[0]).toMatchObject({ key: 'falling', level: 'high', text: expect.stringContaining('3,0 sur les trois derniers mois, contre 4,5 avant') });
    expect(advise({ ratings: [...notes(4.5, 10, 5), ...notes(4, 200, 5)] })[0]).toMatchObject({ key: 'rising', level: 'good' });
    expect(keys({ ratings: [...notes(4.2, 10, 5), ...notes(4, 200, 5)] })).toEqual([]);
  });

  it('names the weakest and the strongest point', () => {
    const list = advise({ criteria: { service: { average: 3.1, count: 8 }, food: { average: 4.7, count: 9 }, place: { average: 4, count: 6 } } });
    expect(list.map((t) => [t.key, t.title])).toEqual([['weak', 'Point à travailler : le service'], ['strong', 'Ton point fort : la cuisine']]);
  });

  it('compares contacts with neighbours only when there are enough of both', () => {
    const peerRates = [0.2, 0.2, 0.2, 0.2, 0.2];
    expect(keys({ views: 100, contacts: 5, peerRates, ratings: notes(4, 10, 5) })).toEqual(['low_contact']);
    expect(keys({ views: 100, contacts: 40, peerRates, ratings: notes(4, 10, 5) })).toEqual(['high_contact']);
    expect(keys({ views: 40, contacts: 0, peerRates, ratings: notes(4, 10, 5) })).toEqual([]);
    expect(keys({ views: 100, contacts: 0, peerRates: peerRates.slice(1), ratings: notes(4, 10, 5) })).toEqual([]);
  });

  it('notices a busy day when the resto is closed', () => {
    const facts = { views: 100, byWeekday: [10, 10, 10, 10, 10, 10, 40], ratings: notes(4, 10, 5) };
    expect(advise({ ...facts, closedDays: [6] })[0]).toMatchObject({ key: 'closed_peak', title: 'On te cherche le dimanche, et tu es fermé', text: expect.stringContaining('40 %') });
    expect(advise(facts)[0]).toMatchObject({ key: 'peak', level: 'low' });
  });

  it('asks for reviews without encouraging paid ones', () => {
    expect(advise({ views: 80 })[0]).toMatchObject({ key: 'few_reviews', text: expect.stringMatching(/80 visites.*aucun avis.*sans rien offrir/) });
    expect(advise({ eaten: 4, ratings: notes(5, 3, 2) })[0].text).toMatch(/4 membres disent être venus, mais seulement 2 avis/);
  });

  it('reminds to post when there are followers', () => {
    expect(advise({ lastPost: 45, followers: 3 })[0]).toMatchObject({ key: 'quiet', text: expect.stringContaining('3 personnes suivent ton resto') });
    expect(keys({ lastPost: 45 })).toEqual([]);
    expect(advise({ lastPost: null, followers: 1 })[0]).toMatchObject({ level: 'medium', text: '1 personne suit déjà ton resto et n’a encore rien reçu.' });
  });
});

describe('GET /api/restos/:id/stats', () => {
  let mongod;
  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
  });
  afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('builds the advice from real data, for the owner only', async () => {
    const cuisine = new mongoose.Types.ObjectId();
    const make = (name) => Resto.create({ name, location: { street: '1 rue Test', city: 'Paris', state: 'IDF', zip: '75001' }, cuisines: [cuisine], price_range: '€', tags: ['Terrasse'], halal_certificate: true });
    const resto = await make('Chez Sam');
    const [owner, other] = await User.create([
      { username: 'sam', mail: 'sam@test.local', password: 'motdepasse123', role: 'restaurateur', restos: [resto._id] },
      { username: 'lea', mail: 'lea@test.local', password: 'motdepasse123' },
    ]);
    const day = dayKey(new Date());
    await RestoStat.create({ resto: resto._id, day, views: 60, phone: 1 });
    for (let i = 0; i < 5; i += 1) await RestoStat.create({ resto: (await make(`Voisin ${i}`))._id, day, views: 50, directions: 15 });
    await Review.create({ resto: resto._id, user: other._id, rating: 2 });
    await Question.create({ resto: resto._id, user: other._id, text: 'On peut réserver ?' });
    await SearchStat.create([{ day, kind: 'tag', ref: 'terrasse', count: 30 }, { day, kind: 'tag', ref: 'brunch', count: 12 }, { day, kind: 'tag', ref: 'rare', count: 2 }]);

    const get = (user) => request(app).get(`/api/restos/${resto._id}/stats`).set('Authorization', `Bearer ${signToken(user)}`);
    expect((await get(other)).status).toBe(403);
    const { advice } = (await get(owner)).body;
    const by = Object.fromEntries(advice.map((t) => [t.key, t]));
    expect(advice.slice(0, 4).map((t) => t.key)).toEqual(['questions', 'bad_reviews', 'hours', 'photos']);
    expect(by.low_contact.text).toContain('2 % des visites');
    expect(by.low_contact.text).toContain('contre 30 %');
    expect(by.tags.text).toBe('« brunch » (12 recherches) en un mois. Si c’est vrai chez toi, ajoute-le à ta fiche.');
    expect(by.few_reviews.text).toContain('60 visites');
  });
});
