const User = require('../models/User');

// Efface ce qu'un membre a écrit sur son profil, après un signalement retenu. Renvoie son identifiant, ou undefined s'il n'existe plus.
async function clearProfile(userId) {
  const user = await User.findById(userId);
  if (!user) return undefined;
  for (const key of ['bio', 'city', 'links']) user.set(`profile.${key}`, undefined);
  await user.save({ validateModifiedOnly: true });
  return user._id;
}

module.exports = { clearProfile };
