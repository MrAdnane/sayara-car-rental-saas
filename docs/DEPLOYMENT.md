# Déploiement Sayara sur Vercel (préparé en Phase 6, code final v1.1.0)

Objectif : un seul projet Vercel sert le site **et** l'API, sur le
même domaine, avec la base Neon que tu as déjà. Le développement
local ne change pas (`npm run dev` + `npm run dev:api`).

## Comment ça marche (à pouvoir expliquer en entretien)

- Le frontend React est compilé en fichiers statiques (`dist/`).
- `api/index.js` est une **fonction serverless** : Vercel l'appelle
  pour chaque requête `/api/*`. Elle réutilise exactement la même
  application Express que le local (`backend/src/app.js`) — seule la
  façon de démarrer change : pas de `app.listen()`, Vercel appelle
  le handler exporté.
- `vercel.json` dit à Vercel : construire avec `npm run build`,
  envoyer `/api/*` vers la fonction, et renvoyer `index.html` pour
  les autres routes (navigation React Router). Les fichiers
  statiques (logo, favicon, JS/CSS, et depuis la v1.1 les 15 photos
  `public/cars/*.webp` des véhicules du seed) sont servis avant les
  rewrites : rien à configurer pour les photos, elles partent avec
  le build. Les photos envoyées par les agences vivent en base
  (data URIs plafonnées), pas sur le disque de Vercel.
- Même domaine pour le site et l'API = pas d'adresse d'API à
  configurer dans le frontend, et pas de problème CORS. C'est pour
  ça qu'on ne met **pas** `VITE_API_URL` sur Vercel.
- Les dépendances de l'API (express, pg, bcryptjs, jsonwebtoken,
  cors) sont aussi dans le `package.json` racine, parce que Vercel
  installe les dépendances de la racine pour la fonction.
  `backend/package.json` reste pour le développement local. Les
  versions sont les mêmes des deux côtés : si tu mets à jour l'une,
  mets à jour l'autre.
- La page `/api/docs` charge l'interface Swagger depuis un CDN
  épinglé (le paquet `swagger-ui-express` sert des fichiers statiques
  depuis `node_modules`, ce qu'un bundle serverless n'embarque pas
  de façon fiable). Le document OpenAPI lui-même est servi par
  l'API : `/api/openapi.json` marche toujours.

## Étape 0 — migrer la base une fois, puis pousser le code

**D'abord la base (v1.1)** : le nouveau code a besoin de la
migration v1.1 (galerie photos, `maintenance_records`, photos du
seed). Elle est idempotente et ne supprime rien, et elle reste
compatible avec l'ancien code — donc l'ordre le plus sûr est :
**`db:init` contre Neon d'abord, push/déploiement ensuite**. (Si tu
déploies d'abord, lance `db:init` juste après : entre les deux, les
nouvelles routes photos/entretien répondront en erreur, le reste du
site continuera de marcher.) Depuis ton dossier à jour, avec ton
`backend/.env` pointant sur Neon :

```powershell
npm run db:init
```

Tu dois voir « migration v1.1 photos + historique entretien » et le
compte des agences/véhicules. Relancer le script est sans danger :
comptes, réservations et photos personnalisées sont conservés, les
photos du seed ne remplissent que les `photo_url` encore vides.

**Ensuite le code** : Vercel déploie depuis GitHub, donc tout le
code final (v1.1.0, Phases 1–11) doit être poussé avant. Vérifié
contre l'arbre réel : `api/index.js` existe, `vercel.json` réécrit
`/api` et `/api/*` vers la fonction puis tout le reste vers
`index.html` (fallback SPA), le build est `npm run build` vers
`dist/`, et `public/cars/` contient les 15 photos. Depuis le
dossier à jour (avec ton `backend/.env`
et le dossier `.git` repris de l'ancien dossier) :

```powershell
npm install
npm --prefix backend install
npm test
git status
```

**Stop-and-check** : dans `git status`, `backend/.env`,
`node_modules` et `dist` ne doivent **pas** apparaître. Si tout est
propre :

```powershell
git add .
git commit -m "Sayara v1.1.0 - real photos, gallery upload, maintenance history, clients, printable document, rate limiting (Phase 11)"
git push
```

## Étape 1 — créer le projet Vercel

1. Sur vercel.com, **Add New… → Project**, puis **Import** le repo
   `MrAdnane/sayara-car-rental-saas`.
2. **Project Name** : essaie `sayara-location` ou
   `sayara-car-rental` (le nom devient l'adresse
   `https://<nom>.vercel.app` ; `sayara` tout court est
   probablement déjà pris, Vercel te le dira).
3. **Root Directory** : `./` (la racine du repo, ne change rien).
4. **Framework Preset** : Vite (détecté automatiquement ;
   `vercel.json` fixe de toute façon build et dossier de sortie).
5. Ne clique pas encore sur Deploy : ajoute d'abord les variables
   d'environnement (étape 2), sinon le premier déploiement aura une
   API en erreur 500 de configuration.

## Étape 2 — variables d'environnement

Dans **Environment Variables** du projet (avant le premier Deploy,
ou dans Settings → Environment Variables ensuite), pour
l'environnement **Production** :

| Nom | Valeur | Remarque |
|---|---|---|
| `DATABASE_URL` | chaîne de connexion Neon **poolée** | Dans Neon, copie la connexion avec **Pooled connection** activée : le host contient `-pooler`. Les fonctions serverless ouvrent beaucoup d'instances courtes ; le pooler de Neon évite d'épuiser les connexions. Garde `?sslmode=require`. |
| `JWT_SECRET` | nouveau secret, différent du local | Génère-le chez toi : `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` puis colle-le directement dans Vercel. Jamais dans le chat, jamais en capture d'écran, jamais le même qu'en local. |
| `CLIENT_URL` | `https://<ton-projet>.vercel.app` | Tu ne connais l'adresse exacte qu'après le premier déploiement : mets une valeur provisoire ou laisse vide, puis corrige et redéploie (étape 4). Même origine = le site marche même sans, c'est une ceinture de sécurité. |
| `NODE_ENV` | `production` | |

Ne mets **pas** `VITE_API_URL` sur Vercel, et pas de `PORT` non
plus (Vercel gère le port de la fonction). Aucune variable
supplémentaire pour la v1.1 : les photos du seed sont des fichiers
statiques du build, les photos envoyées vont en base, et la limite
de corps de 900 ko de la route d'envoi est dans le code (le reste
de l'API reste à 100 ko).

## Étape 3 — déployer et vérifier

Clique **Deploy**. Quand c'est fini, vérifie dans cet ordre, en
remplaçant par ton adresse :

1. `https://<projet>.vercel.app/` — la page d'accueil Sayara.
2. `https://<projet>.vercel.app/vehicules` — le catalogue avec les
   véhicules réels de ta base Neon, **avec leurs vraies photos** et
   **sans** l'avis « données fictives / démonstration ». Si l'avis
   apparaît, l'API ne répond pas (voir dépannage) ; si les photos
   manquent mais que les véhicules sont là, c'est le `db:init` v1.1
   qui n'a pas encore tourné contre Neon (étape 0).
   `https://<projet>.vercel.app/cars/dacia-logan.webp` doit aussi
   répondre 200 (fichier statique du build).
3. `https://<projet>.vercel.app/api/health` — doit répondre
   `{"status":"ok","service":"sayara-api"}`.
4. `https://<projet>.vercel.app/api/docs` — la documentation
   Swagger ; et `/api/openapi.json` le document brut.
5. Crée un compte client sur le site déployé, connecte-toi,
   réserve un véhicule, ouvre son document imprimable, puis annule
   la réservation depuis ton espace client. Connecte-toi ensuite
   comme agence et envoie une photo de véhicule (galerie) : elle
   doit apparaître dans le catalogue. C'est le vrai test de bout
   en bout, envoi de photo inclus.
6. Recharge une page profonde directement (par exemple
   `/vehicules` en tapant l'adresse) : elle doit s'afficher, pas
   une 404 Vercel. C'est le rewrite SPA de `vercel.json`.

La première requête peut prendre quelques secondes : la fonction
démarre à froid et la base Neon gratuite se réveille. Ce n'est pas
une panne ; recharge une fois.

## Étape 4 — finaliser

1. Mets `CLIENT_URL` à l'adresse Vercel exacte (sans `/` final),
   puis **Redeploy** (Deployments → ⋯ → Redeploy) pour que la
   variable prenne effet.
2. Comptes démo sur le site public : les comptes créés par
   `npm run demo:users` contre ta base Neon existent déjà si tu les
   as créés. Leurs mots de passe sont ceux que **tu** as choisis
   dans ton terminal : ne les publie nulle part pour le moment. La
   décision de publier un compte démo visiteur se prendra avec la
   carte portfolio, pas avant.
3. Attention, données publiques : tout ce qui est dans ta base Neon
   devient visible sur le site déployé — y compris ton véhicule de
   test Phase 5 s'il est publié, et les réservations de test dans
   les espaces agence. Les agences de démonstration restent
   étiquetées fictives dans l'interface. Avant de partager le lien,
   dépublie ou supprime tes données de test depuis l'espace agence.
4. Envoie le lien à Muse pour vérification indépendante avant de
   l'ajouter au README et au portfolio. Aucun lien n'est revendiqué
   tant qu'il n'a pas été ouvert et vérifié.
5. Rends `og:image` absolue dans `index.html`
   (`https://<ton-projet>.vercel.app/hero-night-1280.webp`) : en
   relatif, certains aperçus de partage l'ignorent. Le commentaire
   dans le fichier le rappelle.

## Dépannage

- **`/api/health` répond 500 « Configuration serveur incomplète »** :
  une variable manque ou `JWT_SECRET` fait moins de 32 caractères.
  Corrige dans Settings → Environment Variables, puis Redeploy
  (les variables ne s'appliquent qu'aux nouveaux déploiements).
- **Le catalogue montre l'avis démonstration** : le frontend n'a pas
  joint l'API. Vérifie `/api/health` directement ; si c'est un 500,
  voir ci-dessus ; si c'est une 404 Vercel, le déploiement ne
  contient pas `api/index.js` / `vercel.json` (push oublié ?).
- **Page blanche ou 404 sur `/vehicules` en accès direct** : le
  rewrite SPA ne s'applique pas — vérifie que `vercel.json` est à
  la racine du repo poussé et que le Root Directory du projet est
  `./`.
- **500 sur les routes qui touchent la base, health OK** : regarde
  les logs de la fonction (projet Vercel → Logs). Causes
  fréquentes : `DATABASE_URL` non poolée ou tronquée au copier-
  coller, base Neon en pause, ou migration pas encore appliquée
  (`npm run db:init` en local contre Neon, une fois — il applique
  Phase 5 et v1.1, sans rien supprimer).
- **L'envoi de photo échoue en 413 ou « Photo trop volumineuse »** :
  le navigateur redimensionne avant l'envoi, donc ça ne doit arriver
  que sur une image très détaillée ; réessaie avec une photo plus
  simple. Un refus HEIC est normal (convertir ou régler l'iPhone
  sur « Le plus compatible »). Si **toutes** les routes photos /
  historique d'entretien répondent 500, c'est la migration v1.1 qui
  manque : `npm run db:init` contre Neon, puis recharge.
- **Première visite lente** : démarrage à froid de la fonction +
  réveil Neon. Normal sur les offres gratuites ; les requêtes
  suivantes sont rapides.
- **Connexion impossible après déploiement alors que ça marchait en
  local** : les comptes sont dans la base, pas dans le navigateur ;
  le `JWT_SECRET` de production étant différent, les anciens tokens
  locaux sont invalides sur le site déployé — reconnecte-toi
  simplement.
