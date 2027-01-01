# trouve_ton_resto
An app to find restaurants, the easy way.

## Installation

1. Copier `.env.example` en `.env` et choisir ses propres identifiants (ne jamais commiter `.env`).
2. Lancer MongoDB et mongo-express : `docker compose up -d`
3. Backend : `cd backend && npm install && npm run dev` (API sur le port du `backend/.env`, 3001 recommandé : le 3000 est souvent déjà pris)
4. Frontend : `cd frontend && npm install && npm run dev` (http://localhost:5173). Les appels `/api` passent par le proxy de Vite vers le backend (`VITE_PROXY_TARGET`, voir `frontend/.env.example`).

Pour tester sur téléphone : même Wi-Fi que le PC, puis ouvrir `http://<IP du PC>:5173` (Vite écoute sur le réseau).

mongo-express est accessible sur http://localhost:8081.

## Version publiée

```
cd frontend && npm run build
cd ../backend && NODE_ENV=production npm start
```

Le backend sert alors le site et l'API sur le même port. Il ajoute à chaque page son titre, son aperçu de lien (WhatsApp, Instagram...) et les informations pour les moteurs de recherche, ainsi que `/robots.txt` et `/sitemap.xml`. Renseigner `SITE_URL`, `CORS_ORIGIN` et `TRUST_PROXY` (voir `backend/.env.example`).

## Vérifications

`npm test` dans `backend/` et dans `frontend/`, `npm run lint` dans `frontend/`. GitHub les relance à chaque pull request (`.github/workflows/ci.yml`), avec le contrôle des failles connues des dépendances.

## Comptes et sessions

- Sur le site, la session est dans un cookie que JavaScript ne peut pas lire. Les autres clients (sans l'en-tête `X-Requested-With: web`) reçoivent un jeton à envoyer dans `Authorization: Bearer`.
- L'adresse mail se confirme par un code. En production, il faut l'avoir confirmée pour publier (resto, avis, photo) ; en développement, `REQUIRE_VERIFIED_MAIL=1` active la même règle.

## Restaurateurs : preuve de propriété

Un compte restaurateur se rattache à un resto en fournissant le **SIRET** et le **nom de l'entreprise**. Le SIRET est comparé à la base officielle Sirene (API publique « Recherche d'entreprises », sans clé) : existence, établissement ouvert, activité de restauration, adresse, nom. Il peut ensuite prouver qu'il contrôle un contact du restaurant avec un **code** envoyé par e-mail (ou SMS), puis un admin valide la demande.

Un autre restaurateur peut signaler une **usurpation** : un admin saisit lui-même un contact fiable du restaurant, un code y est envoyé, et les deux parties sont invitées à le saisir avant que l'admin départage.

Les codes partent par e-mail (`SMTP_URL`, `MAIL_FROM`) ou SMS (`SMS_WEBHOOK_URL`), voir `backend/.env.example`. Sans configuration, les messages sont écrits dans la console du backend en développement, et refusés en production.

## Base de données

Les scripts de `init/` (`init.js` : collections, validateurs, index ; `seed.js` : cuisines, rangs, abonnements) sont lancés automatiquement par Mongo **uniquement à la première création** du dossier `data/`.
Ils sont idempotents : pour appliquer une évolution du schéma sur une base existante, sans rien perdre :

```
docker exec mongo mongosh -u <user> -p <mot_de_passe> --authenticationDatabase admin --file /docker-entrypoint-initdb.d/init.js
docker exec mongo mongosh -u <user> -p <mot_de_passe> --authenticationDatabase admin --file /docker-entrypoint-initdb.d/seed.js
```

## Remplir le catalogue

```
cd backend
npm run import:restos -- --dry   # compte sans rien enregistrer
npm run import:restos            # ajoute les nouveaux restos (relançable : d'une fiche existante, seule l'option pescétarienne peut être complétée)
```

Parti pris de l'appli : seuls les restos **halal** ou proposant une **option végétarienne** ou **pescétarienne** (du poisson, sans viande) sont publiés. Ils viennent d'OpenStreetMap (France) et de la base de lieux ci-dessous ; les adresses manquantes sont retrouvées par le service d'adresses de l'État. Ces fiches restent « à confirmer » tant que personne ne les a vérifiées.

Les pizzerias, italiens, indiens, libanais, marocains, crêperies, poke et bars à salades entrent même quand leur régime n'est pas renseigné, avec la mention « Option végé **probable** » (`vegan_likely`) : dans OpenStreetMap, 94 à 99 % de ceux qui ont une réponse disent oui. Les restos de poisson et de sushi entrent de la même façon, avec « Option pescétarienne **probable** » (`pescetarian_likely`). La mention disparaît dès que quelqu'un répond. Le **halal n'est jamais supposé**.

Pour rafraîchir le catalogue : `npm run import:places`, puis `npm run import:restos -- --fresh`.

### Restos repérés dans des vidéos

`npm run import:captions -- fichier.json` lit les descriptions des vidéos d'un compte qui fait connaître des adresses halal (avec son accord) et en tire le nom, l'adresse, le budget et le régime. Sans option, la liste s'affiche et rien n'est enregistré.

- `--save` publie les lignes sûres : adresse retrouvée au bon numéro, et « halal » écrit dans la description.
- `--queue` envoie les autres dans l'espace admin, onglet « Repérés ». Elles restent hors du site tant que l'équipe ne les a pas ajoutées.
- Une vidéo qui nomme un resto sans donner son adresse : si un seul lieu porte ce nom exact en Île-de-France, il est proposé dans « Repérés », jamais publié tout seul.
- `--all-halal` : le compte ne montre que du halal et c'est vérifié. Le halal n'est alors plus un motif de doute ; l'adresse, une fermeture possible et les classements de plusieurs lieux sans le mot « halal » le restent.
- `--since 2025` range aussi parmi elles les restos des vidéos plus anciennes.

Une exception (« sauf le wagyu », « ils servent aussi du porc ») est gardée et la fiche dit « Halal en partie », même si une autre vidéo l'avait publiée « halal ». Un resto dont la vidéo dit qu'il n'est pas halal est écarté. « Option veggie » et « sans alcool » sont repris quand ils sont écrits. Le compte est toujours cité, avec un lien vers sa vidéo ; son texte n'est jamais recopié.

Après une mise à jour du code de recherche : `npm run backfill:search`.

## Membres et journal

Chaque membre a une page publique (`/membres/<pseudo>`) : présentation, 4 restos préférés, avis, listes publiques. Son **journal** (un repas par ligne, plusieurs passages possibles) n'est vu par défaut que de ses **amis**, c'est-à-dire des membres qu'il suit et qui le suivent ; les personnes avec qui il a mangé ne sont montrées qu'à lui. Voir `services/members.js`.

## Groupes de graille

Un groupe réunit des amis pour décider où manger : sorties avec propositions et votes (oui 2 points, pourquoi pas 1, non -2, tirage au sort à égalité), et discussion. On y entre par un lien d'invitation, renouvelable, ou en étant ajouté par un ami. Tout y est privé ; un message signalé est montré à la modération.

Les nouveautés arrivent en direct par Server-Sent Events (`services/live.js`). Les connexions sont gardées en mémoire : avec plusieurs processus backend, il faudra un relais entre eux.

## Personnalisation et premium

Les choix possibles et ce qui est réservé au premium sont dans `backend/src/utils/style.js` et `frontend/src/utils/style.js` (mêmes noms des deux côtés). Un compte est premium quand son `role` est `premium` ; rien ne se vend encore. Quand un compte ne l'est plus, ses choix premium sont cachés, pas effacés. Le premium ne change jamais l'ordre des avis, le poids des notes ni les informations d'un resto.

Les thèmes de l'appli sont des variables CSS (fin de `frontend/src/index.css`). Un élément à fond jaune ou brun doit rejoindre la liste « Fonds jaunes ou bruns » pour rester lisible en mode sombre.

## Corrections de fiches

Tout membre peut proposer une correction ; la fiche ne change qu'une fois la correction acceptée, champ par champ. Elle est traitée par le restaurateur rattaché ou, à défaut (ou après 14 jours sans réponse), par la modération. Un changement de régime (halal / végé) est **toujours** décidé par la modération. Une fiche devenue ni halal ni végé n'est plus affichée.

## Recherche

`services/searchIntent.js` transforme une phrase (« pizza pas chère ouverte ce soir à Lyon ») en filtres, `services/vocabulary.js` connaît les mots du catalogue et sert à corriger les fautes de frappe. L'API renvoie ce qu'elle a compris (`understood`, `corrected`, `ignored`) et le site l'affiche.

## Base de lieux (préremplissage de « Ajouter un resto »)

La recherche d'un lieu interroge **deux sources en même temps**, puis fusionne les doublons :

1. **Une base locale** (`places`) importée depuis [Overture Maps](https://overturemaps.org/) — qui contient les données de Foursquare Open Source Places et de Meta : nom, adresse, GPS, téléphones, sites, réseaux sociaux, e-mails, catégories.
2. **OpenStreetMap** (Nominatim) : horaires, régimes, accessibilité, et ce qui manque à la base locale.

Remplir la base locale (une fois, puis de temps en temps pour la rafraîchir ; compter quelques minutes et quelques centaines de Mo téléchargés, aucun compte nécessaire) :

```
cd backend
npm run import:places                                      # France, Belgique, Suisse, Luxembourg
npm run import:places -- --countries FR                    # un seul pays
npm run import:places -- --bbox 2.34,48.85,2.37,48.87 --countries FR   # une petite zone, pour essayer
```

Sans cet import, la recherche fonctionne quand même avec OpenStreetMap seul. Les licences des données sont détaillées dans [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).