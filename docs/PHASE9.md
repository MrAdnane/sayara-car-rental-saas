# Phase 9 (bloc B) — États des lieux, paiements manuels, équipe, catégories, profils

Avant cette phase, une location pouvait démarrer et se clôturer sans
aucune trace du kilométrage ni du carburant, l'argent reçu à
l'agence n'était enregistré nulle part (`payment_status` restait
« non payé » pour toujours), un agent ne pouvait pas exister (la
table `agency_members` ne contenait que des propriétaires), les
catégories venaient uniquement du seed, et ni le client ni l'agence
ne pouvaient corriger leur profil. Le bloc B ajoute ces cinq
morceaux d'exploitation. **Aucun changement de schéma** : les tables
`inspections`, `payments`, `categories`, `agency_members` et
`agent_branches` existaient depuis la Phase 1, pas de `db:init` à
relancer, aucune nouvelle bibliothèque.

## Ce qui est ajouté

API (erreurs en français, isolation comme partout) :

| Méthode | Route | Rôle |
|---|---|---|
| PATCH | `/api/reservations/:id/statut` + `inspection` | départ/retour avec état des lieux **requis** |
| GET | `/api/reservations/:id/inspections` | client propriétaire ou membre de l'agence (lecture) |
| PUT | `/api/reservations/:id/inspections/:type` | agence : enregistrer/corriger |
| GET | `/api/reservations/:id/paiements` | client propriétaire ou membre de l'agence (lecture) |
| POST | `/api/reservations/:id/paiements` | agence : enregistrer un paiement manuel |
| GET/POST | `/api/agences/equipe` | **propriétaire uniquement** |
| PATCH/DELETE | `/api/agences/equipe/:userId` | **propriétaire uniquement** |
| GET | `/api/agences/categories` | tout membre (avec compteurs) |
| POST | `/api/agences/categories` | **propriétaire uniquement** |
| PATCH/DELETE | `/api/agences/categories/:id` | **propriétaire uniquement** |
| PATCH | `/api/auth/me` | tout compte connecté (nom, téléphone) |
| POST | `/api/auth/change-password` | tout compte connecté |
| PATCH | `/api/agences/moi` | **propriétaire uniquement** (nom, ville) |

Chaque réservation renvoyée par l'API (liste client, boîte de
réception agence, création, changement de statut) contient
maintenant aussi `inspections`, `payments`, `paid_total` et
`balance_due` : la carte affiche tout sans requête supplémentaire.

Écrans : dans la carte de réservation, « Démarrer la location » et
« Clôturer (retour) » ouvrent d'abord le formulaire d'état des lieux
(kilométrage, carburant, note) ; le résumé départ/retour et le bloc
paiement (statut, déjà payé, solde, liste) sont visibles par
l'agence et par le client, avec le formulaire d'enregistrement côté
agence uniquement. Nouvelles sections agence « Catégories »,
« Équipe » (propriétaire seulement) et « Profil de l'agence » ;
« Mon profil » côté client devient un vrai formulaire plus le
changement de mot de passe. FR/EN, thèmes clair et sombre, boutons
de 44 px minimum.

## La matrice de droits (la décision centrale)

Jusqu'ici, tout membre d'une agence pouvait tout faire dans son
agence — il n'y avait pas d'agents. Avec l'équipe, les droits se
séparent en deux :

- **L'agent exploite le quotidien** : flotte (véhicules, documents,
  entretiens), réservations (confirmer, refuser, démarrer,
  clôturer), états des lieux, paiements, planning, rapports,
  notifications — et il **lit** les paramètres, les succursales et
  les catégories.
- **Seul le propriétaire change l'agence elle-même** : paramètres,
  succursales, catégories, équipe, nom et ville de l'agence. C'est
  un resserrement par rapport à la Phase 7 (où tout membre pouvait
  écrire paramètres et succursales) : voir la note ajoutée dans
  `PHASE7.md`. Un agent qui tente une de ces écritures reçoit 403
  avec un message clair ; à l'écran, ces sections lui sont en
  lecture seule et la section Équipe ne lui est pas montrée du
  tout (pas de section morte).
- Le rôle de membre (`owner`/`agent`) vient de `agency_members`,
  relu en base à chaque requête par le middleware d'authentification
  (`req.user.member_role`) : une rétrogradation s'applique dès
  l'appel suivant, sans reconnexion.

## États des lieux (inspections)

- **Requis, pas optionnels** : démarrer une location sans
  kilométrage ni niveau de carburant n'a pas de sens métier (c'est
  la preuve en cas de litige). `PATCH .../statut` vers
  `in_progress` ou `completed` exige donc
  `inspection: { odometer_km, fuel_level, notes? }` dans la même
  requête, enregistré dans la **même transaction** que le
  changement de statut : jamais de location démarrée sans son état
  des lieux, jamais d'état des lieux orphelin. Sans inspection,
  400 en français et le statut ne bouge pas (le test de la Phase 4
  a été mis à jour délibérément dans ce sens, avec les mêmes
  garanties de transition).
- **Kilométrage retour ≥ départ** quand les deux sont connus,
  sinon 400 — et la transaction annule aussi le changement de
  statut : une clôture refusée laisse la location « en cours ».
- **Correction possible** par l'agence (`PUT .../inspections/:type`) :
  le départ se corrige pendant la location ou après, le retour
  seulement une fois la location terminée. La règle kilométrique
  vaut dans les deux sens (corriger le départ au-dessus du retour
  connu est refusé). Le client lit ses états des lieux mais ne peut
  pas écrire (403) ; une autre agence reçoit 404.
- **Le kilométrage du véhicule suit le retour** : si le relevé de
  retour est supérieur à `vehicles.mileage_km`, la fiche véhicule
  est relevée (jamais baissée). Le relevé de départ, lui, ne touche
  pas à la fiche : il peut être inférieur si la fiche n'était pas à
  jour, seul le retour fait foi pour la suite.

## Paiements manuels

- **Manuels, à l'agence, jamais en ligne** : espèces, virement ou
  carte à l'agence. L'écran le dit (« aucun paiement en ligne ») et
  aucun endpoint ne prétend le contraire.
- **Statuts payables** : `confirmed`, `in_progress`, `completed`.
  Une demande `pending` n'est pas encore acceptée (prendre l'argent
  forcerait des remboursements en cas de refus) ; les statuts
  fermés (`rejected`, annulées, `expired`, `no_show`) n'ont pas de
  politique de frais à facturer, donc pas de paiement non plus
  (409).
- **Solde** : `balance_due = total_price − somme des paiements`,
  calculé en centimes pour éviter les dérives de flottants. Le
  statut de paiement est recalculé dans la même transaction, avec
  la ligne de réservation verrouillée (`select ... for update`) :
  deux enregistrements simultanés ne peuvent pas dépasser le total.
  - `unpaid` : rien reçu ;
  - `deposit_paid` : **partiellement payé** (0 < reçu < total).
    Malgré son nom hérité du schéma, il n'a rien à voir avec la
    caution (`deposit`), qui est un autre argent, gardé à l'agence
    et jamais compté dans le prix de la location. L'écran affiche
    « Partiellement payé » / « Partially paid » ;
  - `paid` : total atteint.
- **Surpaiement refusé** en 409, avec le solde restant dans le
  message. Montant strictement positif, mode dans l'énumération,
  `paid_at` optionnel (défaut : maintenant), une date passée est
  acceptée (enregistrement tardif), une date future est refusée
  (400) — les jours sont des jours de Casablanca.
- **Pas de remboursements dans cette phase** : un remboursement
  suppose d'abord une politique de frais d'annulation (combien
  garder, dans quels cas). Sans elle, une ligne « refunded »
  rendrait le statut illisible (partiellement remboursé = ?).
  `payments.status` reste donc `paid` et aucune réservation ne
  devient `refunded` par cette API.
- Le client voit le statut, le déjà-payé, le solde et la liste de
  **ses** paiements, en lecture seule. Écriture client : 403.
  Autre agence ou autre client : 404.

## Équipe

- Un agent est un **compte client existant**, ajouté par e-mail.
  Pas d'e-mail d'invitation dans cette phase : la personne crée
  d'abord son compte client, le propriétaire l'ajoute ensuite, et
  l'écran le dit. L'ajout promeut `users.role` de `client` à
  `agent` et peut rattacher l'agent à des succursales
  (`agent_branches`, qui doivent appartenir à l'agence).
- Refus en français : e-mail inconnu (404), e-mail invalide (400),
  déjà membre de mon agence ou d'une autre (409), compte non client
  — super admin, propriétaire d'agence (409), succursale d'une
  autre agence (400).
- Le propriétaire remplace les succursales d'un agent
  (`PATCH .../equipe/:userId`) et retire un agent
  (`DELETE .../equipe/:userId`) : rattachements effacés, et si
  l'agent n'a plus aucune appartenance, son rôle redevient
  `client` — il peut de nouveau réserver comme client. Le
  propriétaire ne peut pas être retiré, ni se retirer soi-même
  (409). Un membre d'une autre agence répond 404.
- La liste de l'équipe est elle aussi réservée au propriétaire :
  un agent n'a pas besoin des e-mails et téléphones de ses
  collègues.

## Catégories

- CRUD par agence : création, renommage, suppression, nom unique
  dans l'agence insensible à la casse (409 ; le même nom dans une
  autre agence est autorisé), suppression refusée en 409 tant
  qu'un véhicule utilise la catégorie (compteur dans le message) —
  plutôt que de détacher silencieusement les véhicules via le
  `ON DELETE SET NULL` de la clé étrangère.
- Lecture pour tout membre, écriture propriétaire uniquement
  (même famille que paramètres et succursales : la structure du
  catalogue).
- **Flux vérifié** : la nouvelle catégorie apparaît immédiatement
  dans le sélecteur du formulaire véhicule (l'écran recharge la
  flotte après chaque changement, et `GET /api/agences/vehicules`
  renvoie les catégories de l'agence). Côté catalogue public, le
  filtre fonctionne **par nom** entre agences
  (`lower(c.name) = lower(...)`, options = noms distincts des
  véhicules publics) : une catégorie y apparaît dès qu'un véhicule
  publié et disponible l'utilise, et un renommage s'y reflète
  immédiatement puisque le nom est joint en direct. Aucun
  changement de ce côté, et un test le prouve de bout en bout.

## Profils

- **Client (tout compte connecté)** : nom et téléphone modifiables
  (`PATCH /api/auth/me`), téléphone marocain normalisé comme
  partout, `null` l'efface. L'e-mail n'est **pas** modifiable :
  c'est l'identifiant de connexion, le changer demanderait une
  vérification de la nouvelle adresse. Un `role` ou un `email`
  envoyé dans le corps est ignoré.
- **Mot de passe** (`POST /api/auth/change-password`) : actuel
  requis et vérifié par bcrypt, nouveau ≥ 8 caractères (même règle
  qu'à l'inscription), différent de l'actuel, confirmation à
  l'écran. Mauvais mot de passe actuel : 400 (la session, elle, est
  valide — ce n'est pas un 401). Le JWT reste valable après le
  changement (il ne contient que l'id) : les autres sessions ne
  sont pas révoquées, limite assumée du MVP et dite ici.
- **Agence** : le propriétaire modifie nom et ville
  (`PATCH /api/agences/moi`) ; le **slug ne change jamais** — c'est
  l'identifiant public stable (liens, catalogue), le nom affiché
  peut évoluer sans casser les adresses. Le catalogue affiche le
  nouveau nom immédiatement (joint en direct), prouvé par test.
  Après enregistrement, l'écran recharge le profil de session, donc
  l'en-tête de l'espace agence montre le nouveau nom sans
  reconnexion.

## Journal d'audit

`inspection.pickup_recorded` / `inspection.return_recorded` (et
`..._updated` pour les corrections), `payment.recorded`,
`team.member_added`, `team.branches_updated`,
`team.member_removed`, `category.created` / `category.updated` /
`category.deleted`, `agency.updated`, `profile.updated`,
`profile.password_changed` — dans la même transaction que l'action,
comme les phases précédentes.

## Ce qui n'est pas dans ce bloc

- Pas de remboursement (voir plus haut), pas de politique de frais
  d'annulation, pas de facture PDF.
- Pas d'invitation par e-mail pour les agents, pas de droits fins
  par succursale (un agent rattaché à une succursale voit quand
  même toute l'agence : le rattachement est informatif pour
  l'instant).
- Pas de photos d'état des lieux (pas de stockage de fichiers),
  pas de signature du client.
- Pas de changement d'e-mail, pas de révocation des sessions après
  changement de mot de passe.

## Tests

13 nouveaux tests API (agence fraîche dédiée : paiement refusé en
attente puis partiel/complet/surpaiement avec soldes exacts,
statuts fermés non payables, inspection requise au départ et au
retour avec règle kilométrique et kilométrage véhicule relevé,
ajout d'agent et ses refus, matrice de droits complète — agent
bloqué sur paramètres/succursales/catégories/équipe/profil agence
mais autorisé flotte/réservations/paiement/planning/rapports,
succursales d'agent, catégories avec protection de suppression et
filtre catalogue par nom, profil et mot de passe, renommage
d'agence avec slug stable, retrait d'agent avec rétrogradation,
journal d'audit, OpenAPI) et 18 tests unitaires frontend (argent
en centimes, statuts payables, validation des formulaires
inspection/paiement/équipe/catégorie/profil/mot de passe). Le test
départ/retour de la Phase 4 envoie maintenant les inspections
requises. Total : **102 unitaires + 74 API**.
