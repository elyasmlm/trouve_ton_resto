const User = require('../models/User');
const { removeImageFiles } = require('./images');

const dropFiles = (images) => Promise.all(images.filter((i) => i?.url).map((i) => removeImageFiles(i).catch((err) => console.warn('Image file not removed:', err.message))));

/** Remplace (ou retire, si `image` est vide) la photo de profil ou l'image de bannière, puis supprime l'ancienne. */
async function setProfileImage(user, key, image) {
  const old = user.profile?.style?.[key]?.toObject?.() || user.profile?.style?.[key];
  user.set(`profile.style.${key}`, image || undefined);
  await user.save({ validateModifiedOnly: true });
  await dropFiles([old]);
}

const profileImages = (user) => [user.profile?.style?.avatar, user.profile?.style?.banner];

// Efface ce qu'un membre a écrit ou envoyé sur son profil, après un signalement retenu. Renvoie son identifiant, ou undefined s'il n'existe plus.
async function clearProfile(userId) {
  const user = await User.findById(userId);
  if (!user) return undefined;
  const images = profileImages(user.toObject());
  for (const key of ['bio', 'city', 'links', 'style.avatar', 'style.banner']) user.set(`profile.${key}`, undefined);
  await user.save({ validateModifiedOnly: true });
  await dropFiles(images);
  return user._id;
}

module.exports = { clearProfile, setProfileImage, profileImages, dropFiles };
