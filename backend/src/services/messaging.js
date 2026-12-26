const nodemailer = require('nodemailer');
const { httpError } = require('../middleware/auth');

// Envoi d'e-mails (SMTP) et de SMS (webhook HTTP) pour les codes de vérification.
//  - E-mail : renseigner SMTP_URL (ex. smtps://user:pass@smtp.exemple.fr) et MAIL_FROM.
//  - SMS    : renseigner SMS_WEBHOOK_URL ; l'appli y envoie un POST JSON { to, text }.
//  - Sans configuration, hors production, le message est écrit dans la console et gardé dans `outbox` (développement et tests) ;
//    en production, l'envoi est alors refusé (503) plutôt que de faire croire qu'un code est parti.
const outbox = [];
const isProd = () => process.env.NODE_ENV === 'production';

const available = () => ({
  email: Boolean(process.env.SMTP_URL) || !isProd(),
  sms: Boolean(process.env.SMS_WEBHOOK_URL) || !isProd(),
});

let transport;
async function sendEmail(to, subject, text) {
  if (!process.env.SMTP_URL) return false;
  transport ||= nodemailer.createTransport(process.env.SMTP_URL);
  await transport.sendMail({ from: process.env.MAIL_FROM || 'Trouve Ton Resto <no-reply@localhost>', to, subject, text });
  return true;
}

async function sendSms(to, text) {
  if (!process.env.SMS_WEBHOOK_URL) return false;
  const res = await fetch(process.env.SMS_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ to, text }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`SMS provider answered ${res.status}`);
  return true;
}

// message = { channel: 'email' | 'sms', to, subject?, text }
async function sendMessage({ channel, to, subject = 'Trouve Ton Resto', text }) {
  if (!['email', 'sms'].includes(channel)) throw httpError(400, 'channel must be email or sms');
  if (!available()[channel]) throw httpError(503, `Sending by ${channel === 'sms' ? 'SMS' : 'e-mail'} is not configured`);
  try {
    const sent = channel === 'email' ? await sendEmail(to, subject, text) : await sendSms(to, text);
    if (sent) return;
  } catch (err) {
    console.warn(`Message not sent (${channel}):`, err.message);
    throw httpError(502, `The ${channel === 'sms' ? 'SMS' : 'e-mail'} could not be sent, try again later`);
  }
  outbox.push({ channel, to, subject, text });
  console.log(`[${channel} de développement] à ${to} : ${text}`);
}

module.exports = { sendMessage, available, outbox };
