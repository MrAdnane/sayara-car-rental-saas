# Phase 3 expliquée simplement

> **Note (13/12/2026) — mécanisme remplacé, règles inchangées.** La
> disponibilité n'est plus une fonction RPC `SECURITY DEFINER` mais
> la route `GET /api/vehicules` de l'API Express, avec exactement les
> mêmes règles (tampon, entretien, documents expirés, agence
> suspendue, hold expiré). L'aperçu démonstration s'affiche quand
> l'API ne répond pas. Voir `docs/BACKEND.md`.


Objectif de cette phase : le catalogue public. Un visiteur sans
compte choisit ses dates et voit les véhicules réellement libres,
toutes agences partenaires confondues, avec le prix estimé et les
conditions de chaque agence. Les demandes de réservation elles-mêmes
arrivent en Phase 4 : cette phase ne crée aucune réservation.

## Pourquoi la disponibilité est une fonction RPC

Savoir si un véhicule est libre exige de regarder les réservations
et les blocages d'entretien. Or un visiteur anonyme ne doit **jamais**
lire ces tables : elles contiennent l'activité des clients.

La solution est une fonction PostgreSQL,
`search_available_vehicles(...)`, en `SECURITY DEFINER` : elle
s'exécute avec les droits de son propriétaire, fait les vérifications
à l'intérieur de la base, et ne renvoie que des champs publics —
marque, modèle, prix, caution, ville, conditions de location. Pas de
plaque d'immatriculation, pas de dates de réservation, pas de client.
Les visiteurs peuvent appeler la fonction, mais les tables restent
fermées : un test le vérifie.

Un véhicule n'apparaît que si tout est en ordre :

- publié, actif, agence approuvée ;
- assurance **et** contrôle technique en cours de validité jusqu'au
  jour du retour ;
- aucun entretien programmé sur la période ;
- aucune réservation active (en attente, confirmée, en cours) qui
  chevauche la période demandée.

## Le délai tampon (buffer)

Entre deux locations, une agence a besoin de temps : nettoyage,
plein, vérification. Chaque agence règle ce délai dans ses
paramètres (`buffer_minutes`, 120 minutes par défaut). La recherche
élargit chaque réservation existante de ce délai des deux côtés :
un véhicule rendu à 9 h avec un tampon de 2 h n'est proposé qu'à
partir de 11 h. C'est ce même tampon que la fonction de réservation
appliquera en Phase 4, donc ce que le catalogue montre est ce que
la réservation acceptera.

Autre détail : une demande en attente dont le délai de réponse a
expiré ne bloque plus le véhicule dans la recherche, même si le
nettoyage (`expire_reservation_holds()`) n'a pas encore tourné.

## Dates, prix estimé, filtres

- Le visiteur choisit un jour de départ et un jour de retour ; la
  prise et le retour se font à 9 h à l'agence. Par défaut : demain
  et trois jours plus tard.
- L'estimation affichée = jours × prix par jour. La caution est
  montrée à part, jamais mélangée au total : elle se remet à
  l'agence au départ. Options et kilomètres supplémentaires ne sont
  pas dans l'estimation, et la fiche le dit.
- Filtres : ville, catégorie, boîte, carburant, places minimum,
  prix maximum par jour, tri par prix. Tout est dans l'URL
  (`/vehicules?depart=…&retour=…&ville=Agadir`), donc un lien de
  recherche se partage tel quel.
- Période invalide (retour avant départ, passé, plus de 90 jours) :
  message clair en français côté interface, et la fonction SQL
  refuse aussi — l'interface n'est jamais la seule protection.

## Données de démonstration ou données réelles ?

Tant que Supabase n'est pas relié (`.env` vide), le catalogue
affiche un **aperçu démonstration** clairement étiqueté : les trois
agences fictives et leurs quinze véhicules, exactement comme dans
`seed.sql`, filtrés localement. Il n'y a aucune réservation derrière,
donc l'aperçu ne prétend pas montrer des disponibilités réelles.

Une fois Supabase configuré et les migrations + seed appliqués, la
même page appelle la fonction RPC et affiche les vraies
disponibilités. Le code qui décide est dans
`src/lib/catalogueApi.ts` ; la logique pure (dates, estimation,
filtres, tri, paramètres d'URL) est dans `src/lib/catalogue.ts`,
testée unitairement.

Les silhouettes de véhicules sont dessinées en SVG dans le projet
(citadine, berline, SUV, utilitaire) : pas de photos de stock, pas
d'images hotlinkées. Les vraies photos viendront des agences.

## Ce qui est testé

- `npm run test:db` : 35 tests SQL, dont 11 nouveaux pour cette
  phase — véhicule disponible retourné avec ses conditions,
  réservation confirmée qui cache le véhicule, tampon après retour,
  entretien, assurance expirée, agence suspendue, demande expirée
  qui ne bloque plus, visiteur anonyme qui cherche sans lire les
  réservations, filtres, période invalide refusée.
- `npm run test:unit` : 26 tests, dont 12 nouveaux sur les dates,
  l'estimation, le filtrage de démonstration, le tri, les
  silhouettes et les paramètres d'URL.

Limite honnête : toujours local. La fonction RPC n'a pas encore
tourné sur un vrai projet Supabase, et aucun navigateur n'a cliqué
le catalogue dans cet environnement.

## Phase 4

Les demandes de réservation de bout en bout : un client connecté
envoie une demande depuis la fiche véhicule, la base recalcule le
prix, applique le tampon et refuse les chevauchements, l'agence
valide ou refuse, le client suit le statut dans son espace.
