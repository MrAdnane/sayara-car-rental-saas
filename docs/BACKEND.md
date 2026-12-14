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
   l'origine du frontend est autorisée), JSON limité à 100 ko, les
   routes, Swagger, puis le gestionnaire d'erreurs central.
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

| Méthode | Route | Qui | Rôle |
|---|---|---|---|
| GET | `/api/health` | public | état de l'API |
| POST | `/api/auth/register` | public | créer un compte client |
| POST | `/api/auth/login` | public | se connecter, reçoit un JWT |
| GET | `/api/auth/me` | connecté | profil + agence éventuelle |
| GET | `/api/vehicules` | public | recherche de disponibilité par dates et filtres |
| GET | `/api/vehicules/:id` | public | fiche véhicule + disponibilité |
| POST | `/api/agences/demande` | connecté | demander une agence (née `pending`) |
| GET | `/api/agences/moi` | membre d'agence | mon agence et ses compteurs |
| GET | `/api/admin/stats` | super admin | totaux agrégés uniquement |
| GET | `/api/admin/agences` | super admin | toutes les agences |
| PATCH | `/api/admin/agences/:id/statut` | super admin | approuver / suspendre |
| POST | `/api/reservations` | client | demander une réservation |
| GET | `/api/reservations/moi` | client | mes réservations |
| GET | `/api/agences/reservations` | membre d'agence | réservations reçues |
| PATCH | `/api/reservations/:id/statut` | client ou agence | transitions strictes |
| GET | `/api/agences/vehicules` | membre d'agence | ma flotte complète + agences/catégories |
| POST | `/api/agences/vehicules` | membre d'agence | ajouter un véhicule (né non publié) |
| PATCH | `/api/agences/vehicules/:id` | membre d'agence | modifier / publier mon véhicule |
| DELETE | `/api/agences/vehicules/:id` | membre d'agence | supprimer si aucune réservation |
| PUT | `/api/agences/vehicules/:id/documents` | membre d'agence | dates assurance / contrôle technique |
| GET/POST | `/api/agences/vehicules/:id/maintenance` | membre d'agence | entretiens à venir / bloquer une période |
| DELETE | `/api/agences/vehicules/:id/maintenance/:blockId` | membre d'agence | retirer un bloc d'entretien |
| GET | `/api/agences/alertes` | membre d'agence | alertes calculées de ma flotte |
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
catalogue public. La photo est une URL validée http/https — pas
d'envoi de fichier — avec repli sur la silhouette côté écran. Un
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
Rien n'est encore déployé au moment où ces lignes sont écrites.
