# Phase 1 expliquée simplement

> **Note (13/12/2026) — partiellement remplacé.** Le schéma, la
> contrainte d'exclusion, le trigger de prix et le seed décrits ici
> sont toujours d'actualité (voir `backend/db/schema.sql`). En
> revanche, Row Level Security, les vues protégées et les tests SQL
> ont été remplacés par l'API Express : l'isolation entre agences est
> maintenant dans le code de l'API, testée par les tests API.
> Voir `docs/BACKEND.md`.


Objectif de cette phase : la base de données et la sécurité, avant
toute interface. Ce document sert à pouvoir expliquer chaque choix en
entretien, avec tes propres mots.

## Le modèle multi-tenant

Plusieurs agences utilisent la même plateforme et la même base de
données. Chaque ligne métier (véhicule, réservation, paiement…) porte
un `agency_id` : c'est l'étiquette qui dit « cette ligne appartient à
cette agence ». Les clients, eux, n'appartiennent à aucune agence :
un seul compte client peut réserver chez toutes les agences, et c'est
la réservation qui relie client + agence + véhicule.

## Pourquoi Row Level Security (RLS)

Sans RLS, la sécurité dépend du code de l'application : un bug dans une
requête et une agence voit les données d'une autre. Avec RLS, les
règles vivent dans PostgreSQL : chaque requête est filtrée par la base
elle-même, même si le frontend envoie une mauvaise requête. Exemple de
règle : « un membre d'agence ne lit que les véhicules de son agence ».
Les fonctions d'aide (`is_agency_member`, `is_super_admin`…) sont en
`SECURITY DEFINER` pour lire les tables d'appartenance sans déclencher
RLS en boucle infinie.

Le visiteur anonyme n'a accès à aucune table : seulement à deux vues
publiques (`public_vehicles`, `public_agencies`) qui ne contiennent
que des champs publics — pas de plaque d'immatriculation, pas de
données client. Le super admin voit des totaux (`platform_stats`),
jamais les documents privés des clients ni le détail des réservations.

## Pourquoi une contrainte d'exclusion

Le risque classique : deux clients réservent la même voiture aux mêmes
dates en même temps. Un contrôle dans le code (« vérifier puis
insérer ») laisse une fenêtre entre la vérification et l'insertion.
La contrainte d'exclusion PostgreSQL interdit physiquement deux
réservations actives qui se chevauchent pour le même véhicule, même à
la même milliseconde. C'est la base qui garantit la règle, pas
l'application. Elle utilise l'extension `btree_gist` pour combiner
égalité sur le véhicule et chevauchement sur la période.

## Pourquoi le statut « réservé » n'est pas stocké

Un véhicule a un statut administratif (`active`, `maintenance`,
`out_of_service`) saisi par l'agence. Mais « réservé » ou « en
location » dépend des dates : si on le stockait, il deviendrait faux
dès qu'une réservation change. On le calcule donc depuis les
réservations. Même logique pour les prix : ils sont figés dans la
réservation au moment de la réservation (`daily_price_snapshot`),
pour qu'un changement de prix du véhicule ne réécrive pas l'historique.

## Les autres protections

- **Prix calculés côté serveur** : un trigger écrase tout prix envoyé
  par le client et calcule le total depuis le véhicule. Envoyer
  `total_price = 1` ne sert à rien, un test le prouve.
- **Expiration des demandes** : une réservation `pending` bloque le
  véhicule temporairement, puis `expire_reservation_holds()` la passe
  en `expired` après le délai de l'agence (24 h par défaut).
- **Anti-escalade** : un utilisateur ne peut pas changer son propre
  rôle, une agence ne peut pas s'approuver elle-même, un client ne
  peut pas approuver son propre permis. Triggers + tests.
- **Documents expirés** : assurance ou contrôle technique expiré =
  véhicule invisible dans le catalogue et non réservable.

## Ce qui est testé, et comment

`npm test` lance la vraie migration, le seed (deux fois, pour prouver
qu'il est ré-exécutable) et 17 tests d'isolation sur PGlite, un vrai
PostgreSQL compilé en WebAssembly. Les tests simulent 5 utilisateurs
(2 clients, 2 propriétaires d'agence, 1 super admin) et vérifient
chaque frontière : lecture/écriture entre agences, client contre
client, visiteur anonyme, chevauchement, hold expiré, agence
suspendue, escalade de privilèges.

Limite honnête : PGlite n'est pas Supabase. L'authentification, le
Storage et l'exécution dans le SQL Editor de Supabase restent à
vérifier une fois sur un vrai projet.

## Limites assumées de la Phase 1

- Le délai tampon entre deux locations (`buffer_minutes`) est stocké
  dans les réglages mais pas encore appliqué : ce sera le rôle de la
  fonction de réservation en Phase 4.
- La recherche de disponibilité par dates arrive avec le catalogue.
- N'importe quel utilisateur connecté peut demander la création d'une
  agence (elle naît `pending`) ; la limitation anti-spam viendra avec
  l'onboarding en Phase 2.

## Phase 2

Authentification Supabase, comptes de démonstration (client,
propriétaire A, propriétaire B, super admin), connexion/inscription
et coquille d'interface selon le rôle. Ensuite seulement le catalogue
public, puis les réservations de bout en bout.
