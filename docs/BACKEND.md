# Le backend Sayara expliqué simplement

Objectif de ce document : pouvoir expliquer le backend en entretien,
avec tes propres mots. Stack : **Node + Express + PostgreSQL**, comme
dans ta formation et dans Vera, avec JWT et bcrypt.

## Pourquoi on a quitté Supabase

Supabase donnait l'auth, la sécurité par ligne (RLS) et les fonctions
SQL d'un coup : beaucoup de concepts nouveaux en même temps, difficiles
à expliquer. Avec Express, chaque règle est du code JavaScript que tu
as lu : une route, un middleware, une requête SQL paramétrée. Le
compromis assumé : l'isolation entre agences n'est plus garantie par
la base, elle est dans le code de l'API — donc elle est couverte par
des tests explicites (voir plus bas).

Ce qui n'a **pas** changé : le schéma PostgreSQL, la contrainte
d'exclusion anti-chevauchement, le trigger de prix côté serveur, le
seed des 3 agences, tout le frontend et le design Sayara.

## Le trajet d'une requête

Exemple : `GET /api/agences/moi` avec le token d'un propriétaire.

1. `backend/src/server.js` démarre Express après avoir vérifié que
   `DATABASE_URL` et `JWT_SECRET` existent dans `backend/.env`.
2. `backend/src/app.js` assemble l'application : CORS (seule
   l'origine du frontend est autorisée), JSON limité à 100 ko
   (900 ko pour la seule route d'envoi de photo, voir v1.1), les
   limites de débit, les routes, Swagger, puis le gestionnaire
   d'erreurs central.
3. Le middleware `requireAuth` (`backend/src/middleware/auth.js`)
   vérifie la signature du JWT, puis **recharge l'utilisateur, son
   rôle et son agence depuis la base**. Le token ne contient que
   l'id : un rôle ou un `agency_id` envoyé par le navigateur n'est
   jamais cru.
4. La route (`backend/src/routes/agences.js`) fait ses requêtes SQL
   paramétrées (`$1`, `$2`… jamais de concaténation) avec l'agence
   prise dans `req.user.agency_id`.
5. En cas d'erreur, `ApiError` porte un statut HTTP et un message en
   français affichable ; toute autre erreur devient un 500 générique,
   les détails restent dans les logs du serveur.

`createApp({ db, jwtSecret, ... })` reçoit ses dépendances au lieu de
lire l'environnement : c'est ce qui permet aux tests de lancer la
vraie API contre un PostgreSQL en mémoire (PGlite) avec la même
forme `query(text, params)` que le pool `pg`.

## Authentification

- **Inscription** : le mot de passe est haché avec bcrypt (jamais
  stocké en clair), le rôle est toujours `client` — un `role` envoyé
  dans le corps de la requête est ignoré, un test le prouve.
- **Connexion** : comparaison bcrypt, puis un JWT signé avec
  `JWT_SECRET`, valable 7 jours, contenant seulement l'id utilisateur.
- **Frontend** : le token est gardé dans `localStorage` et envoyé en
  `Authorization: Bearer ...`. Déconnexion = oublier le token.
- Pas de confirmation d'e-mail dans cette stack : l'inscription
  connecte directement. C'est un choix assumé du MVP portfolio.

## Isolation entre agences (le point critique)

Sans RLS, chaque requête doit porter son périmètre. Les règles :

1. L'agence d'un utilisateur vient de `agency_members` en base, via
   le middleware — jamais du corps de la requête ni de l'URL.
2. `GET /api/agences/moi` ne lit que cette agence-là et ses compteurs.
3. Les routes `/api/admin/*` exigent le rôle `super_admin`
   (`requireRole`), relu en base à chaque requête : un propriétaire
   d'agence qui appelle l'admin reçoit 403, même pour suspendre une
   agence concurrente. Testé.
4. Une demande d'agence naît `pending` ; seul le super admin change
   le statut, et l'approbation promeut le propriétaire en
   `agency_owner` dans la même transaction.
5. Le catalogue public ne sélectionne que des champs publics : pas
   de plaque, pas de client, pas de dates de réservation.

## Pourquoi PostgreSQL est resté

La règle la plus dure du métier — deux réservations actives ne
peuvent pas se chevaucher sur le même véhicule — est garantie par une
**contrainte d'exclusion** dans PostgreSQL, pas par un contrôle dans
le code qui laisserait une fenêtre entre « vérifier » et « insérer ».
Même logique pour les prix : un trigger recalcule le total depuis le
véhicule, donc un prix inventé par le client est écrasé. Le code
Express décide *qui* peut faire quoi ; la base garantit *les règles
d'argent et de dates* même si le code a un bug.

## Les endpoints

Table vérifiée route par route contre `backend/src/routes/*.js`,
`backend/src/app.js` et `backend/src/openapi.js` lors de la
Phase 11 (v1.1.0) : chaque route montée y figure, et chaque chemin
OpenAPI (44) correspond à une route réelle. Les routes marquées
429 sont limitées en débit (voir la section v1.1).

| Méthode | Route | Qui | Rôle |
|---|---|---|---|
| GET | `/api/health` | public | état de l'API |
| POST | `/api/auth/register` | public | créer un compte client (429 : 5/heure par IP) |
| POST | `/api/auth/login` | public | se connecter, reçoit un JWT (429 : 10/15 min par IP+e-mail, 30/15 min par IP) |
| GET | `/api/auth/me` | connecté | profil + agence éventuelle |
| PATCH | `/api/auth/me` | connecté | modifier mon nom/téléphone (e-mail non modifiable) |
| POST | `/api/auth/change-password` | connecté | changer mon mot de passe (actuel requis) |
| GET | `/api/vehicules` | public | recherche de disponibilité par dates et filtres |
| GET | `/api/vehicules/:id` | public | fiche véhicule + disponibilité |
| POST | `/api/agences/demande` | connecté | demander une agence (née `pending`) |
| GET | `/api/agences/moi` | membre d'agence | mon agence et ses compteurs |
| PATCH | `/api/agences/moi` | propriétaire | nom/ville de mon agence (slug inchangé) |
| GET | `/api/admin/stats` | super admin | totaux agrégés uniquement |
| GET | `/api/admin/agences` | super admin | toutes les agences |
| PATCH | `/api/admin/agences/:id/statut` | super admin | approuver / suspendre |
| POST | `/api/reservations` | client | demander une réservation (429 : 20/heure par client) |
| GET | `/api/reservations/moi` | client | mes réservations |
| GET | `/api/agences/reservations` | membre d'agence | réservations reçues |
| PATCH | `/api/reservations/:id/statut` | client ou agence | transitions strictes ; inspection requise au départ et au retour |
| GET | `/api/reservations/:id/inspections` | client propriétaire ou agence | états des lieux (lecture) |
| PUT | `/api/reservations/:id/inspections/:type` | membre d'agence | enregistrer/corriger un état des lieux |
| GET | `/api/reservations/:id/paiements` | client propriétaire ou agence | paiements manuels + solde (lecture) |
| POST | `/api/reservations/:id/paiements` | membre d'agence | enregistrer un paiement manuel (jamais en ligne) |
| GET | `/api/agences/vehicules` | membre d'agence | ma flotte complète + agences/catégories |
| POST | `/api/agences/vehicules` | membre d'agence | ajouter un véhicule (né non publié) |
| PATCH | `/api/agences/vehicules/:id` | membre d'agence | modifier / publier mon véhicule |
| DELETE | `/api/agences/vehicules/:id` | membre d'agence | supprimer si aucune réservation |
| PUT | `/api/agences/vehicules/:id/documents` | membre d'agence | dates assurance / contrôle technique |
| GET/POST | `/api/agences/vehicules/:id/maintenance` | membre d'agence | entretiens à venir / bloquer une période |
| DELETE | `/api/agences/vehicules/:id/maintenance/:blockId` | membre d'agence | retirer un bloc d'entretien |
| GET | `/api/agences/vehicules/:id/photos` | membre d'agence | galerie photos de mon véhicule |
| POST | `/api/agences/vehicules/:id/photos` | membre d'agence | envoyer une photo (data URI, corps 900 ko, max 8, ≤ 600 Ko stockée) |
| POST | `/api/agences/vehicules/:id/photos/:photoId/primary` | membre d'agence | photo principale (recopiée dans `photo_url`) |
| PUT | `/api/agences/vehicules/:id/photos/order` | membre d'agence | réordonner la galerie |
| DELETE | `/api/agences/vehicules/:id/photos/:photoId` | membre d'agence | supprimer une photo (repli si principale) |
| GET/POST | `/api/agences/vehicules/:id/historique-entretien` | membre d'agence | historique d'entretien / enregistrer un travail fait |
| PATCH/DELETE | `/api/agences/vehicules/:id/historique-entretien/:recordId` | membre d'agence | corriger / supprimer un enregistrement |
| GET | `/api/agences/clients` | membre d'agence | mes clients (dérivés de mes réservations, recherche `q`) |
| GET | `/api/agences/clients/:clientId` | membre d'agence | fiche client + ses réservations chez moi |
| GET | `/api/reservations/:id/document` | client propriétaire ou agence | données facture/contrat imprimable (super admin : 404) |
| GET | `/api/agences/alertes` | membre d'agence | alertes calculées de ma flotte (documents + échéances d'entretien) |
| GET | `/api/agences/parametres` | membre d'agence | paramètres de mon agence |
| PATCH | `/api/agences/parametres` | propriétaire | modifier mes paramètres (partiel) |
| GET | `/api/agences/planning` | membre d'agence | planning (fenêtre ≤ 31 jours) + départs/retours aujourd'hui et 7 jours |
| GET | `/api/agences/rapports` | membre d'agence | rapports 30 jours calculés |
| GET | `/api/notifications` | connecté | notifications calculées selon le rôle |
| GET | `/api/agences/succursales` | membre d'agence | mes succursales + compteurs |
| POST | `/api/agences/succursales` | propriétaire | créer une succursale |
| PATCH | `/api/agences/succursales/:id` | propriétaire | modifier ma succursale |
| DELETE | `/api/agences/succursales/:id` | propriétaire | supprimer si inutilisée (409 sinon) |
| GET/POST | `/api/agences/equipe` | propriétaire | équipe / ajouter un agent par e-mail |
| PATCH/DELETE | `/api/agences/equipe/:userId` | propriétaire | succursales d'un agent / retirer un agent |
| GET | `/api/agences/categories` | membre d'agence | mes catégories + compteurs |
| POST | `/api/agences/categories` | propriétaire | créer une catégorie |
| PATCH/DELETE | `/api/agences/categories/:id` | propriétaire | renommer / supprimer si inutilisée |
| GET | `/api/docs` | public | documentation Swagger |
| GET | `/api/openapi.json` | public | document OpenAPI |

La disponibilité (`GET /api/vehicules`) applique en SQL : véhicule
publié et actif, agence approuvée, assurance et contrôle technique
couvrant le jour du retour, aucun entretien sur la période, aucune
réservation active qui chevauche la période élargie du délai tampon
de l'agence (`buffer_minutes`). Une demande en attente expirée ne
bloque plus.

## Ce qui est testé

`npm run test:api` lance la vraie API contre PGlite avec le vrai
schéma et le vrai seed : inscription (rôle du corps ignoré, doublon
refusé), connexion, catalogue (15 véhicules, filtres, dates
invalides), disponibilité (réservation confirmée, tampon, entretien,
document expiré, hold expiré, contrainte d'exclusion, prix serveur),
onboarding d'agence, isolation entre agences (403 sur l'admin,
compteurs de sa seule agence), approbation super admin avec
promotion, suspension qui cache l'agence du catalogue.

En v1.1 s'ajoutent : la galerie photos complète (envoi, principale
recopiée dans `photo_url`, ordre, suppression avec repli, refus des
faux types par magic bytes, limites 8 photos / 600 Ko), l'historique
d'entretien et ses échéances (seuils km/date, kilométrage qui ne
recule pas), les fiches clients (agrégats de ma seule agence,
recherche littérale, 404 croisé), le document imprimable (deux
parties seulement, super admin 404), les limites de débit (429 en
français + `Retry-After`) et la migration v1.1 rejouée sans perte
sur une base existante.

Limite honnête : PGlite n'est pas un PostgreSQL hébergé. La
connexion réelle Neon, `npm run db:init` et le parcours navigateur
(catalogue, connexion, réservations) ont été vérifiés par Adnane
en local aux Phases 3–4 ; chaque nouvelle phase reste à retester
chez lui avant d'être dite confirmée.


## Réservations (Phase 4)

`POST /api/reservations` revérifie la disponibilité côté serveur
(documents, maintenance, chevauchement + marge de préparation),
dérive l'agence et le client de la base et du jeton — jamais du
corps de la requête — et laisse le déclencheur SQL calculer prix et
caution. La contrainte d'exclusion PostgreSQL reste le dernier
rempart contre la double réservation (409). Les transitions de
statut sont une table stricte par rôle ; la réservation d'autrui
répond 404. Détails et cycle de vie : [PHASE4.md](PHASE4.md).
Aucun changement de schéma n'a été nécessaire pour cette phase :
`npm run db:init` reste sûr et sans perte sur une base existante
(il ne réapplique le schéma que sur une base vide, puis le seed
idempotent).

## Gestion de flotte (Phase 5)

`backend/src/routes/agenceVehicules.js` applique les mêmes règles
d'isolation que les réservations : l'agence vient de l'appartenance
en base, un `agency_id` du corps est ignoré, et le véhicule d'une
autre agence répond 404 sur chaque verbe. La plaque est unique dans
l'agence (index en base, 409 en français) et ne sort jamais dans le
catalogue public. La photo était alors une URL validée http/https
— l'envoi de fichier est arrivé en v1.1 (section ci-dessous) —
avec repli sur la silhouette côté écran. Un
véhicule avec des réservations ne peut pas être supprimé (409 :
dépublier). Les blocs d'entretien ne se chevauchent pas et ne
couvrent pas une réservation active. Les alertes
(`GET /api/agences/alertes`) sont calculées à la lecture : document
expiré / manquant / expirant sous 30 jours, entretien proche,
véhicule non publié. Détails : [PHASE5.md](PHASE5.md).

Schéma : deux colonnes ajoutées à `vehicles` (`mileage_km`,
`photo_url`) par `backend/db/phase5-migration.sql`, appliquée par
`npm run db:init` à chaque exécution. Idempotente, elle ne supprime
rien et conserve comptes et réservations existants ; il faut donc
lancer `db:init` une fois après la mise à jour Phase 5.

## Paramètres et succursales (Phase 7)

`backend/src/routes/agenceParametres.js` expose les règles qui
pilotaient déjà le catalogue et les réservations
(`agency_settings` : confirmation automatique, durée de blocage,
délai tampon, âge/permis minimum, km inclus, annulation gratuite,
caution par défaut) et la gestion des succursales. L'agence vient de
l'appartenance en base, un `agency_id` du corps est ignoré, la
succursale d'une autre agence répond 404, un compte sans agence
reçoit 403. (À la Phase 7 tout membre pouvait modifier ; depuis la
Phase 9, seul le propriétaire écrit — voir la matrice de droits
ci-dessous.) Les limites sont validées côté
API avec des types stricts (une chaîne `"24"` est refusée). Les
changements s'appliquent aux **nouvelles** réservations — les
existantes gardent leur snapshot — et un test prouve que basculer
`auto_confirm` change le sort de la réservation suivante. Le nom de
succursale est unique dans l'agence (409, insensible à la casse) ;
la suppression est refusée (409 avec compteurs) tant qu'un véhicule
ou une réservation référence la succursale, pour ne jamais orpheliner
silencieusement via les `ON DELETE SET NULL`. Aucun changement de
schéma, pas de `db:init` à relancer. Détails : [PHASE7.md](PHASE7.md).

## Exploitation agence (Phase 8, bloc A)

`backend/src/routes/agenceOperations.js` ajoute le planning, les
rapports et les notifications, sans aucun changement de schéma.
Même isolation que partout : l'agence vient de l'appartenance en
base, un client reçoit 403 sur le planning et les rapports. Les
jours sont des jours **Africa/Casablanca** (`at time zone` en SQL),
pas ceux du serveur. Le planning sert une fenêtre validée de 31
jours maximum plus les départs/retours d'aujourd'hui et des 7
prochains jours. Les rapports définissent leurs fenêtres une fois :
demandes créées et revenu des locations terminées sur 30 jours,
montant confirmé à venir affiché à part (pas encore gagné),
occupation = jours-véhicule confirmés/en cours sur véhicules
publiés actifs × 30 (taux `null` sans véhicule publié actif).
Les notifications sont **calculées à la lecture, sans table et
sans e-mail** : départs du jour, demandes en attente et documents
à risque pour l'agence ; confirmation/refus des 7 derniers jours
et départ demain pour le client ; demandes d'agence en attente
pour le super admin, dont chaque statistique est un agrégat SQL
réel comparé aux tables par un test. Détails : [PHASE8.md](PHASE8.md).

## Exploitation location, équipe, catégories, profils (Phase 9, bloc B)

Trois fichiers : `reservationOperations.js` (états des lieux et
paiements manuels, monté sur `/api/reservations`), `agenceGestion.js`
(équipe, catégories, profil d'agence, monté sur `/api/agences`), et
les transitions de `reservations.js` qui exigent maintenant
l'inspection au départ et au retour. Aucun changement de schéma.

**Matrice de droits** : l'agent exploite le quotidien (flotte,
réservations, inspections, paiements, planning, rapports,
notifications, lecture des paramètres/succursales/catégories) ;
seul le propriétaire change l'agence elle-même (paramètres,
succursales, catégories, équipe, nom/ville). Le rôle de membre est
relu en base à chaque requête (`member_role`), donc une
rétrogradation s'applique immédiatement.

**États des lieux** : kilométrage + carburant requis dans la même
requête et la même transaction que le démarrage/la clôture ;
kilométrage retour ≥ départ sinon 400 sans changer le statut ;
correction par l'agence ensuite ; le kilométrage du véhicule suit
le relevé de retour s'il est supérieur. Client en lecture seule
(403 en écriture), autre agence 404.

**Paiements manuels** : argent reçu à l'agence (espèces, virement,
carte sur place), jamais en ligne. Réservations confirmées, en
cours ou terminées uniquement. Solde = total − reçu, en centimes,
ligne verrouillée pendant l'enregistrement, surpaiement refusé en
409. `deposit_paid` signifie « partiellement payé » et n'a rien à
voir avec la caution. Pas de remboursements sans politique de
frais d'annulation.

**Équipe** : un agent est un compte client existant ajouté par
e-mail (promotion `client → agent`, rattachement aux succursales),
retrait avec rétrogradation en `client`. Liste et écritures
réservées au propriétaire.

**Catégories et profils** : catégories par agence (nom unique
insensible à la casse, suppression protégée si un véhicule
l'utilise ; le filtre catalogue public fonctionne par nom entre
agences). Nom/téléphone du client et mot de passe (actuel vérifié
par bcrypt) modifiables ; e-mail non modifiable ; nom/ville de
l'agence par le propriétaire, slug stable. Détails :
[PHASE9.md](PHASE9.md).

## Photos, entretien, clients, document, limites de débit (Phase 11, v1.1)

Cinq ajouts, une migration (`backend/db/v11-migration.sql`, appliquée
par `npm run db:init`, idempotente, sans suppression — à lancer une
fois sur une base existante). Détails métier : [PHASE11.md](PHASE11.md).

**Photos du seed** : les 15 véhicules portent une vraie photo du
même modèle/génération (Wikimedia Commons, `public/cars/*.webp`,
crédits dans [PHOTO-CREDITS.md](PHOTO-CREDITS.md)), servie en même
origine. La migration ne remplit `photo_url` que là où il est vide
et seulement pour les UUID du seed : une photo d'agence n'est
jamais écrasée.

**Galerie envoyée** (`agenceVehicules.js`, `utils/photos.js`) :
max 8 photos par véhicule, 600 Ko maximum stockée chacune, en data
URI dans `vehicle_photos.storage_path`. Le navigateur redimensionne
sur canvas (1600 px max) avant l'envoi ; le serveur revérifie le
type par magic bytes (JPEG/PNG/WebP, HEIC refusé) — le type déclaré
ne suffit pas. La photo principale est recopiée dans
`vehicles.photo_url` : le catalogue ne transporte que la
principale, la galerie complète seulement sur la fiche véhicule.
Supprimer la principale promeut la suivante ; supprimer la dernière
efface `photo_url` (silhouette). Seule cette route accepte un corps
JSON de 900 ko, monté avant le parseur global de 100 ko dans
`app.js`. Compromis assumé : data URIs en base plutôt qu'un stockage
objet externe — simple et gratuit à cette échelle, borné par les
limites ; la production réelle passerait à un stockage objet + CDN
avec seulement des URLs en base.

**Historique d'entretien** (`maintenanceRecords.js`,
`utils/maintenance.js`, table `maintenance_records`) : travaux
passés (vidange, freins, pneus…) avec prochaine échéance en km
et/ou date. Distinct des blocs `maintenance_blocks` (indisponibilité
future) : un enregistrement ne cache jamais le véhicule. Seul le
plus récent de chaque type peut être dû ; en retard si le
kilométrage ou la date (Africa/Casablanca) a dépassé l'échéance,
bientôt dû à 1 000 km / 30 jours. Alimente les alertes flotte et
les notifications. Le kilométrage du véhicule ne recule jamais.

**Fiches clients** (`agenceClients.js`) : aucune table dédiée,
dérivées à la lecture des réservations de mon agence — c'est la
garantie d'isolation (un client sans réservation chez moi = 404).
Pas d'activation/désactivation de compte : le compte client
appartient à la plateforme, pas à une agence.

**Document imprimable** (`reservationDocument.js`) :
`GET /api/reservations/:id/document` pour le client propriétaire ou
l'agence propriétaire ; tout autre, super admin inclus, reçoit 404.
La plaque y figure (jamais dans le catalogue public) parce qu'un
contrat identifie le véhicule exact, et seulement pour les deux
parties. Prix/caution = snapshot de la réservation ; conditions =
paramètres actuels de l'agence, étiquetés
`current_agency_settings` dans la réponse et dits sur la page.
Aucune mention TVA/TTC inventée, montants en MAD.

**Limites de débit** (`utils/rateLimit.js`, montées dans `app.js`) :
connexion 10/15 min par IP+e-mail plus 30/15 min par IP,
inscription 5/heure par IP, création de réservation 20/heure par
client connecté. Réponse 429 en français avec `Retry-After` et
en-têtes `RateLimit-*`. Fenêtre fixe, compteurs en mémoire :
sur Vercel la limite est par instance serverless et repart à zéro
au démarrage à froid — documenté, pas caché ; une limite globale
demanderait un stockage partagé (Redis/base), hors périmètre.

## Déploiement serverless (Phase 6, préparé)

En production, la même application Express tourne dans une fonction
serverless Vercel : `api/index.js` (racine du repo) construit l'app
avec `createApp`, un pool `pg` réduit (`max: 2`, la chaîne de
connexion Neon **poolée** fait le vrai multiplexage) et les
variables d'environnement du projet Vercel (`DATABASE_URL`,
`JWT_SECRET` frais et différent du local, `CLIENT_URL`). Le
frontend compilé et l'API partagent le même domaine : le build de
production appelle `/api/*` en même origine, sans `VITE_API_URL`.
Le CORS autorise toujours l'origine propre de l'API (les navigateurs
envoient `Origin` même en même origine sur les POST) plus
`CLIENT_URL` pour le développement local séparé (5173 → 4000).
La page `/api/docs` charge l'interface Swagger depuis un CDN épinglé
au lieu de `swagger-ui-express`, dont les fichiers statiques ne sont
pas embarqués de façon fiable dans un bundle serverless ;
`/api/openapi.json` reste servi par l'API. Les dépendances runtime
de l'API existent donc aussi dans le `package.json` racine (Vercel
installe la racine pour la fonction), aux mêmes versions que
`backend/package.json`. Guide complet : [DEPLOYMENT.md](DEPLOYMENT.md).
Rien n'est encore déployé au moment où ces lignes sont écrites
(v1.1.0, Phase 11 : le code est final ; restent le `db:init` une
fois contre Neon, le push et le déploiement).
