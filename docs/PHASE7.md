# Phase 7 — Paramètres d'agence et succursales

Avant cette phase, les règles de chaque agence existaient déjà en base
(`agency_settings`) et pilotaient le catalogue et les réservations,
mais personne ne pouvait les voir ni les changer sans toucher au SQL.
Les succursales (`branches`) n'apparaissaient que dans les listes
déroulantes. La Phase 7 ajoute les écrans et les endpoints qui
manquaient. **Aucun changement de schéma** : pas de `db:init` à
relancer, aucune donnée touchée.

## Ce qui est ajouté

API (`backend/src/routes/agenceParametres.js`, erreurs en français) :

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/api/agences/parametres` | paramètres de **mon** agence |
| PATCH | `/api/agences/parametres` | modification partielle |
| GET | `/api/agences/succursales` | mes succursales + compteurs |
| POST | `/api/agences/succursales` | créer une succursale |
| PATCH | `/api/agences/succursales/:id` | modifier une de mes succursales |
| DELETE | `/api/agences/succursales/:id` | supprimer si inutilisée |

Écrans : deux nouvelles sections dans l'espace agence (« Succursales »
et « Paramètres » dans le menu latéral), en français et en anglais,
thèmes clair et sombre.

## Décisions

- **Isolation** : l'agence vient toujours de l'appartenance en base
  (`req.user.agency_id`), jamais du corps de la requête — un
  `agency_id` envoyé est ignoré. La succursale d'une autre agence
  répond **404** sur chaque verbe, comme les véhicules (Phase 5) :
  l'API ne révèle pas qu'elle existe. Un compte sans agence reçoit
  **403**.
- **Qui peut modifier** : tout membre de l'agence, propriétaire ou
  agent — le même modèle que la gestion de flotte. Il n'y a pas
  encore de gestion d'équipe pour distinguer les droits plus finement.
  *(Note Phase 9 : avec l'arrivée de l'équipe, ce point a été
  resserré — seul le propriétaire écrit les paramètres et les
  succursales, les agents les lisent et gardent l'exploitation
  quotidienne. Voir la matrice de droits dans `PHASE9.md`.)*
- **Effet immédiat, sans réécrire l'histoire** : les paramètres sont
  relus par le SQL du catalogue et de la réservation à chaque
  requête. Activer la confirmation automatique change le sort de la
  **prochaine** réservation ; les réservations existantes gardent
  leur prix, leur caution (snapshot) et leur statut. C'est prouvé
  par un test : réservation en attente, bascule du réglage,
  réservation suivante confirmée immédiatement, et délai tampon
  passé à 0 qui rend un véhicule de nouveau visible au catalogue.
- **Limites de bon sens** (plus strictes que les `check` de la base,
  validées côté API avec des types stricts — une chaîne `"24"` est
  refusée, pas convertie) :

  | Paramètre | Limites |
  |---|---|
  | Blocage en attente (`hold_expiry_hours`) | 1 à 168 h |
  | Délai entre locations (`buffer_minutes`) | 0 à 1440 min |
  | Âge minimum (`min_driver_age`) | 18 à 99 ans |
  | Ancienneté du permis (`min_license_years`) | 0 à 50 ans |
  | Km inclus / jour (`included_km_per_day`) | 0 à 2000 |
  | Km supplémentaire (`extra_km_price`) | 0 à 100 MAD |
  | Annulation gratuite (`cancellation_free_hours`) | 0 à 720 h |
  | Caution par défaut (`deposit_default`) | 0 à 100 000 MAD |

  Un PATCH sans aucun paramètre connu répond 400. Les champs
  inconnus sont ignorés, comme dans le formulaire véhicule.
- **Nom de succursale unique dans l'agence** (insensible à la casse) :
  doublon = 409 en français. Le même nom dans une **autre** agence
  est autorisé. Téléphone optionnel, format marocain normalisé
  (`0612345678` ou `+212612345678`), comme partout ailleurs.
- **Suppression protégée** : une succursale encore utilisée par un
  véhicule ou par **n'importe quelle réservation** (même annulée ou
  passée — l'historique doit rester lisible) ne peut pas être
  supprimée : 409 avec les compteurs, qui dit de réaffecter d'abord.
  Sans cette garde, les clés étrangères `ON DELETE SET NULL`
  auraient silencieusement détaché les véhicules et réservations.
  Les compteurs affichés : véhicules rattachés et réservations à
  venir (en attente, confirmées ou en cours, pas encore terminées).
- **Journal d'audit** : `settings.updated`, `branch.created`,
  `branch.updated`, `branch.deleted` sont écrits dans `audit_logs`,
  comme les actions de flotte et de réservation.
- **Nouvelle succursale visible tout de suite** : après création ou
  renommage, l'écran recharge la flotte, donc le sélecteur de
  succursale du formulaire véhicule est à jour sans recharger la page.

## Ce qui n'est pas dans cette phase

- Pas de gestion d'équipe (inviter des agents, les rattacher à des
  succursales) : la table `agent_branches` existe, l'écran viendra
  avec une vraie réflexion sur les droits. *(Fait en Phase 9.)*
- Pas de réglage de devise ou de langue d'agence : MAD et FR/EN
  d'interface suffisent pour le portfolio ; les colonnes existent
  déjà si le besoin devient réel.
- Pas de catégories modifiables *(fait en Phase 9)*, pas d'options
  tarifaires (conducteur supplémentaire, GPS…) : hors périmètre
  pour l'instant.

## Tests

8 nouveaux tests API (isolation, limites, bascule
confirmation/tampon avec effet réel, doublon de nom, 404
inter-agences, protection de suppression par véhicule et par
réservation, journal d'audit) et 7 tests unitaires frontend
(validation des formulaires, aller-retour paramètres → formulaire →
corps API). Total : **71 unitaires + 52 API**.
