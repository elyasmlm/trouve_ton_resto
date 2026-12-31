// Ce qu'un membre peut personnaliser, et ce qui est réservé au premium. Les mêmes noms existent côté site (frontend/src/utils/style.js).
// Jamais personnalisable ni payant : l'ordre des avis, le poids des notes, les badges gagnés, le régime d'un resto, la mention « Sponsorisé ».
const BANNERS = ['nappe', 'soleil', 'boussole', 'pois', 'vagues', 'epices'];
const THEMES = { free: ['bistrot', 'menthe', 'brique'], premium: ['ocean', 'lavande', 'grenadine', 'cafe', 'perso'] };
const FRAMES = ['or', 'nappe', 'soleil', 'pointille']; // premium
const APP_THEMES = { free: ['auto', 'clair', 'sombre'], premium: ['minuit', 'pistache', 'peche'] };
const HEX = /^#[0-9a-f]{6}$/i;

const isPremium = (user) => ['premium', 'admin'].includes(user?.role);
const showcaseLimit = (user) => (isPremium(user) ? 6 : 3);

/** Style visible des autres. Ce qui est premium disparaît (sans être effacé) si la personne ne l'est plus. */
function visibleStyle(user) {
  const s = user?.profile?.style;
  if (!s) return {};
  const premium = isPremium(user);
  const out = {};
  if (s.avatar?.url) out.avatar = premium && s.avatar.animated ? s.avatar.url : s.avatar.thumb;
  if (premium && s.banner?.url) out.banner = { url: s.banner.url };
  else if (s.banner?.preset) out.banner = { preset: s.banner.preset };
  if (THEMES.free.includes(s.theme) || (premium && THEMES.premium.includes(s.theme))) out.theme = s.theme;
  if (out.theme === 'perso' && s.color) out.color = s.color;
  if (premium && s.frame) out.frame = s.frame;
  return out;
}

module.exports = { BANNERS, THEMES, FRAMES, APP_THEMES, HEX, isPremium, showcaseLimit, visibleStyle };
