# Phase 11 — photos réelles, galerie, historique d'entretien, clients, document imprimable, limites de débit (v1.1.0)

La v1.0.0 (Phase 10) était complète mais avait un défaut visible :
les véhicules n'avaient pas de vraies photos, juste des silhouettes
ou une URL collée à la main. Cette phase corrige ça et ajoute les
fonctions qu'une vraie agence demande ensuite : l'historique
d'entretien avec alertes de vidange, la liste de ses clients, un
document imprimable (facture / contrat), et une protection contre
les abus sur la connexion, l'inscription et les réservations.

Aucune nouvelle bibliothèque. Une seule migration de base,
idempotente, à appliquer une fois avec `npm run db:init` (voir
plus bas). Le code est en **v1.1.0** ; le push, le déploiement et
la vérification en direct restent à faire, comme pour la v1.0.0.

Note : le cahier des charges v4 (`cahier-des-charges-sayara-v4`)
date d'avant cette phase ; il ne décrit donc pas les fonctions
v1.1 ci-dessous. Ce document-ci fait foi pour la v1.1.

## 1. De vraies photos pour les 15 véhicules de démonstration

Chaque véhicule du seed affiche maintenant une vraie photographie
du même modèle et de la même génération (Dacia Logan III, Clio V
restylée, Duster III, Golf VIII…), prise sur **Wikimedia Commons**
et servie depuis notre propre domaine : les fichiers vivent dans
`public/cars/*.webp` (15 fichiers, environ 1200×750 px, de 87 à
190 Ko chacun), aucun lien externe, aucun hotlink.

- Le seed pointe `photo_url` vers le chemin local
  (`/cars/dacia-logan.webp`, etc.).
- Les crédits sont complets dans
  [PHOTO-CREDITS.md](PHOTO-CREDITS.md) : source, auteur et licence
  (CC BY-SA 4.0 pour la plupart, CC BY 4.0, CC BY-SA 2.0 et CC0
  pour les autres) pour chacune des 15 photos, avec la génération
  exacte photographiée. Un lien « Crédits photos » est dans le pied
  de page et sur la fiche véhicule.
- Honnêteté : ce sont des photos d'illustration du modèle, pas la
  voiture (fictive) de l'agence — la fiche véhicule le dit. La
  finition ou un détail de restylage peut différer ; le tableau des
  crédits le précise image par image au lieu de prétendre un match
  parfait.
- La migration ne remplit la photo que si `photo_url` est encore
  vide ou nul, et seulement pour les 15 UUID du seed : une photo
  qu'une agence a mise elle-même (URL ou envoi) n'est jamais
  écrasée. Relancer la migration ne change rien.

## 2. Galerie photos envoyée par l'agence

Dans la gestion de flotte, chaque véhicule a une galerie : l'agence
envoie ses propres photos depuis son ordinateur ou son téléphone.

- **Maximum 8 photos par véhicule**, chacune **600 Ko maximum une
  fois stockée**. Le navigateur redimensionne l'image sur un canvas
  (1600 px maximum, qualité WebP/JPEG par paliers) jusqu'à ce
  qu'elle tienne dans la limite — l'agence n'a rien à compresser
  elle-même.
- Formats acceptés : **JPEG, PNG, WebP**. Le serveur vérifie les
  « magic bytes » du fichier : le type déclaré doit correspondre au
  contenu réel, un fichier renommé est refusé. Les photos **HEIC**
  (iPhone) sont refusées avec un message clair : le navigateur ne
  sait pas les décoder de façon fiable, il faut les convertir ou
  régler l'iPhone sur « Le plus compatible ».
- Une photo est **principale** : c'est elle qui s'affiche dans le
  catalogue. Elle est recopiée (« mirror ») dans
  `vehicles.photo_url`, donc la liste du catalogue ne transporte
  jamais toute la galerie — seulement la photo principale. La
  galerie complète n'est envoyée que sur la fiche véhicule.
- L'agence peut changer la photo principale, réordonner la galerie
  (l'ordre d'affichage ne déplace pas la principale), et supprimer
  une photo : si c'est la principale, la suivante dans l'ordre
  prend sa place ; si c'est la dernière, `photo_url` est effacé et
  le catalogue retombe sur la silhouette dessinée. La photo par URL
  (http/https) de la Phase 5 et la silhouette restent possibles.
- Côté serveur, seule cette route accepte un corps JSON plus grand
  (**900 ko**, pour la data URI) ; toutes les autres routes restent
  limitées à **100 ko**.

**Le compromis assumé** : les photos envoyées sont stockées en base
PostgreSQL, en data URI dans la table `vehicle_photos`. Il n'y a
aucun service de stockage externe dans ce périmètre portfolio :
c'est simple, gratuit et ça marche partout, mais la base grossit
avec les photos et chaque affichage transporte l'image en base64
(+33 % environ). Les limites strictes (8 × 600 Ko) contiennent le
problème. En production réelle, la migration serait : envoyer les
fichiers vers un stockage objet (S3, Cloudinary, Vercel Blob…),
garder seulement l'URL en base, et servir les images par CDN. La
structure (`vehicle_photos` avec une ligne par photo) est déjà la
bonne forme pour cette migration ; seul le contenu de
`storage_path` changerait, d'une data URI vers une URL.

## 3. Historique d'entretien et alertes de vidange

Nouvelle table `maintenance_records` : les travaux **déjà faits**
sur chaque véhicule — vidange, freins, pneus, batterie,
suspension, moteur, autre — avec date, kilométrage au moment des
travaux, prestataire, coût, note, et la **prochaine échéance** en
kilomètres et/ou en date.

- À ne pas confondre avec les blocs d'entretien de la Phase 5
  (`maintenance_blocks`) : un bloc est une période **future** où le
  véhicule est indisponible et disparaît du catalogue ; un
  enregistrement d'historique est un travail **passé**, il ne cache
  jamais le véhicule, il alimente seulement les alertes.
- Règle d'échéance (un seul endroit, testée) : seul
  l'enregistrement le plus récent de chaque type peut être dû — une
  vieille vidange remplacée par une nouvelle ne doit pas continuer
  à alerter. En retard quand le kilométrage du véhicule a dépassé
  `next_due_km` ou que la date (jour Africa/Casablanca) a dépassé
  `next_due_date` ; bientôt dû à 1 000 km ou 30 jours de
  l'échéance. Exactement à l'échéance = « bientôt », en retard
  seulement une fois dépassée.
- Ces échéances apparaissent dans le panneau d'alertes de la flotte
  et dans les notifications de l'agence, à côté des alertes de
  documents.
- Le kilométrage du véhicule ne recule jamais : enregistrer un
  entretien à un kilométrage supérieur fait avancer
  `vehicles.mileage_km`, jamais l'inverse (même règle que le
  relevé de retour en Phase 9). Un entretien dans le futur est
  refusé : l'historique ne contient que des travaux effectués.
- Isolation habituelle : l'historique du véhicule d'une autre
  agence répond 404 sur chaque verbe.

## 4. Mes clients (fiches clients de l'agence)

Nouvelle section « Mes clients » dans l'espace agence : qui a loué
chez **mon** agence, avec recherche (nom, e-mail, téléphone) et une
fiche détail listant ses réservations chez moi.

- Il n'y a **pas** de table `agency_clients` : la fiche est calculée
  à la lecture depuis les réservations de mon agence. C'est la
  garantie d'isolation : compteurs, total dépensé (locations
  terminées chez moi) et liste sont calculés avec
  `agency_id = mon agence` dans chaque requête. Un client qui a
  aussi loué ailleurs ne montre que ce qu'il a fait chez moi ; un
  client sans réservation chez moi répond 404 même si son compte
  existe.
- Volontairement absent : activer/désactiver un compte client. Le
  compte client appartient à la plateforme (un compte, toutes les
  agences) ; une agence ne peut pas éteindre le client d'une autre.
  L'interface le dit honnêtement au lieu d'afficher un bouton mort.

## 5. Document imprimable (facture / contrat)

Chaque réservation a un document imprimable
(`/reservations/:id/document` côté site,
`GET /api/reservations/:id/document` côté API) : parties, véhicule,
dates, succursales de départ/retour avec adresses, prix, options,
caution, paiements et solde, conditions de location. Bouton
Imprimer → la feuille de style d'impression met le document en noir
sur blanc quel que soit le thème de l'écran, cache l'en-tête, le
pied de page et les barres d'outils, marges de page propres.

- Accès : le client propriétaire de la réservation ou un membre de
  l'agence propriétaire. Tous les autres reçoivent 404, **y compris
  le super admin** : l'administration de la plateforme voit des
  totaux, jamais les documents privés des clients.
- La **plaque d'immatriculation** figure sur le document, et
  seulement là : le catalogue public ne la montre jamais, mais un
  contrat doit identifier le véhicule exact remis au client, qui la
  voit de toute façon sur la voiture au départ. Elle n'est envoyée
  qu'aux deux parties de la réservation.
- Honnêteté des chiffres : prix et caution sont le snapshot du
  moment de la réservation. Les conditions (âge minimum, permis,
  km inclus, annulation) sont les paramètres **actuels** de
  l'agence — ils ne sont pas figés par réservation — et le document
  le dit explicitement. Aucune mention de TVA ou de TTC n'est
  inventée : les montants sont simplement en MAD. Ce n'est pas un
  PDF généré côté serveur et ce n'est pas un document à valeur
  légale revendiquée : c'est une page propre à imprimer ou à
  enregistrer en PDF depuis le navigateur.

## 6. Limites de débit (protection anti-abus)

Trois points d'entrée sensibles sont limités, avec un message 429
en français (« Trop de tentatives… Réessayez dans X minutes. »),
un en-tête `Retry-After` et les en-têtes `RateLimit-*` :

| Route | Limite | Clé |
|---|---|---|
| `POST /api/auth/login` | 10 / 15 min | IP + e-mail (deviner le mot de passe d'un compte) |
| `POST /api/auth/login` | 30 / 15 min | IP seule (essayer beaucoup de comptes) |
| `POST /api/auth/register` | 5 / heure | IP |
| `POST /api/reservations` | 20 / heure | client connecté (pas l'IP : un bureau partagé n'est pas puni) |

**Limite honnête** : les compteurs vivent en mémoire, dans le
processus. Sur Vercel, chaque instance serverless a sa propre
mémoire : la limite effective est par instance, pas globale, et
les compteurs repartent à zéro au démarrage à froid. Ça ralentit
déjà le brute-force naïf depuis une source ; une limite globale
demanderait un stockage partagé (Redis, base de données), hors
périmètre portfolio. C'est documenté dans le code
(`backend/src/utils/rateLimit.js`) plutôt que caché.

## Ce qui reste volontairement dehors, et pourquoi

- **E-mail / SMS** : pas de fournisseur. Les notifications restent
  calculées dans l'application, à la lecture. Envoyer demanderait
  un fournisseur, une réputation d'expéditeur et la gestion du
  consentement ; prétendre « envoyé » serait malhonnête.
- **Paiement en ligne** : l'éligibilité d'un commerçant marocain
  chez un fournisseur (Stripe et équivalents) et les politiques de
  remboursement/frais d'annulation sont des décisions d'entreprise
  et juridiques, pas un bout de code. L'argent reste reçu à
  l'agence et enregistré à la main ; la logique de solde est prête.
- **Envoi du permis / de la CNI** : des scans d'identité exigent un
  stockage **privé** avec contrôle d'accès et des obligations de
  protection des données. Jamais en data URI dans la base — ce qui
  est acceptable pour une photo de voiture ne l'est pas pour une
  pièce d'identité. Seules les dates d'expiration des documents du
  véhicule existent.
- **Double authentification (2FA)** : pas encore ; le mot de passe
  bcrypt + les limites de débit ci-dessus sont le niveau actuel,
  dit tel quel.
- **Google Maps / géolocalisation** : demanderait une clé API
  facturée et sa gestion ; les villes et succursales suffisent au
  périmètre.
- **Facturation SaaS / abonnements** : les agences sont approuvées
  à la main (demande → approbation du super admin). Facturer
  demanderait des formules, des factures et la même décision de
  paiement en ligne.
- **Fidélité / points** : pas de programme inventé sans règle
  métier réelle derrière.

## Migration : `db:init` une fois, sans perte

La v1.1 demande de lancer **`npm run db:init` une fois** contre la
base existante (Neon ou locale). Le script applique
`backend/db/v11-migration.sql` : contrainte `photo_url` assouplie
(URL http/https, chemin local `/cars/…` ou data URI), colonnes
`is_primary`/`created_at` et index « une seule principale par
véhicule » sur `vehicle_photos`, remplissage des photos du seed
uniquement là où `photo_url` est vide, et création de
`maintenance_records` si absente.

Idempotent et sans suppression : relancer ne change rien, comptes,
réservations, véhicules et photos personnalisées sont conservés.
Sur une base neuve, `schema.sql` contient déjà la forme finale et
la migration ne fait que confirmer. La simulation sur une base
existante (ancienne contrainte, photo personnalisée préservée,
double exécution) est couverte par les tests API.

Ordre au déploiement : lancer `db:init` contre Neon **avant** de
pousser/déployer le code v1.1, ou juste après — la migration est
compatible avec l'ancien code (elle assouplit, elle ne casse rien),
mais le nouveau code a besoin de `maintenance_records` et des
colonnes galerie. Le plus sûr : migration d'abord, push ensuite.
Détails dans [DEPLOYMENT.md](DEPLOYMENT.md).

## Porte qualité (résultats réels, 2026-12-15)

- **Tests** : `TZ=Africa/Casablanca npm test` — **125 tests
  unitaires frontend + 116 tests API, tous verts** (241 au total).
  Nouveaux en v1.1 : règles photo (types, magic bytes, limites),
  galerie complète contre la vraie API (envoi, principale, ordre,
  suppression avec repli, isolation), historique d'entretien et
  échéances (km/date, seuils, kilométrage qui ne recule pas),
  fiches clients (agrégats de ma seule agence, recherche, 404
  croisé), document imprimable (deux parties seulement, super admin
  404), limites de débit (429 français, `Retry-After`), migration
  v1.1 rejouée sans perte, couverture OpenAPI des nouveaux
  endpoints (44 chemins).
- **Build** : `npm run build` OK. Bundle principal 406,09 kB
  (gzip 123,46 kB), CSS 43,83 kB (gzip 8,85 kB), chunks par route
  (AgencyHome 85,29 kB, les autres ≤ 26 kB). Les 15 photos
  `public/cars/*.webp` sont copiées dans `dist/cars/`.
  `dist/` supprimé après vérification.
- **Greps** : aucun lorem ipsum, aucun `href="#"`, aucun texte
  d'interface français codé en dur dans les `.tsx` (parité i18n
  testée ; l'étiquette d'accessibilité de la carte d'itinéraire,
  restée en français, passe maintenant par le dictionnaire),
  scan secrets propre, `.env.example` placeholders seulement,
  aucun « 1.0.0 » restant hors documents historiques.
- **Preview** (`vite preview` + curl) : 200 sur `/`, `/vehicules`,
  `/vehicules/<id>`, `/connexion`, `/espace-agence`, route inconnue
  (fallback SPA → 404 React), et `/cars/dacia-logan.webp` en
  `image/webp` (126 614 octets).
- **Smoke serverless** (handler `api/index.js` importé avec un
  environnement factice) : `/api/health` 200, `/api/openapi.json`
  200 version **1.1.0** (44 chemins), `/api/docs` 200, route API
  inconnue 404 « Route introuvable. », POST même origine **pas**
  403 (il atteint la couche base, qui refuse la connexion factice —
  attendu sans vraie base), POST origine étrangère 403
  « Origine non autorisée. ».
- **Version 1.1.0 partout** : `package.json` racine et backend, les
  deux lockfiles, version OpenAPI.

## Ce qui n'est PAS vérifié (honnêtement)

- **Le rendu visuel** des nouveautés : pas de capture navigateur
  dans cet environnement. À contrôler localement : les photos du
  catalogue (cadrage), la galerie sur la fiche véhicule, l'envoi
  d'une photo depuis un téléphone (y compris le refus HEIC), le
  panneau d'alertes vidange, « Mes clients », et l'aperçu avant
  impression du document en thème sombre et clair.
- **Ta base Neon et ton navigateur** : les tests tournent contre
  PGlite en mémoire, pas contre ta base de développement. Le
  `db:init` réel contre Neon reste ton étape.
- **Le déploiement** : toujours rien en ligne. L'ordre reste :
  confirmer la rotation du mot de passe Neon, `db:init` une fois
  contre Neon, pousser le code v1.1 (vérifier `git status` : pas de
  `.env`, pas de `node_modules`, pas de `dist`), variables Vercel
  (voir [DEPLOYMENT.md](DEPLOYMENT.md)), déployer, vérifier
  `/api/health`, le vrai catalogue avec photos et un envoi de photo
  en direct, nettoyer les données de test, rendre `og:image`
  absolue. Aucun lien live n'est revendiqué avant ça.
