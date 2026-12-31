// Les créations d'une même personne passent l'une après l'autre. Les limites (« 10 restos par jour », « 50 listes »...)
// comptent avant d'enregistrer : des envois simultanés les dépasseraient. En mémoire, donc propre à un seul processus.
const waiting = new Map(); // compte -> promesse de la dernière requête en file
const COUNTED = ['POST', 'PUT'];

async function oneAtATime(req, res, next) {
  if (!req.user || !COUNTED.includes(req.method) || req.path.endsWith('/events')) return next();
  const key = String(req.user._id);
  const before = waiting.get(key);
  const done = new Promise((resolve) => res.once('close', resolve)); // réponse envoyée, ou connexion coupée
  const mine = Promise.resolve(before).then(() => done);
  waiting.set(key, mine);
  mine.then(() => waiting.get(key) === mine && waiting.delete(key));
  await before;
  if (!res.destroyed) next();
}

module.exports = oneAtATime;
