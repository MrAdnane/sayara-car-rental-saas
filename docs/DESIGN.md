# Design Sayara — identité et règles

Ce document explique les choix visuels pour pouvoir les défendre en
entretien et les modifier proprement. La marque peut être renommée :
voir « Renommer / recolorer » en bas.

## Le nom

**Sayara**, de سيارة (*sayyāra*, « voiture »). Court, prononçable en
français, en darija et en anglais, et il dit exactement ce que fait la
plateforme. Signature : « Location multi-agences au Maroc ».

## Le logo

Le symbole est une route unique qui se replie en **S** : un seul trait
épais, extrémités rondes, et un point sable au départ — le point de
départ sur la carte, là où commence le trajet.

- Pas de pictogramme de voiture (trop générique), pas de dégradé,
  pas de pastille de fond dans l'interface.
- Un seul trait de 6 unités sur une grille de 48 : le symbole reste
  lisible à 16 px en favicon, là où un dessin détaillé disparaît.
- La route prend la couleur du texte (`currentColor`) : vert profond
  sur papier, papier sur vert profond. Le point reste sable.
- Fichiers : `src/components/Logo.tsx` (symbole + nom, avec ou sans
  signature), `public/logo.svg` (verrouillage horizontal),
  `public/favicon.svg` (symbole seul sur fond papier, lisible sur
  onglets clairs et sombres).

## Couleurs

| Rôle | Valeur | Usage |
|---|---|---|
| Papier | `#F7F3EC` | fond principal, chaud plutôt que blanc clinique |
| Papier profond | `#EFE7D8` | bandes de section |
| Surface | `#FFFDF8` | champs et panneaux, blanc chaud |
| Encre | `#1B1F1C` | texte principal (contraste 15,1:1 sur papier) |
| Texte secondaire | `#55615A` | paragraphes (5,9:1 sur papier) |
| Vert profond | `#123B2F` | marque, boutons, panneaux sombres (11,2:1) |
| Vert nuit | `#0C2B21` | pied de page, survol des boutons |
| Sable | `#C98A2D` | accent décoratif : point du logo, filets, chiffres |
| Sable encre | `#8A5A14` | accent en texte (5,3:1 sur papier) |
| Filet | `#DDD2BD` | bordures fines, séparateurs |

Le sable vif `#C98A2D` n'est jamais utilisé pour du petit texte : il
ne passe pas le contraste AA sur papier. Pour du texte, c'est
`#8A5A14`. Sur fond vert, le texte secondaire est papier à 75–85 %
et les micro-étiquettes sont sable pâle `#E9D9B8` (8,9:1).

## Typographie

- **Fraunces** (serif éditoriale, graisses 500/600 + italique) pour
  les titres : elle donne le ton « journal / carte routière imprimée »
  plutôt que « tableau de bord SaaS ».
- **Inter Variable** pour l'interface et les paragraphes.
- Les deux sont **embarquées** via Fontsource (`@fontsource/fraunces`,
  `@fontsource-variable/inter`) : aucune requête réseau vers Google
  Fonts, le site fonctionne hors ligne une fois chargé.
- Échelle : titre principal jusqu'à 4,2 rem en interlignage 1,04,
  titres de section en Fraunces 600, micro-étiquettes en capitales
  0,72 rem avec chasse de 0,22 em, utilisées avec parcimonie.

## Composition

- Héros **asymétrique** : texte à gauche, panneau carte à droite.
  La carte est un SVG dessiné pour ce projet : la route Casablanca →
  Marrakech → Agadir avec les trois agences de démonstration du seed,
  un filet de latitudes comme sur une carte routière imprimée.
- Sections séparées par des **filets** et des bandes de couleur
  plates, pas par des cartes flottantes. « Comment ça marche » est
  une liste éditoriale numérotée 01/02/03, pas trois cartes.
- Boutons rectangulaires à coin léger (4 px), jamais en pilule.
- Connexion/inscription en **écran partagé** : panneau vert de marque
  à gauche, formulaire sur papier à droite ; sur mobile, le panneau
  devient une bande compacte en haut.
- Espaces connectés : en-tête de page éditorial, chiffres en Fraunces
  sous un filet, listes en lignes séparées par des filets.
- Menu mobile : le bouton est à droite, le panneau s'ouvre du même
  côté (à droite), liens alignés à droite.

## Règles anti-générique appliquées

Ce qui a été retiré volontairement, parce que ça signale un template
ou une génération automatique :

- aucun dégradé (surtout violet/bleu), aucun effet de verre,
  aucune ombre lumineuse ou floue ;
- pas de héros centré « titre + deux boutons + trois cartes » ;
- pas d'icônes stock dans des pastilles colorées, pas d'emoji ;
- pas de chiffres inventés, pas de témoignages, pas de logos de
  « partenaires » : les seules agences nommées sont les trois agences
  fictives du seed, étiquetées comme démonstration ;
- un texte concret et spécifique (caution, permis, assurance,
  contrôle technique, dirhams, villes réelles) plutôt que des
  superlatifs marketing ;
- une seule couleur d'accent, utilisée rarement : si tout est en
  valeur, rien ne l'est.

## Accessibilité

- Contrastes AA vérifiés pour chaque paire texte/fond utilisée
  (ratios ci-dessus).
- Focus visible unique : contour sable encre de 2 px décalé.
- Zones tactiles d'au moins 40–44 px, libellés de champs explicites,
  erreurs reliées par `aria-describedby`.
- SVG décoratifs en `aria-hidden`, carte du héros avec `role="img"`
  et description ; repères sémantiques (`header`, `main`, `footer`,
  `nav` étiquetées).

## Renommer / recolorer

- Nom : chercher « Sayara » dans `src/`, `index.html`, `README.md`
  et remplacer ; régénérer `public/logo.svg` (le nom y est en texte).
- Couleurs : tout passe par les jetons `@theme` de `src/index.css`
  (`--color-paper`, `--color-green`, `--color-sand`…). Changer ces
  valeurs recolore tout le site ; vérifier ensuite les contrastes.
- Polices : changer les imports Fontsource dans `src/main.tsx` et
  `--font-display` / `--font-sans` dans `src/index.css`.
- Logo : le tracé vit dans `src/components/Logo.tsx`,
  `public/logo.svg` et `public/favicon.svg` — garder les trois
  synchronisés, et tester le favicon à 16 px avant de valider.
