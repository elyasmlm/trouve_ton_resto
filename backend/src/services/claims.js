const Claim = require('../models/Claim');
const Resto = require('../models/Resto');
const User = require('../models/User');
const sirene = require('./sirene');
const { httpError } = require('../middleware/auth');
const { notify } = require('./notifications');

// Valide le SIRET et le nom d'entreprise envoyés par un restaurateur et les confronte à la base Sirene.
// Refuse un SIRET mal formé, introuvable, fermé ou déjà utilisé ailleurs ; le reste (activité, adresse, nom) est noté pour l'admin.
async function prepareClaim(body, resto) {
  const siret = sirene.cleanSiret(body?.siret);
  const companyName = typeof body?.company_name === 'string' ? body.company_name.trim() : '';
  if (!sirene.isValidSiret(siret)) throw httpError(400, 'siret must be a valid 14-digit SIRET');
  if (companyName.length < 2 || companyName.length > 120) throw httpError(400, 'company_name must be 2 to 120 characters');
  if (await Resto.exists({ siret, ...(resto._id && { _id: { $ne: resto._id } }) })) {
    throw httpError(409, 'This SIRET is already linked to another resto');
  }

  const info = await sirene.lookupSiret(siret);
  if (info.status === 'not_found') throw httpError(400, 'SIRET not found in the Sirene directory');
  if (info.status === 'found' && !info.active) throw httpError(400, 'This establishment is closed according to the Sirene directory');
  const checks = info.status === 'found' ? { status: 'found', ...sirene.evaluate(info, { resto, companyName }) } : { status: 'unavailable' };
  return { siret, company_name: companyName, checks };
}

// Enregistre la demande (en attente) et prévient les admins
async function submitClaim(user, resto, prepared) {
  // une demande refusée peut être renvoyée (SIRET mal saisi, pièce manquante...) : la nouvelle la remplace
  await Claim.deleteOne({ user: user._id, resto: resto._id, status: 'rejected' });
  const claim = await Claim.create({ user: user._id, resto: resto._id, ...prepared });
  const admins = await User.find({ role: 'admin' }).distinct('_id');
  await notify(admins, 'claim_request', `${user.username} demande à être rattaché à « ${resto.name} ».`, { claim: claim._id, resto: resto._id });
  return claim;
}

// L'adresse e-mail est-elle du même domaine que le site du resto ? (contact@chezmarcel.fr / https://www.chezmarcel.fr)
function sameDomainAsSite(email, website) {
  try {
    const site = new URL(website).hostname.replace(/^www\./, '');
    const domain = String(email).split('@')[1];
    return Boolean(domain) && (domain === site || site.endsWith(`.${domain}`) || domain.endsWith(`.${site}`));
  } catch {
    return false;
  }
}

module.exports = { prepareClaim, submitClaim, sameDomainAsSite };
