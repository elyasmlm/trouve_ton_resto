// Données de départ pour le développement. Idempotent : peut être relancé sans créer de doublons.
// Aucun resto ici : le catalogue vient de `npm run import:restos`. ⚠️ Les prix des abonnements sont des valeurs d'exemple.
db = db.getSiblingDB('trouve_ton_resto');

//CUISINES
const cuisineNames = [
  ["Française", "Bistrots, brasseries et cuisine traditionnelle"],
  ["Italienne", "Pizzas, pâtes et antipasti"],
  ["Japonaise", "Sushis, ramens et izakayas"],
  ["Libanaise", "Mezzés, grillades et falafels"],
  ["Indienne", "Currys, tandoori et street food"],
  ["Burger", "Burgers et fast-food"],
  ["Végétarienne", "Cuisine végétarienne et vegan"],
  ["Orientale", "Cuisine du Moyen-Orient"],
  ["Chinoise", "Cuisine chinoise, dim sum et wok"],
  ["Thaïlandaise", "Cuisine thaïlandaise"],
  ["Vietnamienne", "Cuisine vietnamienne, pho et bo bun"],
  ["Coréenne", "Cuisine coréenne et barbecue coréen"],
  ["Mexicaine", "Tacos, burritos et cuisine tex-mex"],
  ["Marocaine", "Couscous, tajines et cuisine du Maghreb"],
  ["Turque", "Kebabs, grillades et cuisine turque"],
  ["Grecque", "Cuisine grecque"],
  ["Espagnole", "Tapas et cuisine espagnole"],
  ["Africaine", "Cuisine d'Afrique de l'Ouest, du Centre et de l'Est"],
  ["Américaine", "Grillades, steakhouses et barbecue"],
  ["Fruits de mer", "Poissons, huîtres et fruits de mer"],
  ["Crêperie", "Crêpes et galettes"],
  ["Méditerranéenne", "Cuisine méditerranéenne"]
];
cuisineNames.forEach(([cuisine_name, description]) => {
  db.cuisines.updateOne({ cuisine_name }, { $set: { description }, $setOnInsert: { cuisine_name } }, { upsert: true });
});

//RANKS
[
  ["Curieux", 1, "🍽️", "Accès aux listes personnalisées"],
  ["Gourmet", 2, "🥐", "Badge Gourmet sur le profil"],
  ["Fin gourmet", 3, "🍷", "Avis mis en avant"],
  ["Chef", 4, "👨‍🍳", "Thème exclusif"]
].forEach(([name, level, icon, reward]) => {
  db.ranks.updateOne({ name }, { $set: { level: NumberInt(level), icon, reward } }, { upsert: true });
});

//SUBSCRIPTIONS (prix provisoires)
[
  ["Premium", ["Avis remontés plus vite", "Thèmes et personnalisation du profil"], 3.99, 39.9],
  ["Restaurateur Pro", ["Boost du restaurant", "Statistiques détaillées", "Messagerie avec les clients"], 29.9, 299]
].forEach(([name, avantages, price_per_month, price_per_year]) => {
  db.subscriptions.updateOne({ name }, { $set: { avantages, price_per_month, price_per_year } }, { upsert: true });
});

//BADGES
[
  ["first_resto", "Premier resto", "A ajouté son premier restaurant", "📍"],
  ["first_review", "Premier avis", "A publié son premier avis", "✍️"],
  ["first_photo", "Premier cliché", "A ajouté sa première photo", "📸"]
].forEach(([code, name, description, icon]) => {
  db.badges.updateOne({ code }, { $set: { name, description, icon } }, { upsert: true });
});

print("✅ Seed OK: cuisines, ranks, abonnements, badges.");
