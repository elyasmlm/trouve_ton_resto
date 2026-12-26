require('dotenv').config();

const app = require('./app');
const connectDB = require('./config/db');

const PORT = process.env.PORT || 3000;

async function start() {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not defined');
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