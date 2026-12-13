# Phase 2 expliquée simplement

> **Note (13/12/2026) — remplacé.** L'authentification décrite ici
> (Supabase Auth, trigger de profil, confirmation d'e-mail, RPCs,
> clé `service_role`) n'existe plus. L'auth est maintenant JWT +
> bcrypt dans l'API Express, sans confirmation d'e-mail, et les
> comptes démo sont créés par `backend/scripts/create-demo-users.js`.
> Les rôles, les espaces et le parcours d'adhésion d'agence, eux,
> n'ont pas changé. Voir `docs/BACKEND.md`.


Objectif de cette phase : l'authentification, les rôles et la coquille
d'interface, avant le catalogue et les réservations. Ce document sert à
pouvoir expliquer chaque choix en entretien, avec tes propres mots.

## Le flux d'authentification

1. **Inscription** (`/inscription`) : nom, e-mail, mot de passe,
   téléphone optionnel. Le frontend envoie le nom et le téléphone en
   « metadata » à Supabase Auth.
2. **Trigger base de données** : dès que Supabase crée l'utilisateur,
   `handle_new_user()` crée la ligne correspondante dans `profiles`
   avec le rôle `client`. Le rôle n'est **jamais** lu depuis les
   metadata, parce que les metadata sont contrôlées par la personne
   qui s'inscrit : sinon n'importe qui pourrait s'inscrire en
   `super_admin`. Un test le prouve.
3. **Connexion** (`/connexion`) : Supabase vérifie l'e-mail et le mot
   de passe et donne une session. Le frontend écoute les changements
   de session (`onAuthStateChange`), charge le profil et l'éventuelle
   appartenance à une agence, puis redirige selon le rôle.
4. **Déconnexion** : la session est fermée côté Supabase et l'état
   local est vidé.

Si la confirmation d'e-mail est activée dans Supabase (réglage par
défaut), l'inscription ne donne pas de session tout de suite : l'app
affiche « Vérifiez votre e-mail » au lieu de prétendre que tout est
prêt. C'est un réglage du projet Supabase, pas du code.

Si le profil est introuvable (par exemple un utilisateur créé avant
l'application du trigger), l'app essaie de créer le profil client
autorisé par RLS, et sinon affiche un écran d'erreur clair avec
« Réessayer » — jamais un écran blanc.

## Les rôles et leurs espaces

| Rôle | Espace | Ce qu'il voit en Phase 2 |
|---|---|---|
| `client` | `/espace-client` | son profil, le formulaire « Devenir agence partenaire » ou le statut de sa demande |
| `agency_owner` / `agent` | `/espace-agence` | son agence, son statut, ses vrais compteurs (véhicules, réservations, demandes en attente) |
| `super_admin` | `/admin` | les totaux agrégés de la plateforme et la liste des agences à approuver/suspendre |

Point important à dire en entretien : **cacher une page dans le
frontend n'est pas de la sécurité**. Les routes protégées servent au
confort de navigation ; la vraie protection est RLS dans PostgreSQL,
qui filtre chaque requête selon l'utilisateur connecté. Même en
contournant l'interface, une agence ne peut pas lire les données
d'une autre — les 24 tests SQL le vérifient.

## Devenir agence partenaire

Un client connecté remplit nom, ville et téléphone. Le frontend
appelle la fonction SQL `request_agency()` qui crée en **une seule
transaction** : l'agence en statut `pending`, l'appartenance
« propriétaire », une première branche avec le téléphone, et les
réglages par défaut. Si une étape échoue, rien n'est créé à moitié.
Une deuxième demande du même utilisateur est refusée (une agence par
utilisateur dans ce MVP).

L'agence ne peut pas s'approuver elle-même : seul le super admin
appelle `set_agency_status()`, qui vérifie son rôle, change le statut
et, en cas d'approbation, promeut le propriétaire en `agency_owner`
dans la même transaction. Suspendre une agence la retire
immédiatement du catalogue public.

## Sans Supabase, l'app ne plante pas

Tant que `.env` ne contient pas `VITE_SUPABASE_URL` et
`VITE_SUPABASE_ANON_KEY`, la page d'accueil s'affiche avec un avis de
configuration, et les pages de connexion affichent les étapes à
suivre. Seule la clé publique `anon` va dans le frontend : elle
identifie le projet, et c'est RLS qui décide qui voit quoi.

## Le script de comptes démo, en sécurité

`scripts/create-demo-users.mjs` crée le client démo, les propriétaires
des agences seedées de Casablanca et Agadir, et le super admin, via
l'API Admin de Supabase Auth. Règles de sécurité :

- La clé `service_role` et les mots de passe démo viennent
  **uniquement des variables d'environnement du terminal** : aucun
  secret dans le repo, aucun mot de passe affiché.
- La clé `service_role` contourne RLS : jamais dans le frontend,
  jamais préfixée `VITE_`, jamais partagée en capture d'écran.
- `--dry-run` affiche le plan (e-mails et rôles) sans rien créer.
- Relancer le script met à jour les comptes existants au lieu de
  créer des doublons.

## Ce qui est testé, et comment

- `npm run test:db` : 24 tests SQL sur PGlite — les 17 tests
  d'isolation de la Phase 1, plus 7 nouveaux : création du profil par
  le trigger (rôle metadata ignoré), refus anonyme, demande d'agence
  née `pending` avec propriétaire/branche/réglages, deuxième demande
  refusée, auto-approbation refusée, approbation super admin avec
  promotion du propriétaire, suspension qui cache l'agence.
- `npm run test:unit` : 14 tests Vitest sur la logique pure du
  frontend (rôle → page d'accueil, validation des formulaires,
  messages d'erreur en français).
- `npm run build` : vérification TypeScript complète + build Vite.

Limite honnête : tout ceci est local. La connexion réelle, la
confirmation d'e-mail et l'exécution des migrations dans le SQL
Editor de Supabase restent à vérifier une fois le projet créé
(étapes exactes dans le README).

## Phase 3

Catalogue public : recherche par ville et dates parmi les véhicules
des agences approuvées, fiches véhicules avec prix détaillés. Ensuite
les réservations de bout en bout (Phase 4), puis le tableau de bord
agence complet (Phase 5).
