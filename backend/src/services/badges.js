// Catalogue des badges. `value(stats)` mesure l'avancement, le badge est acquis quand il atteint `target`.
const XP = { bronze: 10, silver: 25, gold: 100 };
const ASIAN = ['Chinoise', 'Japonaise', 'Coréenne', 'Thaïlandaise', 'Vietnamienne', 'Indienne'];

const badge = (family, tier, code, name, description, target, value, extra = {}) => ({ family, tier, code, name, description, target, value, xp: XP[tier], ...extra });
const tiers = (family, value, list) => list.map(([tier, code, name, description, target]) => badge(family, tier, code, name, description, target, value));
const specialist = (code, name, cuisine) => badge('Spécialistes', 'silver', code, name, `Donne ton avis sur 5 restos de cuisine ${cuisine.toLowerCase()}`, 5, (s) => s.byCuisine.get(cuisine) || 0);
// les listes reposent sur ce que chacun déclare : elles ne rapportent pas d'XP
const list = (tier, code, name, description, target, value) => badge('Listes', tier, code, name, description, target, value, { xp: 0 });
const secret = (code, name, description, value, target = 1) => badge('Secrets', 'silver', code, name, description, target, value, { secret: true });

const BADGES = [
  ...tiers('Avis', (s) => s.reviews, [
    ['bronze', 'review_1', 'Première bouchée', 'Publie ton premier avis', 1],
    ['bronze', 'review_5', 'Bon appétit', 'Publie 5 avis', 5],
    ['silver', 'review_10', 'Critique', 'Publie 10 avis', 10],
    ['silver', 'review_25', 'Plume gourmande', 'Publie 25 avis', 25],
    ['gold', 'review_50', 'Guide ambulant', 'Publie 50 avis', 50],
    ['gold', 'review_100', 'Monument de la table', 'Publie 100 avis', 100],
  ]),
  ...tiers('Belle plume', (s) => s.detailed, [
    ['bronze', 'detailed_1', 'Qui développe', 'Écris un avis d’au moins 200 caractères', 1],
    ['silver', 'detailed_10', 'Chroniqueur', 'Écris 10 avis détaillés', 10],
    ['gold', 'detailed_25', 'Romancier', 'Écris 25 avis détaillés', 25],
  ]),
  badge('Curieux', 'bronze', 'cuisines_3', 'Curieux', 'Donne ton avis sur 3 cuisines différentes', 3, (s) => s.byCuisine.size),
  badge('Curieux', 'silver', 'cuisines_10', 'Palais voyageur', 'Donne ton avis sur 10 cuisines différentes', 10, (s) => s.byCuisine.size),
  badge('Curieux', 'gold', 'cuisines_all', 'Tour du monde', 'Donne ton avis sur toutes les cuisines', (s) => Math.max(s.cuisineTotal, 11), (s) => s.byCuisine.size),
  specialist('cuisine_italian', 'Pizzaiolo d’honneur', 'Italienne'),
  specialist('cuisine_japanese', 'Maître sushi', 'Japonaise'),
  specialist('cuisine_burger', 'Chasseur de burgers', 'Burger'),
  specialist('cuisine_moroccan', 'Maître du tajine', 'Marocaine'),
  badge('Spécialistes', 'silver', 'asia_tour', 'Tour d’Asie', 'Donne ton avis sur 3 cuisines d’Asie', 3, (s) => ASIAN.filter((c) => s.byCuisine.has(c)).length),
  specialist('cuisine_french', 'French touch', 'Française'),
  badge('Régimes et budget', 'silver', 'vegan_5', 'Herbivore', 'Donne ton avis sur 5 restos avec options véganes', 5, (s) => s.vegan),
  badge('Régimes et budget', 'silver', 'halal_5', 'Halal', 'Donne ton avis sur 5 restos certifiés halal', 5, (s) => s.halal),
  badge('Régimes et budget', 'silver', 'cheap_10', 'Petits prix', 'Donne ton avis sur 10 restos à €', 10, (s) => s.cheap),
  badge('Régimes et budget', 'silver', 'fancy_3', 'Grande table', 'Donne ton avis sur 3 restos à €€€€', 3, (s) => s.fancy),
  badge('Moments', 'bronze', 'night_owl', 'Oiseau de nuit', 'Publie un avis entre 23 h et 4 h', 1, (s) => s.night),
  badge('Moments', 'silver', 'weekend_3', 'Week-end gourmand', 'Publie 3 avis le même week-end', 3, (s) => s.bestWeekend),
  badge('Voyageur', 'bronze', 'cities_3', 'En vadrouille', 'Donne ton avis dans 3 villes', 3, (s) => s.cities),
  badge('Voyageur', 'gold', 'cities_10', 'Grand voyageur', 'Donne ton avis dans 10 villes', 10, (s) => s.cities),
  badge('Voyageur', 'silver', 'paris_5', 'Parigot', 'Donne ton avis dans 5 arrondissements de Paris', 5, (s) => s.arrondissements),
  badge('Voyageur', 'silver', 'abroad', 'Passeport', 'Donne ton avis sur un resto hors de France', 1, (s) => s.abroad),
  badge('Pionnier', 'bronze', 'pioneer_1', 'Pionnier', 'Sois le premier à donner un avis sur un resto', 1, (s) => s.pioneer),
  badge('Pionnier', 'gold', 'pioneer_10', 'Défricheur', 'Sois le premier avis sur 10 restos', 10, (s) => s.pioneer),
  ...tiers('Découvreur', (s) => s.added, [
    ['bronze', 'added_1', 'Découvreur', 'Ajoute ton premier resto', 1],
    ['silver', 'added_5', 'Explorateur', 'Ajoute 5 restos', 5],
    ['gold', 'added_15', 'Cartographe', 'Ajoute 15 restos', 15],
    ['gold', 'added_50', 'Légende du quartier', 'Ajoute 50 restos', 50],
  ]),
  list('bronze', 'eaten_10', 'Fourchette active', 'Marque 10 restos comme visités', 10, (s) => s.eaten),
  list('silver', 'eaten_50', 'Pilier de table', 'Marque 50 restos comme visités', 50, (s) => s.eaten),
  list('bronze', 'wishlist_20', 'Grande faim', 'Mets 20 restos dans tes envies', 20, (s) => s.wishlist),
  list('bronze', 'list_shared', 'À table ensemble', 'Partage une liste avec quelqu’un', 1, (s) => s.shared),
  list('bronze', 'list_public', 'Bonnes adresses', 'Rends publique une liste qui contient un resto', 1, (s) => s.published),
  badge('Vigie', 'bronze', 'report_1', 'Œil ouvert', 'Aide à corriger une erreur avec un signalement', 1, (s) => s.reports),
  badge('Vigie', 'silver', 'report_5', 'Vigie', 'Fais 5 signalements utiles', 5, (s) => s.reports),
  badge('Restaurateur', 'silver', 'pro_verified', 'Certifié', 'Fais rattacher ton resto à ton compte', 1, (s) => s.owned),
  badge('Restaurateur', 'silver', 'pro_replies', 'À l’écoute', 'Réponds à 10 avis', 10, (s) => s.replies),
  badge('Restaurateur', 'gold', 'pro_loved', 'Table adorée', 'Obtiens 4,5 de moyenne sur au moins 10 avis', 1, (s) => s.loved),
  badge('Restaurateur', 'gold', 'pro_chain', 'Petit empire', 'Gère 3 adresses', 3, (s) => s.owned),
  badge('Fidélité', 'bronze', 'member_6m', 'Habitué de la maison', 'Sois membre depuis 6 mois', 6, (s) => s.months),
  badge('Fidélité', 'silver', 'member_1y', 'Bougie soufflée', 'Sois membre depuis 1 an', 12, (s) => s.months),
  secret('secret_newyear', 'Bonne année', 'Un avis publié un 1er janvier', (s) => s.newYear),
  secret('secret_bastille', 'Feu d’artifice', 'Un avis publié un 14 juillet', (s) => s.bastille),
  secret('secret_range', 'Toute la gamme', 'Avoir mis les notes 1, 2, 3, 4 et 5', (s) => s.ratings, 5),
];

const MAX_SHOWCASE = 3;
const byCode = new Map(BADGES.map((b) => [b.code, b]));
// ce qu'on montre des badges choisis par quelqu'un, dans l'ordre de son choix
const publicBadges = (codes) => (codes || []).map((c) => byCode.get(c)).filter(Boolean).map(({ code, name, tier }) => ({ code, name, tier }));

module.exports = { BADGES, MAX_SHOWCASE, publicBadges };
