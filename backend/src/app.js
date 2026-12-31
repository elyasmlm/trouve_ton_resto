const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const healthRoutes = require('./routes/health');
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const trendRoutes = require('./routes/trends');
const placeRoutes = require('./routes/places');
const reportRoutes = require('./routes/reports');
const suggestRoutes = require('./routes/suggest');
const adminRoutes = require('./routes/admin');
const { uploadDir } = require('./services/images');
const listRoutes = require('./routes/lists');
const { attachUser } = require('./middleware/auth');
const restoRoutes = require('./routes/restos');
const cuisineRoutes = require('./routes/cuisines');
const notificationRoutes = require('./routes/notifications');
const claimRoutes = require('./routes/claims');
const disputeRoutes = require('./routes/disputes');
const suggestionRoutes = require('./routes/suggestions');
const pageRoutes = require('./routes/pages');
const journalRoutes = require('./routes/journal');
const memberRoutes = require('./routes/members');
const groupRoutes = require('./routes/groups');
const feedRoutes = require('./routes/feed');
const communityRoutes = require('./routes/community');
const adRoutes = require('./routes/ads');
const campaignRoutes = require('./routes/campaigns');
const trackProgress = require('./middleware/trackProgress');
const oneAtATime = require('./middleware/oneAtATime');
const refreshTastes = require('./middleware/refreshTastes');
const { createLimiter, perIp } = require('./middleware/rateLimit');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();

// Derrière un proxy inverse, indiquer le nombre de proxys : sinon les limites de tentatives voient une seule adresse IP
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));

// same-site : le site peut afficher les photos même si l'API est sur un sous-domaine
app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:5173', credentials: true }));
app.use('/api', perIp(createLimiter({ max: 600, windowMs: 60 * 1000 }))); // garde-fou général, très au-dessus d'un usage normal
// réponses personnelles : aucun cache intermédiaire (hébergeur, proxy) ne doit les resservir à quelqu'un d'autre
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'private, no-cache');
  next();
});
app.use(express.json({ limit: '200kb' }));
app.use(cookieParser());
app.use(attachUser);

// Photos envoyées par les utilisateurs : noms aléatoires, donc cache très long ; jamais interprétées comme autre chose qu'une image
app.use(
  '/uploads',
  (req, res, next) => express.static(uploadDir(), { index: false, dotfiles: 'deny', maxAge: '30d', immutable: true, setHeaders: (r) => r.set('X-Content-Type-Options', 'nosniff') })(req, res, next)
);

app.use(['/api/restos', '/api/lists', '/api/journal', '/api/groups', '/api/reports', '/api/claims', '/api/disputes', '/api/campaigns', '/api/members'], oneAtATime);
app.use(['/api/restos', '/api/lists', '/api/admin', '/api/suggestions', '/api/journal'], trackProgress);
app.use(['/api/restos', '/api/lists', '/api/journal', '/api/groups', '/api/members', '/api/users', '/api/feed/search'], refreshTastes);

app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/trends', trendRoutes);
app.use('/api/places', placeRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/suggest', suggestRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/lists', listRoutes);
app.use('/api/restos', restoRoutes);
app.use('/api/cuisines', cuisineRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/claims', claimRoutes);
app.use('/api/disputes', disputeRoutes);
app.use('/api/suggestions', suggestionRoutes);
app.use('/api/journal', journalRoutes);
app.use('/api/members', memberRoutes);
app.use('/api/groups', groupRoutes);
app.use('/api/feed', feedRoutes);
app.use('/api/community', communityRoutes);
app.use('/api/ads', adRoutes);
app.use('/api/campaigns', campaignRoutes);
app.get('/api/activity', memberRoutes.activityRoute);

app.use(pageRoutes); // le site lui-même, une fois construit

app.use(notFound);
app.use(errorHandler);

module.exports = app;