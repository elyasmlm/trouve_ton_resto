const { normalize } = require('./placeMapping');

// Vérification d'un SIRET avec l'API publique « Recherche d'entreprises » (data.gouv.fr, gratuite, sans clé).
// Elle donne l'identité de l'établissement (nom, adresse, activité, ouvert ou fermé, dirigeants) mais AUCUN téléphone ni e-mail.
const API = process.env.SIRENE_API_URL || 'https://recherche-entreprises.api.gouv.fr/search';
const TIMEOUT_MS = 6000;

const cleanSiret = (value) => String(value ?? '').replace(/[\s.-]/g, '');

// 14 chiffres + clé de Luhn (exception : les établissements de La Poste, SIREN 356000000, dont la somme des chiffres est un multiple de 5)
function isValidSiret(value) {
  const s = cleanSiret(value);
  if (!/^\d{14}$/.test(s)) return false;
  const digits = [...s].map(Number);
  // le siège de La Poste suit Luhn, ses autres établissements la somme multiple de 5 : l'une ou l'autre suffit
  if (s.startsWith('356000000') && digits.reduce((a, b) => a + b, 0) % 5 === 0) return true;
  const sum = digits.reduce((acc, d, i) => {
    const v = (digits.length - i) % 2 === 0 ? d * 2 : d; // un chiffre sur deux, en partant de la droite, est doublé
    return acc + (v > 9 ? v - 9 : v);
  }, 0);
  return sum % 10 === 0;
}

// Interroge l'API ; renvoie { status: 'found' | 'not_found' | 'unavailable', ... } sans jamais lever d'erreur
async function lookupSiret(siret, fetchImpl = globalThis.fetch) {
  try {
    const res = await fetchImpl(`${API}?q=${encodeURIComponent(siret)}&per_page=1`, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: 'application/json' } });
    if (!res.ok) return { status: 'unavailable' };
    const company = (await res.json()).results?.[0];
    const est = company && [company.siege, ...(company.matching_etablissements || [])].find((e) => e && e.siret === siret);
    if (!est) return { status: 'not_found' };
    return {
      status: 'found',
      siret,
      legal_name: company.nom_raison_sociale || company.nom_complet,
      trade_names: [est.nom_commercial, ...(est.liste_enseignes || [])].filter(Boolean),
      active: est.etat_administratif === 'A',
      naf: est.activite_principale,
      naf25: est.activite_principale_naf25,
      address: est.adresse,
      directors: (company.dirigeants || []).filter((d) => d.type_dirigeant === 'personne physique').map((d) => `${d.prenoms || ''} ${d.nom || ''}`.trim()),
    };
  } catch {
    return { status: 'unavailable' };
  }
}

const STOP = new Set(['sarl', 'sas', 'sasu', 'eurl', 'sa', 'ei', 'snc', 'scop', 'de', 'du', 'des', 'la', 'le', 'les', 'et', 'ets', 'restaurant', 'resto', 'brasserie', 'cafe', 'bar']);
const tokens = (text) => normalize(String(text || '')).split(' ').filter((t) => t && !STOP.has(t));

// Deux noms « se ressemblent » si au moins 60 % des mots du plus court se retrouvent dans l'autre
function similarNames(a, b) {
  const x = tokens(a);
  const y = tokens(b);
  if (!x.length || !y.length) return false;
  return x.filter((t) => y.includes(t)).length / Math.min(x.length, y.length) >= 0.6;
}

// Compare l'établissement trouvé avec la fiche du resto et le nom d'entreprise saisi. Rien ici ne refuse : l'admin tranche.
function evaluate(info, { resto, companyName }) {
  const isRestaurant = [info.naf, info.naf25].some((code) => typeof code === 'string' && code.startsWith('56.'));
  const zip = resto.location?.zip;
  const streetTokens = tokens(resto.location?.street).filter((t) => !/^\d+$/.test(t));
  const addressTokens = tokens(info.address);
  return {
    active: info.active,
    restaurant_activity: isRestaurant,
    naf: info.naf,
    legal_name: info.legal_name,
    trade_names: info.trade_names,
    address: info.address,
    zip_match: Boolean(zip) && String(info.address || '').includes(zip),
    street_match: streetTokens.length > 0 && streetTokens.filter((t) => addressTokens.includes(t)).length / streetTokens.length >= 0.5,
    company_name_match: similarNames(companyName, info.legal_name) || info.trade_names.some((n) => similarNames(companyName, n)),
    resto_name_match: [info.legal_name, ...info.trade_names].some((n) => similarNames(resto.name, n)),
    directors: info.directors,
  };
}

module.exports = { cleanSiret, isValidSiret, lookupSiret, evaluate, similarNames };
