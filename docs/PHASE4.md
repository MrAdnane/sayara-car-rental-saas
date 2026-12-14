# Phase 4 — Réservations

Ce document explique le cycle de vie d'une réservation Sayara, en
langage simple. Le code correspondant est dans
`backend/src/routes/reservations.js` (API) et
`src/lib/reservations.ts` (règles d'affichage).

## Le parcours

1. Le client choisit un véhicule et des dates dans le catalogue.
2. Il envoie sa demande depuis la fiche du véhicule (compte client
   obligatoire ; la connexion ramène sur la fiche, dates conservées).
3. L'API revérifie tout côté serveur : véhicule publié, agence
   approuvée, assurance et contrôle technique en cours de validité,
   pas de maintenance, pas de réservation qui chevauche (avec la
   marge de préparation `buffer_minutes` de l'agence). Le prix et la
   caution sont calculés par la base de données — jamais envoyés par
   le navigateur.
4. Selon l'agence, la demande naît **confirmée** (confirmation
   automatique) ou **en attente** (validation manuelle par l'agence).
5. Le jour du départ, l'agence démarre la location ; au retour, elle
   la clôture. Le paiement et la caution se font à l'agence.

## Cycle de vie des statuts

```text
                    ┌──► rejected (refus agence)
                    │
  pending ──────────┼──► confirmed ──► in_progress ──► completed
     │  │           │        │  │
     │  │           │        │  └──► cancelled_agency
     │  │           │        └─────► cancelled_client
     │  │           └──────────────► cancelled_agency
     │  └──────────────────────────► cancelled_client
     └─────────────────────────────► expired (délai dépassé)
```

- `pending` : demande envoyée, véhicule bloqué pendant le délai de
  réponse de l'agence.
- `confirmed` : l'agence accepte (ou confirmation automatique).
- `in_progress` : le client a pris le véhicule. L'agence peut
  démarrer la location **au plus tôt 12 heures avant l'heure de
  départ prévue** (récupération le matin même, pas plusieurs jours
  avant).
- `completed` : véhicule rendu, location clôturée.
- `rejected` : l'agence refuse la demande ; le véhicule est libéré.
- `cancelled_client` / `cancelled_agency` : annulation par le client
  ou par l'agence ; le véhicule est libéré.
- `expired` : l'agence n'a pas répondu dans son délai ; la demande
  expire et le véhicule est libéré automatiquement.

Toute autre transition est refusée par l'API (409), et une action
réservée à l'autre rôle est refusée (403). La réservation d'un autre
client ou d'une autre agence est invisible : l'API répond 404, comme
si elle n'existait pas.

## Confirmation automatique ou manuelle

Chaque agence choisit dans ses réglages (`auto_confirm`) :

- **Automatique** (ex. Sahara Drive) : si le véhicule est libre, la
  réservation est confirmée immédiatement.
- **Manuelle** (ex. Casa Wheels, Medina Rent Cars) : la demande
  reste `pending` jusqu'à la réponse de l'agence. Le véhicule est
  bloqué pendant `hold_expiry_hours` (24 h ou 12 h selon l'agence).
  Sans réponse avant l'échéance, la demande passe `expired` et le
  véhicule redevient réservable. L'expiration est appliquée à chaque
  lecture/écriture de réservations (`expire_reservation_holds()` en
  base) : pas de tâche planifiée à maintenir.

## Annulation et délai gratuit

Le client peut annuler une demande `pending` ou `confirmed`.
L'annulation est **gratuite** jusqu'à `cancellation_free_hours` avant
le départ (48 h ou 72 h selon l'agence). Après ce délai, l'annulation
reste possible dans l'application, mais l'écran prévient que des
frais peuvent s'appliquer selon les conditions de l'agence — Sayara
ne prélève rien en ligne. La réponse de l'API indique toujours si
l'annulation est dans le délai gratuit (`cancellation`).

## Anti-double-réservation

Deux protections, dans cet ordre :

1. L'API vérifie la disponibilité avant d'insérer, marge de
   préparation incluse.
2. La base PostgreSQL refuse physiquement deux réservations actives
   qui se chevauchent sur le même véhicule (contrainte d'exclusion
   `no_overlapping_reservations`). Si deux clients réservent la même
   seconde, un seul passe ; l'autre reçoit :
   « Ce véhicule vient d'être réservé sur ces dates. » (409).

Chaque création et chaque changement de statut sont écrits dans
`audit_logs` (qui, quoi, quand).

## Ce qui n'est PAS inclus (volontairement)

- **Paiement en ligne** : aucun. Le statut de paiement reste
  `unpaid` ; le client paie à l'agence au départ.
- **E-mails / notifications** : aucun envoi. Le statut se suit dans
  l'espace client et la boîte de réception de l'agence.
- **Documents** : pas d'envoi de permis/pièce d'identité en ligne ;
  les originaux sont présentés à l'agence.
- **Gestion des véhicules par l'agence** : faite en Phase 5 (voir PHASE5.md).
