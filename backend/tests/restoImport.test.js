const { fromOsm, fromPlace, mergeDuplicates, regionOf } = require('../src/services/restoImport');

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

  it('merges the same place seen twice, not two branches', () => {
    const a = fromOsm(osm({ 'diet:halal': 'yes' }), address);
    const b = { ...fromOsm(osm({ 'diet:vegetarian': 'yes', website: 'https://chezsam.fr' }), address), geo: { coordinates: [2.3503, 48.8602] } };
    const far = { ...fromOsm(osm({ 'diet:halal': 'yes' }), address), geo: { coordinates: [2.4, 48.86] } };
    const merged = mergeDuplicates([a, b, far]);
    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({ halal_certificate: true, vegan: true, website: 'https://chezsam.fr/' });
  });

  it('knows the regions', () => {
    expect(regionOf('29200')).toBe('Bretagne');
    expect(regionOf('97410')).toBe('La Réunion');
    expect(regionOf('')).toBeNull();
  });
});
