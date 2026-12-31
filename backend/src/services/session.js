const { signToken } = require('./tokens');

// Le site (en-tête « X-Requested-With: web ») reçoit sa session dans un cookie que JavaScript ne peut pas lire :
// un script malveillant ne peut donc pas la voler. Les autres clients (application mobile, scripts) reçoivent le jeton dans la réponse.
const COOKIE = 'ttr_session';
const MAX_AGE_MS = 180 * 24 * 3600 * 1000;

const isWeb = (req) => req.get('X-Requested-With') === 'web';
const options = () => ({ httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/api' });

const usesCookie = (req) => !req.headers.authorization && Boolean(req.cookies?.[COOKIE]);

// Renvoie ce qu'il faut ajouter à la réponse JSON : rien pour le site, { token } pour les autres.
// Une session par cookie ne se transforme jamais en jeton lisible, même sans l'en-tête du site.
function openSession(req, res, user) {
  const token = signToken(user);
  if (!isWeb(req) && !usesCookie(req)) return { token };
  res.cookie(COOKIE, token, { ...options(), maxAge: MAX_AGE_MS });
  return {};
}

const closeSession = (res) => res.clearCookie(COOKIE, options());

// Le jeton de la requête. Un cookie part tout seul avec chaque requête, même provoquée par un autre site :
// pour toute action qui modifie des données, on exige en plus l'en-tête du site, qu'un autre site ne peut pas envoyer.
function requestToken(req) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme === 'Bearer' && token) return token;
  const reading = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  return req.cookies?.[COOKIE] && (reading || isWeb(req)) ? req.cookies[COOKIE] : null;
}

module.exports = { openSession, closeSession, requestToken };
