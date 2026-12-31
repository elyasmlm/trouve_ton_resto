const { httpError } = require('../middleware/auth');

const MAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// La longueur d'abord : sur un texte de 200 000 caractères, la vérification du format bloquerait le serveur plus d'une minute
const isMail = (value) => typeof value === 'string' && value.length <= 254 && MAIL_RE.test(value.trim());

// Des noms qui feraient croire à un message de l'équipe
const TEAM = /^(admin|administrat(eur|rice|ion|or)|moderat(eur|rice|ion|or)|support|service ?client|(l ?|notre ?)?equipe( .*)?|trouve ?ton ?resto.*)$/;
const plain = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Pseudo prêt à enregistrer. Refuse les caractères invisibles (ils servent à copier un pseudo existant) et les noms de l'équipe. */
function readUsername(value, user) {
  const name = typeof value === 'string' ? value.normalize('NFC').trim().replace(/ {2,}/g, ' ') : '';
  if (name.length < 3 || name.length > 30) throw httpError(400, 'username must be 3 to 30 characters');
  if (/[\p{C}\p{Zl}\p{Zp}\u115F\u1160\u2800\u3164\uFFA0]/u.test(name) || (user?.role !== 'admin' && TEAM.test(plain(name)))) throw httpError(400, 'This username is not allowed');
  return name;
}

module.exports = { isMail, readUsername };
