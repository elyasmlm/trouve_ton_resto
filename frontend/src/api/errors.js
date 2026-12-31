// Traduit les erreurs de l'API en messages simples, dans le ton du site
const KNOWN = [
  [/username must be/i, 'Ton pseudo doit faire au moins 3 caractères.'],
  [/mail is invalid/i, 'Cette adresse mail ne semble pas valide.'],
  [/password must be/i, 'Ton mot de passe doit faire au moins 8 caractères.'],
  [/already used/i, 'Ce pseudo ou ce mail est déjà pris.'],
  [/invalid credentials/i, 'Mail ou mot de passe incorrect.'],
  [/mail and password are required/i, 'Renseigne ton mail et ton mot de passe.'],
  [/already reported/i, 'Tu as déjà signalé ça, merci !'],
  [/reports per day/i, 'Tu as envoyé beaucoup de signalements aujourd’hui. Reviens demain !'],
  [/content not found/i, 'Ce contenu n’existe plus.'],
  [/reason must be 3 to 300/i, 'Indique un motif (3 caractères minimum).'],
  [/halal or offer a vegetarian option/i, 'Un resto doit être halal ou proposer une option végétarienne.'],
  [/social links must be/i, 'Les liens Instagram et Facebook doivent commencer par http:// ou https://.'],
  [/validation failed/i, 'Vérifie les champs obligatoires : le nom et l’adresse complète (rue, code postal, ville, région).'],
  [/website must be/i, 'Le site web doit commencer par http:// ou https://.'],
  [/restos per day/i, 'Tu as déjà ajouté beaucoup de restos aujourd’hui. Reviens demain !'],
  [/photos per day/i, 'Tu as atteint la limite de photos pour aujourd’hui. Reviens demain !'],
  [/only jpeg, png or webp/i, 'Ce format n’est pas accepté : choisis une photo JPEG, PNG ou WebP.'],
  [/could not be read/i, 'Cette image est illisible ou abîmée.'],
  [/place search is unavailable/i, 'La recherche d’adresse est indisponible. Remplis le formulaire à la main.'],
  [/give a city/i, 'Ajoute une ville (ou active « Autour de moi ») pour préciser ta recherche.'],
  [/name must be 2/i, 'Tape au moins 2 caractères pour le nom.'],
  [/too many searches/i, 'Trop de recherches d’un coup, patiente une minute.'],
  [/too many codes were requested/i, 'Trop de codes demandés, réessaie dans une heure.'],
  [/too many values/i, 'Trop de choix sélectionnés : 20 envies au maximum.'],
  [/cannot become a restaurateur/i, 'Ce type de compte ne peut pas passer restaurateur.'],
  [/choose up to 3 different badges/i, 'Choisis trois badges au maximum.'],
  [/not unlocked this badge/i, 'Tu n’as pas encore débloqué ce badge.'],
  [/only the resto owner can see/i, 'Ces statistiques sont réservées au restaurateur de cette fiche.'],
  [/^wrong password/i, 'Ce mot de passe n’est pas le bon.'],
  [/admin account cannot be deleted/i, 'Un compte admin ne peut pas être supprimé depuis l’application.'],
  [/too many attempts/i, 'Trop d’essais, réessaie dans quelques minutes.'],
  [/invalid or expired code/i, 'Code incorrect ou expiré.'],
  [/sending by e-mail is not configured/i, 'L’envoi d’e-mails n’est pas disponible pour le moment.'],
  [/wrong code/i, 'Code incorrect.'],
  [/too many wrong codes/i, 'Trop de codes faux, demande-en un nouveau.'],
  [/code has expired/i, 'Ce code a expiré, demande-en un nouveau.'],
  [/code is no longer valid, ask the admin/i, 'Ce code n’est plus valable, demande à l’admin d’en renvoyer un.'],
  [/code is no longer valid/i, 'Ce code n’est plus valable, demande-en un nouveau.'],
  [/no code (to confirm|is waiting)/i, 'Aucun code en attente pour le moment.'],
  [/siret must be/i, 'Ce SIRET n’est pas valide : il faut les 14 chiffres.'],
  [/company_name must be/i, 'Indique le nom de l’entreprise (2 à 120 caractères).'],
  [/SIRET is already linked/i, 'Ce SIRET est déjà rattaché à un autre resto.'],
  [/SIRET not found/i, 'SIRET introuvable dans la base Sirene.'],
  [/establishment is closed/i, 'Cet établissement est fermé d’après la base Sirene.'],
  [/already sent a request/i, 'Tu as déjà envoyé une demande pour ce resto.'],
  [/resto is already yours/i, 'Ce resto est déjà rattaché à ton compte.'],
  [/pending requests/i, 'Tu as trop de demandes en attente.'],
  [/open reports/i, 'Tu as trop de contestations en cours.'],
  [/has no owner yet/i, 'Ce resto n’a pas encore de propriétaire : fais plutôt une demande de rattachement.'],
  [/message must be 10/i, 'Explique la situation en 10 à 1000 caractères.'],
  [/valid e-mail address/i, 'Cette adresse e-mail ne semble pas valide.'],
  [/valid phone number/i, 'Ce numéro ne semble pas valide.'],
  [/sending by .* is not configured/i, 'Ce mode d’envoi n’est pas disponible.'],
  [/could not be sent/i, 'L’envoi a échoué, réessaie dans un instant.'],
]

export function errorMessage(error) {
  if (!error.response) return 'Impossible de joindre le serveur. Réessaie dans un instant.'
  if (error.response.status === 413) return 'Cette photo est trop lourde (8 Mo maximum).'
  const apiMessage = error.response.data?.error || ''
  const known = KNOWN.find(([pattern]) => pattern.test(apiMessage))
  if (known) return known[1]
  if (error.response.status >= 500) return 'Oups, un souci de notre côté. Réessaie dans un instant.'
  return apiMessage || 'Quelque chose s’est mal passé.'
}