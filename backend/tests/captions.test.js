const { readCaption, closeName } = require('../src/services/captions');

const read = (text) => readCaption(text).restos.map((r) => `${r.name} | ${r.street} | ${r.zip}`);

describe('restos found in a video caption', () => {
  it('reads the name and the address once, even when it is written twice', () => {
    const text = 'Chez Sam • 📍12 Rue des Lilas 75011 UN MENU OFFERT 🔥 @chezsam.paris 💰 9 - 13€ 📍12 Rue des Lilas 75011 #restohalal #burger';
    expect(read(text)).toEqual(['Chez Sam | 12 Rue des Lilas | 75011']);
    expect(readCaption(text)).toMatchObject({ halal: true, price: '€', cuisines: ['Burger'], list: false, doubts: [] });
  });

  it('gives one resto per branch, and one per name in a list', () => {
    expect(read('Chez Sam •📍1 Rue A 69001 Super 📍2 Rue B 69002 #halal')).toEqual(['Chez Sam | 1 Rue A | 69001', 'Chez Sam | 2 Rue B | 69002']);
    const list = 'OÙ MANGER SUR LA LIGNE 9 ? Les adresses : 🍵 @Le Thé Vert 📍8 Rue A 75009 Ⓜ️ Saint Paul 🥪 Mie Dorée 📍4 Rue B 75003 Ⓜ️ République #restohalal';
    expect(read(list)).toEqual(['Le Thé Vert | 8 Rue A | 75009', 'Mie Dorée | 4 Rue B | 75003']);
    expect(readCaption(list).list).toBe(true); // le mot-clé ne dit rien de chaque resto
  });

  it('finds the name in the only mention, and tidies an account name', () => {
    expect(read('Un brunch au calme chez @Mama Lou 🌺 📍17 Rue A 75010 #restohalal')).toEqual(['Mama Lou | 17 Rue A | 75010']);
    expect(read('🍣 TON JAP À VOLONTÉ 🍣 @sushi_lou_restaurant est un buffet 📍27 Quai A 75015 #halal')).toEqual(['Sushi Lou | 27 Quai A | 75015']);
  });

  it('reads an address without a pin, and a list with prices', () => {
    expect(read('Chez Sam - 17 Rue Jean Jaurès, 94500 Champigny-sur-Marne #restohalal')).toEqual(['Chez Sam | 17 Rue Jean Jaurès | 94500']);
    expect(read('Chez Sam - 📍 6 Av. Bosquet 75007 Un salon de thé 📍6 Av. Bosquet, 75007 Paris #halal')).toEqual(['Chez Sam | 6 Av. Bosquet | 75007']);
    expect(read('2 BRUNCHS 💛 1. @Mama Lou💚 💰16• 22€ 📍2 Rue A, 75001 Paris 2. @Le Bol🧡 💰16 • 22€ 📍10 Av. B 75008')).toEqual(['Mama Lou | 2 Rue A | 75001', 'Le Bol | 10 Av. B | 75008']);
    expect(read('Un menu à 9.50€ @chezlea 9.50€ 📍6 Rue A 75010 #halal')).toEqual(['Chezlea | 6 Rue A | 75010']);
    expect(read('Chez Sam • 126 Rue A 75011 -20% #halal #alger')).toEqual(['Chez Sam | 126 Rue A | 75011']);
    expect(read('Un poulet braisé 🍗 @Tom . Avec @Mama Lou 📍1 Rue A 75001 📍2 Rue B, 94200 Ivry-sur-Seine 📍3 Rue C, 92000 Nanterre #halal').map((r) => r.split(' | ')[0])).toEqual(['Tom', 'Tom', 'Tom']);
    expect(read('DES BURGERS XL 🍔 @Chez Sam . Ici, tout est bon, merci @unecollab 📍1 Rue A, 93000 Bobigny')).toEqual(['Chez Sam | 1 Rue A | 93000']);
    expect(read('UN JAPONAIS CACHÉ "Mamie Lou" 🇯🇵 . 🗓️ Tous les jours de 12h à 22h 📍4 rue B, 75003 Paris')).toEqual(['Mamie Lou | 4 rue B | 75003']);
    expect(read('UN RESTO 🔥 @sam  Chez Sam, tout est bon 📍 Chez Sam — 98 quai C, 75019 Paris')).toEqual(['Chez Sam | 98 quai C | 75019']);
    expect(read('LE TOP @Chez Léa 😍 ☎️ 01 02 03 04 05 📍17 rue D, Paris 11 📍8 rue E, Paris 5')).toEqual(['Chez Léa | 17 rue D | 75011', 'Chez Léa | 8 rue E | 75005']);
    expect(read('UN BON PLAN 🔥 ☎️ 01 02 03 04 05 📍1 Rue A 75010')).toEqual([]); // un téléphone n'est pas un nom
    expect(readCaption('DES VIANDES 🥩 @Boucherie Sam 📍1 Rue A 75010').restos[0].odd).toBe(true);
    expect(read('LE SOIR @Chez Lou (sur réservation) 📍1 Rue A 75010')).toEqual(['Chez Lou | 1 Rue A | 75010']);
    expect(read('À découvrir chez ANAR – 29 rue Taitbout, 75009 Paris Abonne-toi ! #halal')).toEqual(['ANAR | 29 rue Taitbout | 75009']);
    expect(read('🥟 Un nouveau resto. 📍 Red Lou – 50 rue Dauphine, Paris 6e #halal')).toEqual(['Red Lou | 50 rue Dauphine | 75006']);
    expect(read('NOUVEAU BRUNCH À DEUX PAS 📍30 rue A 75001 Paris')).toEqual([]);
    expect(readCaption('UN RESTO 🔥 abonne-toi à @le.compte 📍8 Av. A, 94000 Créteil', 'le.compte').restos).toEqual([]);
    expect(readCaption('J’ai testé @Chez Lou 🍜 L’adresse est à la fin de la vidéo ! #halal')).toMatchObject({ restos: [], maybe: 'Chez Lou' });
    expect(readCaption('UN BRUNCH 🥞 @Chez Lou · 📍2 avenue A. Couturier, Stains 🥞 Brunch halal').restos).toEqual([{ name: 'Chez Lou', street: '2 avenue A. Couturier', zip: '', city: 'Stains' }]);
    expect(read('Une recette - 4 oeufs et 200 g de farine #recette')).toEqual([]);
  });

  it('never supposes halal, and keeps what is not', () => {
    expect(readCaption('Chez Sam •📍1 Rue A 69001 #sushi').halal).toBe(false);
    expect(readCaption('Chez Sam •📍1 Rue A 69001 ⚠️Tout est halal sauf le Wagyu et le foie gras !⚠️ #sushi')).toMatchObject({ halal: true, note: 'sauf le wagyu et le foie gras' });
    expect(readCaption('Chez Sam •📍1 Rue A 69001 TOUT EST HALAL SAUF LE WAGYU & FOIE GRAS un lieu unique').note).toBe('sauf le wagyu et foie gras');
    expect(readCaption('Chez Sam •📍1 Rue A 69001 Bœuf & Poulet halal 😍')).toMatchObject({ halal: true, note: 'bœuf et poulet seulement' });
    expect(readCaption('Chez Sam •📍1 Rue A 69001 avec des options sans gluten, vegan et halal !').note).toBe('en option, pas toute la carte');
    const said = (text) => readCaption(`Chez Sam •📍1 Rue A 69001 ${text}`);
    expect(said('*tout n’est pas halal sur la carte, mais tout est mentionné ! #halal')).toMatchObject({ halal: true, note: 'tout ne l’est pas, c’est indiqué sur la carte' });
    expect(said('⚠️ poulet halal mais ils servent également du porc MAIS cuit à part').note).toBe('poulet seulement, du porc est aussi servi');
    expect(said('poulet halal (tout est bien séparé en cuisine)').note).toBe('poulet seulement, cuisiné à part');
    expect(said('⚠️ attention, ce n’est pas halal')).toMatchObject({ restos: [], skip: 'la vidéo dit que ce n’est pas halal' });
    expect(said('⚠️Gyoza Poulet pas halal⚠️ 💰 6-36€ #restohalal').note).toBe('sauf gyoza poulet');
    expect(said('💰 9-15€ 🍃 Option veggie 📄 Halal sans alcool 👫 Convivial')).toMatchObject({ halal: true, vegan: true, dry: true, price: '€' });
    expect(said('🍃 Option veggie 📄 Halal').note).toBeUndefined();
    expect(said('⚠️ Halal sauf bacon 🍃 Option Veggie 👫 Décontracté ————').note).toBe('sauf bacon');
    expect(said('⚠️ Halal avec vente d’alcool')).toMatchObject({ halal: true, vegan: false, dry: false });
    expect(said('⚠️ De nombreux plats sont Halal mais pas tous').note).toBe('tout ne l’est pas');
    expect(read('UN KEBAB 🔥 ———————— Chez Lou 📍 35 Av. A, 95500 Le Thillay #halal')).toEqual(['Chez Lou | 35 Av. A | 95500']);
    expect(said('Halal et sans porc, 100% halal').note).toBeUndefined();
    expect(said('Y’a pas énormément de choses halal ici, mais lui si').restos).toHaveLength(1);
    expect(readCaption('Chez Sam •📍1 Rue A 69001 leurs pancakes bacon #halal').doubts).toHaveLength(1);
  });

  it('leaves out what is not a resto of ours', () => {
    expect(readCaption('La Maison • 📍Hydra #alger #halal')).toMatchObject({ restos: [], skip: 'hors des pays du site' });
    expect(readCaption('Le meilleur de la semaine 🔥 #halal')).toMatchObject({ restos: [], skip: 'pas d’adresse complète' });
    expect(readCaption('La fête avec @FEST’LOU 📍1 Rue A 75019 #restohalal').skip).toBe('événement, pas un resto');
    expect(read('L’Art du Festin •📍1 Rue A 75018 #halal')).toHaveLength(1);
    expect(readCaption('')).toMatchObject({ restos: [], halal: false });
  });

  it('does not take a menu for two as the price of one meal', () => {
    expect(readCaption('Chez Sam •📍1 Rue A 69001 💰 Menu midi pour 2 : 52.50€').price).toBeUndefined();
    expect(readCaption('Chez Sam •📍1 Rue A 69001 💰 20 - 100€').price).toBe('€€€');
    expect(readCaption('Chez Sam •📍1 Rue A 69001 💶 Entre 20 € et 30 €').price).toBe('€€');
    expect(readCaption('Chez Sam •📍1 Rue A 69001 💸 À partir de 17€90').price).toBe('€€');
  });

  it('recognises the same name written another way, not two different restos', () => {
    for (const [a, b] of [['C Roll sushi', "C'Roll Sushi"], ['Clint', 'Clint Batignolles'], ['BK Restaurant', 'Le Bk Restaurant'], ['Raffine', 'Raffiné'], ['Hot Pot Lou', 'Lou Hotpot Paris'], ['CUT', 'Cut Street Food']]) expect(closeName(a, b)).toBe(true);
    expect(closeName('BigBang Sèvres', 'Au buffet de Sèvres', 'Sèvres')).toBe(false);
    expect(closeName('Boulangerie Lou Convention', 'Pizzeria Le Convention', 'Paris 2 Rue de la Convention')).toBe(false);
    expect(closeName('Pacific Sèvres', 'Pacific', 'Sèvres')).toBe(true);
    for (const [a, b] of [['Sushi Mina', 'Sushi Kyo'], ['Le Grill', 'Grill House'], ['Chez Sam', 'Chez Léa'], ['', 'Chez Léa'], ['Tiger Opera', 'Burger Opera']]) expect(closeName(a, b)).toBe(false);
  });
});
