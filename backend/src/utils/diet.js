// Règle de l'appli : chaque resto est halal, ou propose au moins une option végétarienne ou pescétarienne (du poisson, sans viande).
// `halal_certificate` = « halal », `vegan` = « option végé », `pescetarian` = « option pescétarienne ».
const DIET = ['halal_certificate', 'vegan', 'pescetarian'];
const DIET_RULE = 'A resto must be halal or offer a vegetarian or pescetarian option';
const hasDiet = (resto) => DIET.some((field) => Boolean(resto[field]));

/** Une personne a répondu sur une option : ce n'est plus une supposition (`vegan_likely`, `pescetarian_likely`). */
const answered = (resto, field) => {
  if (field === 'vegan' || field === 'pescetarian') resto.set(`${field}_likely`, undefined);
  // plus halal du tout : l'exception et le compte qui le disait n'ont plus de sens
  if (field === 'halal_certificate' && !resto.halal_certificate) resto.set({ halal_note: undefined, spotted: undefined });
};

module.exports = { DIET, DIET_RULE, hasDiet, answered };
