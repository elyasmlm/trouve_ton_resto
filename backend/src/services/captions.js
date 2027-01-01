// Lit la description d'une vidéo (« Chez Sam • 📍12 Rue des Lilas 75011 … #restohalal ») et en tire des restos.
// Fonctions pures, utilisées par scripts/import-captions.js. Seuls des faits sont gardés (nom, adresse, prix, régime), jamais le texte de l'auteur.
const { normalize, fromCategories } = require('./placeMapping');

const PICTO = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u{1F3FB}-\u{1F3FF}\u200D\uFE0F\u20E3]/gu;
const STATION = /^\s*Ⓜ️?[^\p{Extended_Pictographic}@]*/u; // « Ⓜ️ Gare de l'Est » après une adresse
const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const bare = (s) => squash(String(s || '').replace(PICTO, ' ').replace(/[•·|:]+/g, ' ')).replace(/^[\s,.\-–—_]+|[\s,!\-–—_]+$/g, '');

// « @mon_resto.paris » : un identifiant, pas un nom ; on en fait le meilleur nom possible
const fromHandle = (name) => (/^[\w.]+$/.test(name) && /[_.]|^[a-z\d]+$/.test(name)
  ? squash(name.replace(/[_.]+/g, ' ').replace(/\b(officiel|official|restaurant|resto|paris|france|fr)\b/gi, ' ')).replace(/(^| )\p{Ll}/gu, (c) => c.toUpperCase()) || name
  : name);

const TIMES = /^(tous les|toute la|ouvert|du (?:lun|mar|mer|jeu|ven|sam|dim)|lun|mar(?:di|\b)|mer(?:credi|\b)|jeu(?:di|\b)|ven(?:dredi|\b)|sam(?:edi|\b)|dim|\d ?j|tu |ajoute)|\d ?h(?:\d\d)?\b/iu;
// Là où la phrase reprend après un nom : « @Chez Sam Découvrez… », « @Chez Sam . Ici… »
const GOES_ON = /\s+[.—–]|\.\s|\s(?:est|te|vous|nous|propose|jusqu|un|une|pour|avec|on|ici|ce|ces|il|ils|elle|leur|tu|tout|toute|sur|dans|si|quand|où|après|déjà|découvrez|profitez|sort|vient|revient|ouvre|que|qui|ne|mais|loin|débarque|une?)(?![\p{L}'’])|\s(?:[cjt]|qu)['’]|\sÀ\s|\s\d+(?:[.,€%]|\s\p{Ll})|\s[\p{Lu}][\p{Ll}]+\s(?:est|te|propose)\s/iu;

// Des créateurs cités dans les vidéos des autres (« avec @… ») : des personnes, pas des restos
const PEOPLE = /^(foodlovers|hunterfood|womogr|cookwithbash|onmangequoi|resto\.?halal|l['’]homme aux gants|zack nani|akhisoum|esprit sh|noachu|houdpastry|mohamed ?cheikh|happycook|samilabrute|my.?bouffe)/iu;
const AREA = /^(ch[âa]telet|op[ée]ra|bastille|r[ée]publique|montmartre|paris(?: \d+)?)$/iu;

const cleanName = (raw) => {
  const name = bare(fromHandle(bare(raw).replace(/^.+\schez\s+(?=[\p{Lu}@])/u, '').replace(/^@\s*/, '')).replace(/(?<=\S)\s*[(（].*$/u, '').replace(/\s+-\s+Paris$|\s\d{5}$|\s+-\s.{3,}$/iu, '').replace(/\s*,$/u, ''));
  if (PEOPLE.test(name)) return null;
  if (AREA.test(name)) return null; // un quartier
  if (/^(une?|des|les adresses|nouve(?:au|l|lle)s?|ils ont|listes?|adresses?|infos?|jusqu|vrai|la qualité|centre commercial|à l['’]|au \d|collab\w*|invitation|prix)\b/iu.test(name)) return null; // le début d'une phrase
  if (/^\(|[€%@]|\b(halal|offerte?s?|menus?|meilleure?s?|moins chère?s?)\b/iu.test(name)) return null; // une promesse, pas un nom
  if ((name.match(/\p{L}/gu) || []).length < 2 || TIMES.test(name)) return null; // un téléphone, un trait, des horaires
  return name.length >= 2 && name.length <= 45 && name.split(' ').length <= 7 ? name : null;
};

/** « 📍12 Rue A 75011 Paris Goûte ça » -> { street: '12 Rue A', zip: '75011' } */
function readAddress(text) {
  const m = squash(text.split('#')[0]).match(/^(.{3,140}?)[\s,]*\b(\d{5})\b/);
  // « 17 rue Sedaine, Paris 11 »
  const paris = !m && squash(text.split('#')[0]).match(/^(\d[^📍]{3,80}?)[\s,]*\bParis\s+(\d{1,2})(?:er|e|ème)?\b/iu);
  const inParis = !m && squash(text.split('#')[0]).match(/^(\D{2,45}?)\s+[—–·-]\s+(\d[^📍]{3,80}?)[\s,]*\bParis\s+(\d{1,2})(?:er|e|ème)?\b/iu);
  if (inParis && Number(inParis[3]) >= 1 && Number(inParis[3]) <= 20) return { street: inParis[2].replace(/[\s,•]+$/, ''), zip: `750${inParis[3].padStart(2, '0')}`, name: inParis[1] };
  if (paris && Number(paris[2]) >= 1 && Number(paris[2]) <= 20) return { street: paris[1].replace(/[\s,•]+$/, ''), zip: `750${paris[2].padStart(2, '0')}` };
  if (!m) {
    // « 2 avenue Paul-Vaillant-Couturier, Stains » : la ville sans son code postal, retrouvé ensuite avec l'adresse
    const town = squash(text.split('#')[0].split(PICTO)[0]).match(/^(\d{1,3}\s?(?:bis|ter)?,?\s+(?:rue|av\.?|avenue|bd|boulevard|place|pl\.?|quai|passage|all[ée]e|cours|route|impasse|square)\s[^,()–—]{3,60}?)\s*(?:,|\s[–—-]\s)\s*(\p{Lu}[\p{L}'’ -]{2,40}?)\s*(?:[,.(*•]|$)/iu);
    return town && !/^(france|paris|casablanca|rabat|marrakech|tanger|alger|oran|tunis|djerba|londres|dubaï)\b/iu.test(town[2]) ? { street: town[1], zip: '', city: town[2] } : null;
  }
  // « 📍 Chez Sam — 98 quai de la Loire, 75019 » : le nom est avec l'adresse
  const named = m[1].match(/^(\D{2,45}?)\s+[—–·-]\s+(.{5,})$/u) || m[1].match(/^([^\d,]{2,45}?)\s+(\d+\s*(?:bis|ter)?,?\s+(?:rue|av|bd|boulevard|place|quai|passage|allée|cours|route)\b.*)$/iu);
  return { street: (named ? named[2] : m[1]).replace(/[\s,•]+$/, ''), zip: m[2], ...(named && { name: named[1] }) };
}

const mentions = (text) => [...text.matchAll(/@\s*([^@📍💰\n\u2003]+)/gu)].map((m) => m[1].split(PICTO)[0].split(GOES_ON)[0]).filter((s) => s.trim());

// Ce que la description dit du halal. Un mot-clé « #restohalal » suffit, mais les exceptions comptent autant.
function readHalal(text) {
  if (!/halal/i.test(text)) return { halal: false };
  const body = text.split('#')[0];
  // « tout n'est pas halal sur la carte », « poulet halal, mais ils servent aussi du porc » : halal en partie
  const all = text.replace(/#\S+/gu, ' ');
  if (/\btout(?:e|es|s)?(?:\s+[\p{L}]+){0,3}\s+n['’´]?\s?e?\s?(?:est|sont)\s+pas\s+(?:tout(?:e|es|s)?\s+)?halal|\bpas\s+tout(?:e|es|s)?\s+halal|halal[\s,]+mais\s+pas\s+tou[st]|plein de viandes? halal[^📍]{0,160}indiqué/iu.test(all)) return { halal: true, note: `tout ne l’est pas${/mentionn|indiqu|pr[ée]cis[ée]/iu.test(all) ? ', c’est indiqué sur la carte' : ''}` };
  const only = all.match(/\b(poulet|b(?:œ|oe)uf|agneau|veau|dinde|canard)\s+halal/iu)?.[1].toLowerCase();
  if (/\b(?:sert|servent|vend|vendent|proposent?)\b[^.!?]{0,25}\b(?:du|de la|des)\s+(?:porc|jambon|lardons)/iu.test(all)) return { halal: true, note: `${only ? `${only} seulement, ` : ''}du porc est aussi servi` };
  if (/\b(?:n['’´]est pas|ne sont pas|non|pas)[\s-]+(?:du tout\s+)?halal/iu.test(all)) {
    // « #restohalal … ⚠️Gyoza poulet pas halal⚠️ » : le resto l'est, pas ce plat
    const dish = all.match(/([\p{L}][\p{L} ]{2,35}?)\s+(?:(?:n['’´]est|ne sont)\s+)?(?:pas|non)[\s-]+halal/iu)?.[1].trim();
    const yes = /halal/iu.test(text.replace(/(?:pas|non)[\s-]+(?:du tout\s+)?halal/giu, ' '));
    if (!yes) return { halal: false, no: true };
    return { halal: true, note: dish && dish.split(' ').length <= 4 && !/^(?:ce|c|attention)\b/iu.test(dish) ? `sauf ${dish.toLowerCase()}` : 'tout ne l’est pas' };
  }
  if (only && /s[ée]par[ée]/iu.test(all)) return { halal: true, note: `${only} seulement, cuisiné à part` };
  if (/\boptions?\s[\p{L}\s,'’]{0,40}\bhalal/iu.test(body)) return { halal: true, note: 'en option, pas toute la carte' };
  const except = body.match(/halal\s*(?:,|:|\()?\s*(?:sauf|hormis|à part|excepté)\s+([^!.#📍💰⚠\n]{3,90})/iu);
  if (except) {
    // « SAUF LE WAGYU & FOIE GRAS un concept unique » : l'exception s'arrête où s'arrêtent les majuscules
    const loud = except[1].match(/^(?:[\p{Lu}'’]{2,}[\s,&]*){2,}(?!\p{Ll})/u)?.[0];
    return { halal: true, note: `sauf ${bare((loud || except[1]).split(PICTO)[0].split(/[(*—]|\boptions?\b/u)[0]).replace(/&/g, 'et').replace(/\p{Lu}/gu, (c) => c.toLowerCase())}` };
  }
  const meat = 'poulet|b(?:œ|oe)uf|agneau|veau|dinde|canard|wagyu|viande';
  const some = body.match(new RegExp(`((?:${meat})(?:\\s*(?:,|&|et)\\s*(?:${meat}))+)\\s+halal`, 'iu'));
  if (some) return { halal: true, note: `${squash(some[1]).replace(/&/g, 'et').toLowerCase()} seulement` };
  return { halal: true };
}

// « 💰 13 • 16€ » : milieu de la première fourchette. Les menus « à volonté » et les plats à partager sont des prix par personne comme les autres.
function readPrice(text) {
  const m = text.match(/(?:💰|💶|💵|💸)[^📍#💰💶💵💸]*?(\d{1,3})(?:[.,€]\d{1,2})?\s*€?\s*(?:(?:[-•–&]|à|et)\s*(\d{1,3})(?:[.,]\d{1,2})?\s*)?€/u);
  if (!m || /^[^€]*pour (?:deux|\d)/iu.test(text.slice(m.index))) return undefined; // « menu pour 2 : 52 € »
  const middle = (Number(m[1]) + Number(m[2] || m[1])) / 2;
  return middle <= 15 ? '€' : middle <= 30 ? '€€' : middle <= 60 ? '€€€' : '€€€€';
}

const TAG_HINTS = {
  'koreanbbq bbqcoréen koreanfood korean': 'korean', 'japanesefood japfood japanese japonais japavolonté': 'japanese', sushi: 'sushi', ramen: 'ramen', 'italianfood pizza': 'italian',
  'indianfood indien': 'indian', 'africanfood': 'african', 'burgerparis burger burgers': 'burger', 'noodles fonduechinoise hotpot chinesefood': 'chinese',
  'brunch brunchparis parisbrunch': 'brunch', 'turkishfood kebab': 'turkish', 'lebanesefood libanais': 'lebanese', 'thaifood': 'thai', 'mexicanfood tacos': 'mexican', meatlover: 'grill',
};
function readKind(text) {
  const tags = new Set([...text.matchAll(/#([\p{L}\p{M}\d_]+)/gu)].map((m) => m[1].toLowerCase()));
  const words = Object.entries(TAG_HINTS).filter(([list]) => list.split(' ').some((t) => tags.has(t))).map(([, word]) => word);
  const { cuisines, tags: kinds } = fromCategories(words);
  if (['algerianfood', 'algeria', 'algerie', 'algérie'].some((t) => tags.has(t))) cuisines.unshift('Algérienne');
  return { cuisines: cuisines.slice(0, 2), tags: kinds };
}

const ABROAD = /#(alger|algiers|hydra|dubai|dubaï|istanbul|marrakech|casablanca|tunis|london|londres)\b|\b(?:El Biar|Osaka|Kyoto|Tokyo|Singapour|Shanghai|Guangzhou|Yiwu|Dubaï)\b|\bau Japon\b/iu;
const EVENT = /\b(festival|fest|salon de|march[ée] de no[ëe]l)\b/iu;
const NOT_RESTO = /path[ée]\b|pathe|\bugc\b|cin[ée]ma|boucher|[ée]picerie|association|\bspa\b|kart\b|mosqu|librairie|secours|destock|tapis|agency|agence|salon(?! de th)|vuitton|\bdior\b|march[ée]\b|colis|deco\b|online|muslim/iu;
const DOUBTS = [[/(?<!\b(?:sans|pas de|base de)\s)\b(porcs?|jambon|lardons?)\b/iu, 'parle de porc'], [/\bbacon\b/iu, 'parle de bacon'], [/\b(vins?|cocktails? alcoolisés?|bières?|champagne)\b/iu, 'parle d’alcool'], [/\b(pop-?up|éphémère)\b/iu, 'lieu sans doute temporaire'], [/(?<!sans[^.!📍]{0,20})g[ée]latine/iu, 'parle de gélatine'], [/escape ?game|laser ?game|bowling/iu, 'pas un resto ?']];

// « Chez Sam - 12 Rue des Lilas 75011 » : même présentation, sans l'épingle
const pinned = (text) => text.replace(/^([^📍#•]{2,45}?)\s*[-–•]\s*(?:📍\s*)?(?=\d[^#📍]{3,90}?\b\d{5}\b)/u, '$1 • 📍');

// « Chez ANAR – 29 rue Taitbout, 75009 Paris » en pleine phrase : on pose l'épingle qui manque
const STREET = /(?<![\d📍])(?=\b\d{1,3}\s?(?:bis|ter)?,?\s+(?:rue|av\.?|avenue|bd|boulevard|place|pl\.?|quai|passage|all[ée]e|cours|route|impasse|square)\s[^#📍@]{3,60}?(?:\b\d{5}\b|\bParis\s+\d{1,2}(?:er|e|ème)?\b))/giu;
const findPins = (text) => (text.split('📍').slice(1).some((p) => readAddress(p)) ? text : text.replace(/📍/gu, ' ').replace(STREET, ' 📍'));

/**
 * @param {string} caption
 * @param {string} [account]  le compte qui publie : « abonne-toi à @compte » n'est pas un resto
 * @returns {{ vegan: boolean, dry: boolean, restos: { name, street, zip }[], halal, note?, price?, cuisines, tags, doubts: string[], list: boolean, skip?: string, maybe?: string }}
 * `list` : plusieurs restos différents dans la même vidéo, le mot-clé halal ne dit rien de chacun.
 */
function readCaption(caption, account = '') {
  // deux espaces ou un retour à la ligne séparent des phrases : on garde cette limite (espace large) pour savoir où finit un nom
  const own = account ? new RegExp(`(?:abonne[ -]?toi à|suis|suivre)?\\s*@${account.replace(/[.]/g, '\\.')}\\b`, 'giu') : null;
  const raw = own ? String(caption || '').replace(own, ' ') : String(caption || '');
  const text = findPins(pinned(raw.trim().replace(/\s{2,}|\n/g, '\u2003').replace(/ +/g, ' ').replace(/(\p{L})(\d{5})\b/gu, '$1 $2').replace(/(📍\s*\d+)(?=\p{Lu}\p{Ll})/gu, '$1 ')));
  const about = { ...readHalal(text), price: readPrice(text), ...readKind(text), vegan: /\boptions?\s+(?:veggie|vegan|v[ée]g[ée])|vegan friendly|100 ?% v[ée]g[ée]/iu.test(text), dry: /\b(?:sans|pas d['’]|ni) ?alcool\b/iu.test(text), doubts: DOUBTS.filter(([re]) => re.test(text)).map(([, why]) => why), list: false };
  const said = text.split('#')[0].match(/\b(?:chez|testé|teste|découvrir)\s+([\p{Lu}@][^,.!?📍–—(#\u2003]{1,40})/u)?.[1] || '';
  const called = cleanName(mentions(text.split('#')[0])[0] || '') || cleanName(said.split(PICTO)[0].split(GOES_ON)[0]);
  const none = (skip) => ({ ...about, restos: [], skip, ...(called && { maybe: called }) });
  if (about.no) return none('la vidéo dit que ce n’est pas halal');
  if (ABROAD.test(text) && !/\b(?!16)\d{5}\b/.test(text)) return none('hors des pays du site');

  if (EVENT.test(text.split('#')[0]) && !/^[^📍]*•/u.test(text)) return none('événement, pas un resto');

  const [intro, ...parts] = text.split('📍');
  const found = parts.map((part, i) => ({ address: readAddress(part), before: i ? parts[i - 1] : intro })).filter((p) => p.address);
  if (!found.length) return none('pas d’adresse complète');

  const key = ({ street, zip, city = '' }) => `${normalize(street)} ${zip || normalize(city)}`;
  const titled = /^\s*@?[^@📍💰€#•]*•/u.test(intro) || (/^\s*@/.test(intro) && found.length === 1) ? cleanName(intro.split('•')[0]) : null;
  const quoted = cleanName(intro.match(/["«“]\s?([^"»”]{2,40}?)\s?["»”]/u)?.[1] || '');
  // plusieurs adresses à la suite, sans nom entre elles : c'est une seule enseigne, la première citée
  const oneBrand = !parts.slice(0, -1).some((p) => mentions(p).length || /Ⓜ/u.test(p));
  const first = cleanName(mentions(intro)[0] || '');
  // noms tirés d'un simple identifiant : « @chez_sam75 »
  const handles = new Set(mentions(text).map((m) => m.trim()).filter((m) => /^[\w.]+$/.test(m) && (m === m.toLowerCase() || /[_\d]/.test(m))).map(cleanName).filter(Boolean));
  const names = [...new Set(mentions(text).map((m) => cleanName(m)).filter(Boolean))];
  const restos = new Map();
  for (const { address, before } of found) {
    // dans une liste, le nom est juste avant chaque adresse : « Ⓜ️ République 🥪 @Chez Sam 📍… »
    const rest = before.replace(/^.*?\b\d{5}\b/u, '').replace(STATION, '');
    // sans dessin ni mention avant l'adresse, ce qui reste est la ville de la précédente : même enseigne
    const last = rest.match(PICTO) || before === intro ? rest.split(PICTO).filter((s) => bare(s)).pop() || '' : '';
    const near = cleanName(mentions(rest).pop() || '') || (/\d ?€/.test(last) ? null : cleanName(last));
    const only = names.length === 1 ? names[0] : null;
    const { name: written, ...place } = address;
    const name = titled || cleanName(written || '') || (oneBrand ? first || quoted || only || called || near : near || only) || [...restos.values()].pop()?.name;
    // « @chezsam.paris » : lisible, mais ce n'est pas l'enseigne telle qu'elle s'écrit
    const handle = !titled && handles.has(name);
    if (name && !restos.has(key(place))) restos.set(key(place), { name, ...place, ...(handle && { handle }), ...(NOT_RESTO.test(name) && { odd: true }) });
  }
  if (!restos.size) return none('nom introuvable');
  const list = [...restos.values()];
  return { ...about, restos: list, list: new Set(list.map((r) => normalize(r.name))).size > 1 };
}

// « C Roll sushi » et « C'Roll », « Brunch Clint Paris » et « Clint » : le même nom, sans les mots que tout le monde emploie
const COMMON = new Set('le la les l de du des d et a au aux chez the restaurant resto brunch sushi ramen burger grill steakhouse coffee cafe shop wok buffet food street house paris korean coreen barbecue bbq pizza pizzeria kebab snack officiel france fr hot pot hotpot opera chatelet bastille republique montmartre'.split(' '));
// `where` (ville et rue) : « BigBang Sèvres » et « Au buffet de Sèvres » n'ont que la ville en commun
function closeName(a, b, where = '') {
  const town = new Set(normalize(where).split(' '));
  const [x, y] = [a, b].map((s) => normalize(s).replace(/ /g, ''));
  if (!x || !y) return false;
  if (x === y || (Math.min(x.length, y.length) >= 5 && (x.includes(y) || y.includes(x)))) return true;
  const core = (s) => normalize(s).split(' ').filter((w) => !COMMON.has(w) && !town.has(w));
  const [m, n] = [core(a), core(b)];
  return m.length > 0 && n.length > 0 && m.join('').length >= 3 && (m.join('') === n.join('') || (m.every((w) => n.includes(w)) && m.join('').length >= 4) || (n.every((w) => m.includes(w)) && n.join('').length >= 4));
}

module.exports = { readCaption, closeName };
