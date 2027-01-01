const { parseIntent, closestWord, typoDistance } = require('../src/services/searchIntent');

const NOW = new Date('2026-12-31T10:00:00Z'); // jeudi, 11 h à Paris
const read = (q, now = NOW) => parseIntent(q, now);

describe('parseIntent', () => {
  it('separates the food from the wishes', () => {
    const r = read('une pizza pas chère ouverte ce soir à Lyon');
    expect(r.tokens).toEqual(['pizza', 'lyon']);
    expect(r).toMatchObject({ cheap: true, labels: ['pas cher', 'ouvert ce soir'] });
    expect(r.openAt.toISOString()).toBe('2026-12-31T19:00:00.000Z'); // 20 h à Paris
  });

  it('understands moments, in winter and summer time', () => {
    expect(read('sushi demain midi').openAt.toISOString()).toBe('2027-01-01T11:30:00.000Z');
    expect(read('brunch dimanche').openAt.toISOString()).toBe('2027-01-03T11:30:00.000Z');
    expect(read('resto jeudi soir').openAt.toISOString()).toBe('2026-12-31T19:00:00.000Z');
    expect(read('ouvert maintenant').openAt).toEqual(NOW);
    expect(read('ce soir', new Date('2026-07-01T10:00:00Z')).openAt.toISOString()).toBe('2026-07-01T18:00:00.000Z');
    expect(read('ouvert tard').openAt.toISOString()).toBe('2026-12-31T22:30:00.000Z');
  });

  it('understands diet, distance, price and rating', () => {
    expect(read('burger halal près de moi')).toMatchObject({ tokens: ['burger'], halal: true, near: true });
    expect(read('resto végétarien')).toMatchObject({ tokens: [], vegan: true });
    for (const q of ['resto pescétarien', 'pesco-végétarien', 'pescetarienne']) expect(read(q)).toMatchObject({ tokens: [], pescetarian: true, labels: ['pescétarien'] });
    expect(read('pesco-végétarien').vegan).toBeUndefined();
    expect(read('un resto gastronomique').prices).toEqual(['€€€', '€€€€']);
    expect(read('le meilleur ramen')).toMatchObject({ tokens: ['ramen'], best: true });
  });

  it('keeps names while typing, and tells when there is nothing to read', () => {
    expect(read('le').tokens).toEqual(['le']);
    expect(read('le 129').tokens).toEqual(['129']);
    expect(read("j'ai envie d'un truc à manger")).toMatchObject({ tokens: [], empty: false });
    expect(read('.*').empty).toBe(true);
  });
});

describe('typos', () => {
  const words = new Map([['pizza', 90], ['pizzeria', 20], ['ramen', 10], ['couscous', 5], ['lyon', 40]]);
  it('finds the closest known word', () => {
    expect(closestWord('pizzza', words)).toBe('pizza');
    expect(closestWord('raemn', words)).toBe('ramen');
    expect(closestWord('couscousse', words)).toBe('couscous');
  });
  it('does not invent', () => {
    expect(closestWord('romantique', words)).toBeNull();
    expect(closestWord('zen', words)).toBeNull();
    expect(typoDistance('abcd', 'abdc', 2)).toBe(1);
  });
});
