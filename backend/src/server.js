require('dotenv').config();

const app = require('./app');
const connectDB = require('./config/db');

const PORT = process.env.PORT || 3000;

// Une mauvaise configuration ouvrirait l'appli sans que rien ne se voie : on refuse de démarrer
function checkConfig({ JWT_SECRET: secret = '', NODE_ENV: env, SITE_URL: site = '' } = process.env) {
  if (!secret) throw new Error('JWT_SECRET is not defined');
  if (secret.length < 32) throw new Error('JWT_SECRET is too short: use at least 32 random characters');
  // hors production, les cookies ne sont pas réservés au HTTPS et les codes s'écrivent dans la console
  if (site.startsWith('https://') && env !== 'production') throw new Error('SITE_URL is a public address: start with NODE_ENV=production');
  if (env === 'production' && !site) console.warn('SITE_URL is not set: links in shared pages will follow the address sent by the visitor');
}

async function start() {
  checkConfig();
  await connectDB();
  // Express 5 passe aussi les erreurs d'écoute (port pris ou réservé) à ce callback
  app.listen(PORT, (err) => {
    if (err) {
      console.error('Failed to start server:', err.message);
      process.exit(1);
    }
    console.log(`API listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});