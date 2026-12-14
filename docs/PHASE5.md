# Phase 5 — Gestion de la flotte par l'agence

Ce document explique la gestion des véhicules, en langage simple.
Le code correspondant est dans `backend/src/routes/agenceVehicules.js`
(API) et `src/components/FleetManager.tsx` (écran agence).

## Ce que l'agence peut faire

Dans son espace, chaque agence voit **sa** flotte complète —
véhicules publiés ou non — avec plaque, prix, caution, kilométrage,
dates d'assurance et de contrôle technique, entretiens à venir et
nombre de réservations. Elle peut :

- **ajouter** un véhicule (marque, modèle, année, plaque, agence de
  rattachement, catégorie, boîte, carburant, places, kilométrage,
  prix par jour, caution, état, dates de documents) ;
- **modifier** un véhicule, y compris le publier ou le dépublier ;
- **supprimer** un véhicule qui n'a **aucune** réservation ;
- mettre à jour les **dates d'expiration** de l'assurance et du
  contrôle technique ;
- **bloquer des périodes d'entretien** (vidange, réparation…) avec
  motif et coût optionnel ;
- lire ses **alertes** en haut de son espace.

## Les décisions, et pourquoi

- **Un véhicule naît non publié** (sauf si le formulaire coche
  « Publier »). L'agence prépare sa fiche, puis la rend visible.
  Même publié, un véhicule n'apparaît dans le catalogue que si
  l'assurance **et** le contrôle technique couvrent les dates
  demandées : c'est la règle SQL du catalogue, inchangée.
- **La plaque est unique dans l'agence** (409 si doublon) et
  n'apparaît **jamais** dans le catalogue public. Elle n'est visible
  que dans l'espace de l'agence propriétaire.
- **Photo par URL uniquement.** Il n'y a pas encore de service
  d'envoi/stockage de fichiers : l'agence colle l'adresse d'une
  image déjà en ligne (http/https validé), ou laisse vide et le
  catalogue montre la silhouette dessinée. Si le lien meurt,
  l'écran retombe sur la silhouette au lieu d'afficher une image
  cassée.
- **Suppression protégée.** Un véhicule qui a déjà des réservations
  ne peut pas être supprimé (409) : l'historique doit rester
  lisible. Le bon geste est de le **dépublier**. Sans aucune
  réservation, la suppression est réelle (documents et entretiens
  partent avec).
- **Changer un prix ne réécrit pas le passé.** Les réservations
  existantes gardent leur prix et leur caution figés au moment de
  la réservation (garanti en base, testé). Seules les nouvelles
  demandes voient le nouveau prix.
- **Entretiens : pas de chevauchement.** Deux blocs qui se
  chevauchent sur le même véhicule sont refusés (409), et un bloc
  ne peut pas couvrir une réservation active : on annule d'abord la
  réservation, ou on choisit d'autres dates. Pendant un bloc, le
  véhicule disparaît du catalogue sur la période.
- **Alertes calculées, sans e-mail.** `GET /api/agences/alertes`
  liste, triés par gravité : document expiré, date manquante,
  document qui expire dans 30 jours ou moins, entretien proche,
  véhicule non publié. Aucun envoi n'existe encore ; l'agence les
  voit dans son espace.
- **Isolation comme les réservations.** L'agence vient toujours de
  l'appartenance en base, jamais du corps de la requête (un
  `agency_id` envoyé est ignoré). Le véhicule d'une autre agence
  répond **404** sur chaque action : l'API ne révèle pas qu'il
  existe. Une agence encore `pending` peut préparer sa flotte ;
  elle reste invisible du catalogue jusqu'à approbation.

## Base de données : la migration Phase 5

Deux colonnes sont ajoutées à `vehicles` : `mileage_km` (défaut 0)
et `photo_url` (nullable). Le fichier
`backend/db/phase5-migration.sql` est appliqué par
`npm run db:init` à **chaque** exécution : il ajoute les colonnes
si elles manquent et reconstruit la vue publique du catalogue.
Il est idempotent et ne supprime rien : comptes, agences,
véhicules et réservations existants sont conservés (vérifié sur
une base simulée « avant Phase 5 »). Sur une base existante, les
véhicules déjà présents gardent un kilométrage de 0 (« Non
renseigné » côté client) jusqu'à ce que l'agence le renseigne.

**Donc, pour mettre à jour : `npm run db:init` est nécessaire une
fois** (il applique la migration), et il est sûr à relancer.

## Ce qui n'est PAS inclus (volontairement)

- **Envoi de fichiers** : ni photos, ni scans de documents. Photo
  par URL, dates de documents seulement.
- **Documents clients** (permis, pièce d'identité) : pas encore.
- **Paiement en ligne et e-mails** : toujours pas ; paiement à
  l'agence, alertes dans l'application.
- **Planning visuel** (calendrier de flotte) : la liste des
  entretiens et des réservations suffit pour le portfolio.
- **Catégories et agences de rattachement** : on choisit parmi
  celles de son agence ; les créer/renommer n'est pas dans cette
  phase.
