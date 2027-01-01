const { fromOsm, fromPlace, mergeDuplicates, createFinder, deniedByOsm, withoutGuess, regionOf } = require('../src/services/restoImport');

const osm = (tags, extra = {}) => ({ type: 'node', id: 1, lat: 48.86, lon: 2.35, tags: { name: 'Chez Sam', amenity: 'restaurant', ...tags }, ...extra });
const address = { street: '12 Rue des Lilas', zip: '75011', city: 'Paris' };

describe('open data to resto', () => {
  it('builds a complete page, with the address found from the position', () => {
    const r = fromOsm(osm({ 'diet:halal': 'yes', cuisine: 'burger', opening_hours: 'Mo-Sa 12:00-14:00', phone: '+33 1 02 03 04 05' }), address);
    expect(r).toMatchObject({
      name: 'Chez Sam', halal_certificate: true, vegan: false, cuisines: ['Burger'], source: { name: 'osm', id: 'osm:node/1' },
      location: { street: '12 Rue des Lilas', zip: '75011', city: 'Paris', state: 'Île-de-France', country: 'FR' },
    });
    expect(r.hours.weekly.mon).toHaveLength(1);
    expect(r.search_words).toEqual(expect.arrayContaining(['sam', 'paris', '75011', '11e', 'burger']));
  });

  it('only keeps halal or vegetarian-friendly restos, with a name and an address', () => {
    expect(fromOsm(osm({ cuisine: 'burger' }), address)).toBeNull();
    expect(fromOsm(osm({ 'diet:halal': 'no' }), address)).toBeNull();
    expect(fromOsm(osm({ 'diet:halal': 'yes' }), null)).toBeNull();
    expect(fromOsm(osm({ 'diet:vegetarian': 'yes', name: '' }), address)).toBeNull();
    expect(fromOsm(osm({ 'diet:vegetarian': 'only' }), address)).toMatchObject({ vegan: true, halal_certificate: false });
  });

  it('leaves bars and doubtful places out of the local base', () => {
    const place = { _id: 'x', name: 'Le Halal du Coin', name_norm: 'le halal du coin', kind: 'restaurant', confidence: 0.9, street: '1 rue A', zip: '69001', city: 'Lyon', country: 'FR', geo: { coordinates: [4.8, 45.7] } };
    expect(fromPlace(place)).toMatchObject({ halal_certificate: true });
    expect(fromPlace({ ...place, kind: 'bar' })).toBeNull();
    expect(fromPlace({ ...place, confidence: 0.4 })).toBeNull();
    expect(fromPlace({ ...place, name_norm: 'le coin' })).toBeNull();
  });

  it('supposes a vegetarian option only where it is almost always true, and says so', () => {
    expect(fromOsm(osm({ cuisine: 'pizza' }), address)).toMatchObject({ vegan: true, vegan_likely: true, halal_certificate: false });
    expect(fromOsm(osm({ cuisine: 'kebab; pizza' }), address)).toMatchObject({ vegan_likely: true });
    for (const cuisine of ['kebab', 'french', 'chicken']) expect(fromOsm(osm({ cuisine }), address)).toBeNull();
    // quelqu'un a répondu : sa réponse l'emporte
    expect(fromOsm(osm({ cuisine: 'pizza', 'diet:vegetarian': 'no' }), address)).toBeNull();
    expect(fromOsm(osm({ cuisine: 'pizza', 'diet:vegetarian': 'yes' }), address)).not.toHaveProperty('vegan_likely');
  });

  it('supposes a pescetarian option for fish and sushi restos only, and says so', () => {
    const fish = fromOsm(osm({ cuisine: 'seafood;french', 'diet:vegetarian': 'no' }), address);
    expect(fish).toMatchObject({ pescetarian: true, pescetarian_likely: true, vegan: false, halal_certificate: false });
    expect(fromOsm(osm({ cuisine: 'sushi' }), address)).toMatchObject({ pescetarian_likely: true, vegan: false });
    expect(fromOsm(osm({ cuisine: 'french', 'diet:pescetarian': 'yes' }), address)).toMatchObject({ pescetarian: true });
    expect(fromOsm(osm({ cuisine: 'french', 'diet:pescetarian': 'yes' }), address)).not.toHaveProperty('pescetarian_likely');
    expect(fromOsm(osm({ cuisine: 'sushi', 'diet:pescetarian': 'no' }), address)).toBeNull();
    expect(fromOsm(osm({ cuisine: 'burger', 'diet:halal': 'yes' }), address)).not.toHaveProperty('pescetarian'); // personne n'a répondu
    const place = { _id: 'x', name: 'La Cabane', name_norm: 'la cabane', kind: 'restaurant', category: 'seafood_restaurant', confidence: 0.9, phones: ['+33102030405'], street: '1 rue A', zip: '33120', city: 'Arcachon', country: 'FR', geo: { coordinates: [-1.1, 44.6] } };
    expect(fromPlace(place)).toMatchObject({ pescetarian: true, pescetarian_likely: true, vegan: false });
    expect(fromPlace({ ...place, confidence: 0.75 })).toBeNull();
    expect(fromPlace({ ...place, category: 'restaurant', name_norm: 'le poisson rouge' })).toBeNull(); // un nom ne suffit pas
  });

  it('drops a guess that OpenStreetMap contradicts, and keeps the rest of the page', () => {
    const pizza = fromOsm(osm({ cuisine: 'pizza' }), address);
    expect(withoutGuess(pizza, 'vegan')).toBeNull();
    const both = fromOsm(osm({ cuisine: 'pizza;seafood' }), address);
    expect(withoutGuess(both, 'vegan')).toMatchObject({ vegan: false, pescetarian: true });
    expect(withoutGuess(both, 'vegan')).not.toHaveProperty('vegan_likely');
  });

  it('never supposes halal, and wants a sure and reachable place to suppose anything', () => {
    const place = { _id: 'x', name: 'Roma', name_norm: 'roma', kind: 'restaurant', category: 'pizza_restaurant', confidence: 0.9, phones: ['+33102030405'], street: '1 rue A', zip: '69001', city: 'Lyon', country: 'FR', geo: { coordinates: [4.8, 45.7] } };
    expect(fromPlace(place)).toMatchObject({ vegan: true, vegan_likely: true, halal_certificate: false });
    expect(fromPlace({ ...place, phones: [] })).toBeNull();
    expect(fromPlace({ ...place, confidence: 0.75 })).toBeNull();
    expect(fromPlace({ ...place, category: 'doner_kebab_restaurant' })).toBeNull();
    expect(fromPlace({ ...place, category: 'restaurant', name_norm: 'creperie du port' })).toMatchObject({ vegan_likely: true });
  });

  it('recognises the same resto under another name or by its phone, and a confirmation wins over a guess', () => {
    const at = (name, tags, lat = 48.86) => fromOsm(osm({ name, cuisine: 'pizza', ...tags }, { lat }), address);
    expect(mergeDuplicates([at('Pizzeria Chez Roma'), at('Roma Pizza')])).toHaveLength(1);
    expect(mergeDuplicates([at('Da Mario', { phone: '01 02 03 04 05' }), at('La Dolce Vita', { phone: '+33 1 02 03 04 05' }, 48.861)])).toHaveLength(1);
    expect(mergeDuplicates([at('Da Mario', { phone: '01 02 03 04 05' }), at('Chez Mario', { phone: '01 02 03 04 05' }, 48.87)])).toHaveLength(1); // position mal placée, même code postal
    expect(mergeDuplicates([at('Da Mario'), at('La Dolce Vita')])).toHaveLength(2);
    expect(mergeDuplicates([at('Pizzeria'), at('Pizza')])).toHaveLength(2); // trop vague pour conclure
    const [one] = mergeDuplicates([at('Da Mario'), at('Da Mario', { 'diet:vegetarian': 'yes' })]);
    expect(one).toMatchObject({ vegan: true });
    expect(one).not.toHaveProperty('vegan_likely');
  });

  it('remembers the restos known to have no vegetarian option', () => {
    const denied = createFinder(deniedByOsm([osm({ name: 'Da Mario', 'diet:vegetarian': 'no' }), osm({ name: 'Roma', 'diet:vegetarian': 'yes' })]));
    expect(denied.find({ name: 'Da Mario', geo: { coordinates: [2.35, 48.86] } })).toBeTruthy();
    expect(denied.find({ name: 'Roma', geo: { coordinates: [2.35, 48.86] } })).toBeNull();
  });

  it('merges the same place seen twice, not two branches', () => {
    const a = fromOsm(osm({ 'diet:halal': 'yes' }), address);
    const b = { ...fromOsm(osm({ 'diet:vegetarian': 'yes', website: 'https://chezsam.fr' }), address), geo: { coordinates: [2.3503, 48.8602] } };
    const far = { ...fromOsm(osm({ 'diet:halal': 'yes' }), address), geo: { coordinates: [2.4, 48.86] } };
    const merged = mergeDuplicates([a, b, far]);
    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({ halal_certificate: true, vegan: true, website: 'https://chezsam.fr/' });
  });

  it('reads opening hours in the local time, overseas too', () => {
    const hours = { 'diet:halal': 'yes', opening_hours: 'Mo-Sa 12:00-14:00' };
    expect(fromOsm(osm(hours), address).hours.timezone).toBe('Europe/Paris');
    expect(fromOsm(osm(hours), { street: '1 Rue de Paris', zip: '97400', city: 'Saint-Denis' }).hours.timezone).toBe('Indian/Reunion');
  });

  it('puts neighbours in their own region, and calms shouting addresses', () => {
    const place = { _id: 'x', name: 'Roma', name_norm: 'roma', kind: 'restaurant', category: 'pizza_restaurant', confidence: 0.9, phones: ['+3265000000'], street: "RUE DU CHÂTEAU D'EAU 2", zip: '7380', city: 'DOUR', region: 'BE-WAL', country: 'BE', geo: { coordinates: [3.7, 50.4] } };
    expect(fromPlace(place).location).toEqual({ street: "Rue du Château D'Eau 2", zip: '7380', city: 'Dour', state: 'Wallonie', country: 'BE' });
    expect(fromPlace({ ...place, region: undefined }).location.state).toBe('Dour'); // jamais « Auvergne-Rhône-Alpes »
    expect(fromPlace({ ...place, country: 'CH', region: 'VD' }).location.state).toBe('Vaud');
  });

  it('knows the regions', () => {
    expect(regionOf('29200')).toBe('Bretagne');
    expect(regionOf('97410')).toBe('La Réunion');
    expect(regionOf('97150')).toBe('Saint-Martin');
    expect(regionOf('98800')).toBe('Nouvelle-Calédonie');
    expect(regionOf('')).toBeNull();
  });
});
