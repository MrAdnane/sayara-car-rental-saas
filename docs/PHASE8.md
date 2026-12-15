# Phase 8 (bloc A) — Planning, rapports et notifications de l'agence

Avant cette phase, une agence voyait ses réservations en liste et ses
alertes de flotte, mais pas sa semaine d'un coup d'œil, pas ses
chiffres, et rien ne lui signalait « un client part aujourd'hui » ou
« une demande attend depuis 5 heures ». Le bloc A de la Phase 8
ajoute ces trois écrans d'exploitation. **Aucun changement de
schéma** : pas de `db:init` à relancer, aucune table de notifications,
aucun e-mail envoyé. Tout est calculé à la lecture depuis les
réservations, les véhicules et les documents qui existent déjà.

## Ce qui est ajouté

API (`backend/src/routes/agenceOperations.js`, erreurs en français) :

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/api/agences/planning?from=AAAA-MM-JJ&to=AAAA-MM-JJ` | mes réservations sur la fenêtre + départs/retours d'aujourd'hui et des 7 prochains jours |
| GET | `/api/agences/rapports` | mes chiffres des 30 derniers / prochains jours |
| GET | `/api/notifications` | ce qui demande mon attention, selon mon rôle |

Écrans : trois nouvelles sections — « Notifications », « Planning »
et « Rapports » dans l'espace agence, « Notifications » dans l'espace
client — en français et en anglais, thèmes clair et sombre. Sur
téléphone, les 7 jours du planning s'empilent en liste (pas de
défilement horizontal).

## Décisions

- **Isolation, comme partout** : l'agence vient de l'appartenance en
  base (`req.user.agency_id`), jamais de l'URL. Un client qui appelle
  le planning ou les rapports reçoit **403**. Un test prouve que le
  planning, le rapport et les notifications de l'agence B ne
  contiennent rien de l'agence A.
- **Les jours sont des jours marocains** (`Africa/Casablanca`), pas
  ceux du serveur ni du navigateur. Les réservations sont stockées en
  `timestamptz` ; le SQL convertit avec `at time zone
  'Africa/Casablanca'` et l'écran range chaque réservation sur les
  jours locaux qu'elle couvre (un départ à 23 h 30 UTC en juin est
  déjà le lendemain à Casablanca, UTC+1 hors Ramadan). Un retour à
  exactement minuit local appartient à la veille.
- **Planning** : fenêtre de 31 jours maximum (400 au-delà, dates
  invalides ou fin avant début aussi en 400), semaine lundi→dimanche
  par défaut (aujourd'hui + 6 jours). On y voit les demandes en
  attente, confirmées, en cours et terminées — pas les refusées,
  annulées ou expirées, qui ne sont pas du planning. Les départs
  (en attente ou confirmés) et retours (confirmés ou en cours)
  d'aujourd'hui et des 7 prochains jours sont renvoyés à part, quelle
  que soit la semaine affichée.
- **Rapports, fenêtres définies une fois** :
  - demandes par statut : demandes **créées** ces 30 derniers jours
    (les 9 statuts, zéros compris) ;
  - revenu terminé : locations terminées avec un **retour** ces 30
    derniers jours, somme des `total_price` figés à la réservation ;
  - confirmé à venir : départs confirmés des 30 prochains jours,
    affiché **à part** — cet argent n'est pas encore gagné ;
  - taux d'occupation : jours-véhicule réservés (confirmées + en
    cours uniquement, les demandes en attente ne comptent pas)
    chevauchant les 30 prochains jours, divisés par véhicules
    publiés actifs × 30. Sans véhicule publié actif, le taux est
    `null` et l'écran le dit au lieu d'inventer un chiffre ;
  - véhicules les plus loués : locations terminées (retour sous 30
    jours), top 5, avec leur revenu ;
  - demandes en attente : nombre actuel et âge de la plus ancienne.
  Un test avec des réservations connues vérifie chaque chiffre au
  dirham près (revenu 900, occupation 5/60, etc.).
- **Notifications calculées, sans table ni état lu/non lu** : une
  notification existe exactement tant que le fait qui la crée est
  vrai ; elle disparaît quand on traite le fait. Aucun e-mail n'est
  envoyé et l'écran le dit.
  - Agence : départs **aujourd'hui** (confirmés), demandes en
    attente, documents expirés / manquants / expirant sous 30 jours
    (même horizon que les alertes de flotte de la Phase 5, compté en
    jours de Casablanca).
  - Client : confirmation ou refus des **7 derniers jours**, départ
    **demain**.
  - Super admin : nombre de demandes d'agence en attente de
    validation.
  Chaque notification mène à la section existante où elle se traite
  (planning, réservations reçues, flotte, mes réservations).
- **Demandes expirées d'abord** : comme les routes de réservation,
  ces endpoints expirent les demandes en attente dont le délai est
  passé avant de compter — le planning et les rapports ne montrent
  jamais une demande morte comme encore en attente.
- **Statistiques super admin vérifiées** : chaque valeur de
  `GET /api/admin/stats` est un agrégat réel calculé en SQL (aucune
  valeur fictive) ; un test compare maintenant chaque total à la
  table correspondante. Aucune correction n'a été nécessaire.

## Ce qui n'est pas dans ce bloc

- Pas d'e-mail, pas de notification push, pas d'état lu/non lu :
  les notifications vivent dans l'espace, comme les statuts.
- Pas d'export (CSV/PDF) des rapports, pas de graphique par mois :
  les barres sont de simples `div`, sans bibliothèque de graphiques.
- Pas de retour du jour en notification agence (les retours sont
  dans le planning) ; le reste de la Phase 8 viendra dans les blocs
  suivants.

## Tests

9 nouveaux tests API (trois agences isolées avec des réservations
connues : planning et fenêtre validée, 403 client, chiffres de
rapport exacts, non-fuite inter-agences, notifications agence /
client / super admin, totaux admin comparés aux tables, OpenAPI) et
13 tests unitaires frontend (jours de Casablanca aux frontières
UTC+1 et Ramadan, semaines lundi→dimanche, rangement multi-jours,
retour à minuit, formatage du taux et de l'âge). Total :
**84 unitaires + 61 API**.
