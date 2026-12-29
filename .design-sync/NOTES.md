# Notes de sync du design system

## Le design system et la maquette, et ce que chacun fait foi

| Projet | Lien | Rôle |
| --- | --- | --- |
| Thibaud Geisler Design System, artifact Claude (projet d'origine `75a17be1-6ed8-4e44-9517-0b3184998c0c`) | https://claude.ai/artifact/1YqgqnqwrcJV9M2GZmusWi | Les **composants** : miroir JSX, `.d.ts`, fiche `README.md` et aperçu par composant, plus tokens, guidelines, assets et le kit du site public (`ui_kits/portfolio/`) |
| Espace Admin, artifact Claude (projet d'origine `d2229cd8-49ca-4774-b7c8-0fdc88b83103`) | https://claude.ai/artifact/8mEBAdNbDfbBf3tc6yYTPE | La **maquette** des écrans admin (`Espace admin.dc.html`), construite sur une copie liée du design system (`_ds/`), plus `ecarts-design-system.md` |

**Les deux se lisent ensemble avant d'implémenter un écran admin** : le système dit avec quels
composants, la maquette dit à quoi l'écran ressemble. Un sub-project qui ne consulte que l'un des
deux se trompe, c'est arrivé au 06 : le shell a d'abord été écrit sans la maquette, puis repris.
Même chose au 07 : l'écran des tags a été livré depuis la spec, sans la maquette ni les fiches du
système, puis refait entièrement.

`ecarts-design-system.md` liste ce que la maquette a dû contourner faute d'un composant adéquat :
à relire avant de changer un composant du système, une correction peut y supprimer un contournement.

## Lire la maquette

- **Lire la maquette depuis sa copie locale** `.design-sync/maquette/`, aux chemins de son artifact
  sans `project/`, ignorée par git (la maquette fait foi, une copie versionnée vieillirait). La
  rapatrier depuis l'artifact avant de s'en servir si la maquette a bougé.
- **Lire les fiches du design system depuis sa copie locale** `.design-sync/design-system/`
  (ignorée par git, comme par ESLint, Prettier et TypeScript : elle porte des `.jsx` et des `.d.ts`),
  qui reprend les chemins de l'artifact sans le préfixe `project/`. Chaque composant y a sa fiche
  `components/<Nom>/README.md` et ses types `components/<Nom>/<Nom>.d.ts` ; une fiche citée en
  `components/<groupe>/<Nom>.prompt.md` par un ancien spec est ce `README.md`. Les sources restent
  sous `components/<groupe>/<Nom>.jsx`. La copie `_ds/` de la maquette n'a pas les fiches.
- **Lire un écran, pas le fichier** : la maquette porte tous les écrans dans un seul fichier. Repérer
  l'écran par son identifiant (`isTags`, `dlgDeleteTag`…), lire sa plage, puis les valeurs
  calculées qu'il utilise (libellés, colonnes, items) dans le script en fin de fichier.
- **Vérifier qu'un écran est complet avant de s'y fier** : un écran coupé ressemble à un écran
  simple. Le fichier se termine par `</html>`, une lecture tronquée non.

## Comment ce dépôt se synchronise

- **Le design system est un artifact Claude depuis le 2026-10-29**, au format Design System
  (`tokens.json`, un dossier par composant sous `components/` avec fiche et aperçu, feuilles réunies
  dans `components/bundle.css`, anciens fichiers sous `archived/`). La copie locale a les mêmes
  chemins sans `project/` : un sync est 1 pour 1. Un fichier changé en local se publie au même chemin
  sous `project/` par l'outil Artifact, selon le `SKILL.md` de l'artifact (relire d'abord le fichier
  distant, publier ensemble les fichiers changés, l'index `project/design-system.json` en dernier
  avec son `lastChange`) ; un fichier changé en ligne se rapatrie au même chemin.
- **Le convertisseur de `/design-sync` ne s'applique pas ; le lancer détruirait le distant** :
  app Next.js privée, sans point d'entrée de librairie, sans `dist`, sans Storybook, il n'a rien à
  empaqueter. Sa clôture supprime du distant tout ce que le build local ne contient pas : avec un build
  vide, elle effacerait le design system ou la maquette. La clé
  `mode: manual` de `config.json`, hors schéma du skill, fait échouer un run du convertisseur avant
  toute écriture : ne pas la retirer. Un sync se fait donc toujours à la main, fichier par fichier.
- **Tenir `github.md` à jour** : c'est le registre de sync du design system, il porte la branche
  d'origine, la date, ce qui a changé et la table qui relie chaque dossier du système à ses fichiers
  du dépôt. Un sync qui ne le touche pas laisse le lecteur suivant sur un état faux.
- **Reconstruire `components/bundle.js` à chaque composant ajouté ou modifié** : l'artifact le
  charge tel qu'il est publié, rien ne le recompile. Il se publie avec le composant (compilation au
  point `_ds_src/` ci-dessous).
- **Vérifier avant l'envoi** : garder une copie intacte des fichiers distants touchés pour calculer
  ce qui s'écrit et ce qui se supprime. Pour voir les rendus, recompiler un bundle local depuis les `.jsx` (un bloc par
  fichier, imports repris depuis `__ds_scope`, noms publiés sur le namespace), servir le dossier en
  HTTP (les icônes se chargent par `fetch`, refusé en `file://`),
  puis capturer chaque carte avec le Chromium de Playwright en headless à son viewport `@dsCard`.
  Comparer au rendu de la copie intacte distingue une régression d'un défaut ancien.
- **Un composant installé quitte `post-mvp/`** : sources vers `components/core/` pour une primitive
  du registry, vers `components/patterns/` pour un composé maison. Les feuilles `components.css` et
  `post-mvp.css` sont réunies dans `components/bundle.css` (originaux sous `archived/components/`).
- **La maquette charge `_ds_src/`, pas `_ds/`** : `_ds/` est l'instantané lié que l'app gère,
  `_ds_src/` une copie écrite à la main. Après un sync du système, y recopier `components/bundle.css`
  et le `README.md` s'ils ont changé, et y compiler le bundle depuis les `.jsx` du système.
  Compilation : un point d'entrée qui importe chaque `.jsx` et publie ses exports sur
  `window.ThibaudGeislerDesignSystem_75a17b`, passé à `esbuild --bundle --format=iife --jsx=transform
  --jsx-factory=React.createElement --tsconfig-raw={} --minify-whitespace` (sans minification, le
  bundle garde en commentaire le chemin local de chaque fichier). Vérifier ensuite que chaque
  composant utilisé par la maquette existe dans le nouveau bundle, puis capturer ses écrans avant et
  après : un écart hors des composants touchés est une régression.
- **Dans la maquette, `style` sur un `x-import` ne garde que la position** (`position`, `inset`,
  `width`, `z-index`…) : le runtime (`support.js`) l'applique à l'hôte, pas au composant. Une
  couleur passe par `dc-props`, qui étale en props un objet calculé dans le script
  (`{ style: { color: … } }`).
- **Ne jamais modifier la maquette sans demande explicite** : c'est le fichier de design du
  propriétaire, pas un artefact généré.
- **`esbuild` n'est plus une dépendance directe** : retiré au sub-project 14 avec le seed, il reste
  installé en transitif, sous `node_modules/.pnpm/esbuild@<version>/node_modules/esbuild/bin/esbuild`
  (pas de lien dans `node_modules/.bin/`). Le chercher dans `package.json` ne donne rien, ce qui ne
  veut pas dire qu'il manque. Compiler tous les `.jsx` en
  un bundle jetable est la façon la moins chère de vérifier qu'aucun import ne casse avant un sync.
- **Sans navigateur piloté, monter les miroirs en SSR** plutôt que de ne rien vérifier : bundler en
  `--format=esm` vers un dossier du dépôt (hors de lui, `react` ne résout pas), poser
  `globalThis.React` avant l'import (les miroirs le supposent global, comme les cartes qui le
  tiennent du script UMD), puis `renderToStaticMarkup` sur chaque composant avec ses props requises.
  Un identifiant manquant ou une prop mal lue échoue là, quand une carte se contenterait de rester
  blanche. Cela ne dit rien de l'apparence, seulement que le composant s'exécute.
- **Capturer les cartes sans le MCP** : `playwright-core` et son Chromium vivent dans le cache npx
  du serveur MCP, utilisables directement depuis un script. Servir l'export en HTTP, rediriger
  `/_ds_bundle.js` vers un bundle compilé à la volée, puis capturer chaque carte et relever erreurs
  console, racine vide et hauteur nulle. Trois réglages sans lesquels rien ne rend : `--jsx=transform`
  avec `React.createElement` en factory (les cartes fournissent React en UMD, le JSX automatique
  réclame un `react/jsx-runtime` absent), `--tsconfig-raw={}` parce qu'esbuild lit sinon le
  `tsconfig.json` du dépôt et réimpose ce JSX automatique, et un alias `react` vers un shim qui
  renvoie le global, faute de quoi le bundle embarque son propre React et entre en conflit.
- **Capturer la maquette en local** : `support.js` charge React depuis unpkg après le helmet, si bien
  que `_ds_src/_ds_bundle.js` s'évalue sans React et que rien ne s'affiche. Servir le dossier en
  HTTP, intercepter la requête du `.dc.html` et y injecter les deux scripts UMD de React 18.3.1 en
  tête de `<head>` ; cela ne vaut que pour la capture, le fichier envoyé reste intact. Les entrées
  du menu se cliquent par leur texte dans `[data-slot="sidebar"]`. Environ une capture sur dix
  échoue encore au chargement (`React is not defined`) : course de l'injection, relancer la capture.
- **Trois pièges de la capture** (constatés le 2026-11-11) : Échap ne ferme pas les modales de la
  maquette, cliquer « Fermer » ; une carte du board se cible par `[data-slot="card"][data-size="sm"]`,
  la colonne étant aussi une `Card` qui contient le texte ; à 320 px, le clic sur Kanban dans le
  tiroir échoue même sur une fenêtre de 1400 px de haut (« outside of the viewport ») et le tiroir
  laisse après usage un conteneur fixe vide (`z-index: 50`) qui bloque les clics de la page : naviguer
  à largeur bureau, puis redimensionner avant de capturer.
- **Une fenêtre flottante passe sous les menus de l'en-tête** : l'en-tête collant de la maquette
  (`z-index: 30`) crée un contexte d'empilement, si bien que son menu de compte (`z-index: 50`)
  plafonne à 30. `FloatingPanel` est donc à 20 : au-dessus de la page, sous l'en-tête, les menus et
  les modales, avec `minTop` à 56 pour ne pas glisser sous l'en-tête.
- **Ce que le rendu a attrapé et que rien d'autre n'aurait vu** : le `Tooltip` de ce système
  enveloppe son déclencheur dans un span `inline-flex`, là où Radix le clone sans wrapper. Deux
  tooltips voisins se posaient donc côte à côte, collant le nom d'un asset à son dossier. Le style
  étant inline, aucune règle CSS ne le bat : c'est la prop `width` du `Tooltip` qui le règle.

## Pas encore dans la maquette

Décisions prises que la maquette ne montre pas, et écrans qu'elle n'a pas. À reporter quand le
propriétaire le demande ; chaque ligne part une fois faite.

- **Écrans à dessiner** : Analytics (Feature 10, avec les graphiques du système) ;
  chatbot public (Feature 11), sur les composants de chat du système.
- **Écrans sans spec** (suivi de mission, documents, LinkedIn) : leur vue détail
  garde l'ancien gabarit de la maquette (en-tête en texte, sans badges ni blocs titrés) et leurs
  tables, composées à la main, n'ont pas de `TitleCell`. À reprendre quand leur feature sera spécifiée.

## Journal

- **Finances livrées (envoyé le 2026-12-29)** : système et maquette, à la demande du propriétaire, sur les écrans des specs
  `finances/02` à `06`, l'app faisant foi.
  - **Système** : `CardLine`, `WarningLabel`, `SeriesDot`, `ChartEmptyNote`, `ItemList` et `ItemsBlock` ajoutés ; `Chart`,
    `StackedCell`, `RowActionButton`, `ItemRow` et `DatedNotesBlock` alignés ; icônes `banknote`, `shopping-cart`, `life-buoy`,
    `blocks` et `lock`.
  - **Maquette** : règles de calcul, colonnes, états et formulaires des cinq écrans, « Ligne du budget » d'un achat en lien,
    plafond micro au formulaire et à la card des taux ; `_ds_src/` recompilé ; détail dans son `github.md`.
  - **Contrôle** : écrans, vues détail et formulaires à 1440 et 390 px, aucun message de console nouveau ; huit écrans hors
    périmètre identiques ; fichiers relus en ligne identiques à la copie locale.
  - **Compilation** : cinq blocs de `bundle.js` ne se recompilent pas à l'octet près depuis leurs sources ; ne recompiler que
    les composants changés garde les autres intacts.

- **Écrans de Dev et fils des agents livrés (envoyé le 2026-12-26)** : système et maquette, à la demande du
  propriétaire, sur la Feature 9 en production (2.21.0) et ses 21 arbitrages, passés dans les sections de
  `docs/DESIGN.md`.
  - **Système** : `tone` sur `TraceIcon` (la couleur d'un état va au seul glyphe), étapes groupées et proposition
    réduite à son titre dans les fiches et aperçus de `Trace` et `Item`, libellés de runs de `RunGlyph`.
  - **Maquette** : fils (étapes groupées, bandeau de tâches, messages du propriétaire, saisie retenue), listes Audits
    et Specs & docs à plat, Kanban, session de specs, page d'un projet ; détail dans son `github.md`.
  - **Contrôle** : `_ds_src/` recompilé à l'identique avant la modification ; 39 vues ouvertes à 1440 et 390 px sans
    erreur ni débordement, sept écrans hors périmètre inchangés ; fichiers relus en ligne identiques à la copie locale.
  - **Piège** : les messages d'un fil sont en `content-visibility: auto`, une capture prise trop tôt les montre vides ;
    forcer `visible` et attendre la fin du chargement des icônes.
  - **Compilation** : les chaînes accentuées de `_ds_src/_ds_bundle.js` sont échappées, donc sans `--charset=utf8`.

- **Achats pro réalignés (envoyé le 2026-12-25)** : maquette seule, à la demande du propriétaire, sur l'écran livré (spec `domaine-freelance-comptabilite/07`).
  - **Maquette** : treize catégories et leur part de TVA récupérable, aides du formulaire, libellés et largeurs de la liste,
    ordre et détail des montants de la vue détail d'une déclaration de TVA ; icônes `car`, `gift`, `fuel` ; détail dans son `github.md`.
  - **Contrôle** : captures avant et après des écrans Achats et Déclarations, table à 1184 px sans défilement à 1440 px, en-tête
    « TVA récupérable » sur deux lignes, aucune erreur de page sur Achats, Déclarations et Facturation.
  - **Laissé tel quel** : « Ligne du budget », livrée par `finances/02`.
- **Finances (envoyé le 2026-12-24)** : maquette seule, validée par le propriétaire avant les specs `finances/02` à `06`.
  - **Maquette** : Trésorerie, Prévisionnel, Budget et Investissement refaits au cadre de Facturation, Dettes ajouté ; un formulaire
    et une vue détail communs ; icône `banknote` ; détail dans son `github.md`.
  - **Contrôle** : largeur de chaque colonne mesurée sur son en-tête et son contenu, tables à 1184 px sans défilement à 1440 px,
    en-têtes sur deux lignes au plus ; formulaires d'ajout et de modification identiques ; vignette de première colonne mesurée
    identique à Entreprises et Leads ; aucune erreur de page sur les 22 écrans.
  - **Écart tranché par le propriétaire** : la vue complète « Tout » de Budget est la première du sous-menu et la vue d'arrivée.
  - **Ajout du 2026-12-24**, décidé par le propriétaire sur rendu des deux options : le formulaire d'un relevé porte « Versé depuis le dernier relevé », pré-rempli et modifiable ; contrôlé dans ses trois ouvertures (en-tête, vue détail, modification).
  - **Système** : non touché, `banknote` y manque encore.

- **Achats pro (envoyé le 2026-12-24)** : maquette seule, validée par le propriétaire avant la spec
  `domaine-freelance-comptabilite/07`.
  - **Maquette** : `isAchats` et `dlgAchatForm`, au cadre et au vocabulaire du code de Facturation et de Déclarations ;
    déductible des déclarations de TVA lu dans les achats, badges liés dans les deux sens ; icône `shopping-cart` ;
    détail dans son `github.md`.
  - **Contrôle** : titres, tuiles, lignes, badges, champs et modales mesurés identiques à Facturation ; liste sans
    défilement à 1440 px ; clair, sombre et 390 px ; seules erreurs de page, `React is not defined` et
    `DCLogic is not defined`, déjà présentes avant ; fichiers distants vérifiés identiques à la copie locale avant l'envoi.
  - **Système** : non touché, `shopping-cart` y manque encore.

- **Facturation livrée, Déclarations alignées (envoyé le 2026-12-23)** : système et maquette, à la demande du
  propriétaire, avec le code de `domaine-freelance-comptabilite/02` et le spec 04 corrigé.
  - **Système** : ton `warning` d'`Alert`, chaque ton portant son glyphe ; `sections`, `footer` et `rowAriaLabel` de
    `DataTable`, `icon` de `FactCard` ne sont plus en avance sur le code.
  - **Maquette** : Facturation (colonnes Facture et Client, largeurs de l'app, formulaire et vue détail, avis des numéros
    manquants), page Mission (phases, colonne Factures) et onglet CRA (colonne Facture), card des taux de la société,
    Déclarations (type de TVA sous la période, montants à reporter dans la vue détail, formulaires, « Nouvel acompte ») ;
    détail dans son `github.md`. Reste à l'ancien dessin : la ligne de groupe d'Investissement.
  - **Contrôle** : `_ds_src/` recompilé à l'identique avant la modification, seul le bloc d'`Alert` change ensuite ;
    écrans et modales ouverts à 1440, 1280 et 390 px sans débordement de page ; fichiers relus en ligne identiques à la
    copie locale.

- **Assets lisibles et filtre par domaine (envoyé le 2026-12-22)** : système et maquette réalignés sur le code
  (branche `fix/acces-cra-historique`).
  - **Système** : `singleRow` sur `BadgeList` (badge tronqué sous `TruncateTooltip`), `section` sur une option
    d'`OptionsPopover` et de `FacetFilter` (un bloc titré par rubrique), `caption` sur `AssetPreview` ; deux règles
    ajoutées à `bundle.css`, bundle recompilé, 14 fichiers envoyés.
  - **Maquette** : données d'assets à l'arborescence réelle, écran Assets, ligne « CRA » de l'expérience, glyphe
    d'intérêt teinté, Jours avant TJM sur les phases, « Pré-remplir » dans le pied du CRA ; `_ds_src/` recompilé.

- **Tâches par epic et expérience en une page (envoyé le 2026-12-22)** : maquette validée par le propriétaire avant
  le code, puis système et maquette réalignés sur lui (branche `fix/missions-finitions`).
  - **Système** (version 47) : `action` sur `TitledBlock`, section `{ block }` et badges sous le titre au téléphone sur
    `DetailDialog`, 32 px réservés à la croix dans `DialogHeader`, fin de ligne gardée sans actions et `focused` sur
    `ItemRow`, `CompanyHeading` ; `RowStateButton` et l'état « En cours » de `CompanyPageHeader` retirés. `FormPage`,
    `FormBar` et `FormColumns` n'ont pas de miroir : la maquette dessine sa barre en CSS (`.form-bar`).
  - **Maquette** : vue détail d'un chantier sans livrables ni tickets, fiche d'une expérience éditée en direct, page du
    journal retirée, prestations du CRA tirées des tâches cochées ; détail dans son `github.md`.
  - **Contrôle** : 29 cartes et 24 vues comparées avant et après, écarts sur les seuls composants touchés, aucun
    débordement à 1440 et 390 px ; seule erreur console, `DCLogic is not defined`, déjà présente avant.
  - **Piège** : le mock de l'éditeur montre le gras en `**` brut ; la fiche d'une expérience lui passe son texte sans
    ces marques.
  - **Piège** : `_ds_src/components/components.css` et `post-mvp/post-mvp.css` sont les deux tranches de
    `bundle.css`, coupées à son commentaire `post-mvp.css`. Une règle d'un composant installé peut vivre dans la seconde.

- **Kanban à colonnes égales (envoyé le 2026-12-22)** : système et maquette, sur décision du propriétaire, avec
  son code (`StatusBoard.tsx`, 2.17.1).
  - **Système** (version 45) : `Kanban`, colonnes de même largeur qui se partagent le tableau dès 80rem d'écran,
    13.5rem avec défilement en dessous ; marges resserrées, compteur à droite sans poignée. L'app décide sur la
    largeur du tableau (`@container`, 60rem), le miroir sur celle de l'écran : un conteneur capterait le fantôme
    `fixed` du glisser.
  - **Maquette** (version 34) : tableaux des chantiers, de Dev et de LinkedIn bornés à l'écran moins 256 px, cartes
    défilant dans leur colonne, plus de poignée de colonne.
  - **Contrôle** : largeurs mesurées de 390 à 1920 px, aucun débordement dès 1280 px ; fichiers relus en ligne
    identiques à la copie locale.

- **Écrans comptables (envoyé le 2026-12-22)** : système et maquette, à la demande du propriétaire, sur
  les arbitrages de `docs/DESIGN.md` et les specs 02 et 04 de `domaine-freelance-comptabilite`.
  - **Système** (version 44) : `DataTable` gagne `footer` (pied de totaux sur la liste filtrée) et
    `rowAriaLabel`, au contrat de la spec 02 ; bloc du bundle recompilé.
  - **Maquette** (version 33) : Facturation et Déclarations sur `DataTable` à `sections` et `footer`,
    indicateurs en `FactCard`, statut des déclarations à glyphe teinté, factures liées en `BadgeList`,
    ni colonne ni switch ACRE ; glyphe `file-plus` ajouté, `_ds_src/` recompilé. Restent à l'ancien
    dessin : les autres champs des formulaires de facture et de déclaration, les lignes « Franchise en
    base » de la TVA, la ligne de groupe d'Investissement.
  - **Contrôle** : écrans capturés avant et après à 1440 et 390 px, sans erreur console ; Tags et
    Audits identiques au pixel.
  - **Envoi** : fichiers relus en ligne identiques à la copie locale.

- **Écrans de Dev et listes communes (envoyé le 2026-12-22)** : système et maquette, à la demande du
  propriétaire, avant les specs de la Feature 9 du `docs/BRAINSTORM.md`.
  - **Système** (version 43) : `sections` sur `DataTable` et `icon` sur `FactCard`, au contrat de
    `domaine-freelance-comptabilite/02`, en avance sur le code ; libellés des runs de dev dans `RunGlyph`,
    panneau des runs borné en hauteur ; largeur de colonne du `Kanban` et troncature d'une sous-entrée de
    `Sidebar` alignées sur l'app.
  - **Maquette** (version 32) : Projets, sessions, audits, constats et cartes de Dev ; un seul réglage de board
    et une seule ligne de groupe pour tous les écrans ; sous-titres en une phrase ; détail dans son
    `github.md`.
  - **Contrôle** : 92 vues de Dev ouvertes à 1440 et 390 px, sans erreur ni débordement ; fichiers relus en ligne
    identiques à la copie locale.
  - **Piège** : une erreur de rendu de la maquette ne sort pas en `pageerror` mais en `console.error`
    (`renderVals()`), et l'écran reste vide : un contrôle doit lire les deux.

- **Décisions du suivi des missions (envoyé le 2026-12-22)** : système et maquette, à la demande du
  propriétaire, avec leur code (sub-projects 03 à 06 et 12 de `domaine-freelance-missions`).
  - **Système** (version 42) : miroirs `ItemRow` (ligne commune, ajout et modification en place, coche,
    confirmation), `DatedNotesBlock`, `CompanyPageHeader`, `FactCard`, `OptionsPopover` à 32 px,
    `RunGlyph` ; nouveaux `ListToolbar` et `CardHeading` ; `DateField` sans place réservée à un libellé
    absent ; glyphe `sticky-note` ; bundle recompilé.
  - **Maquette** (version 31) : accueil, page Mission, chantiers (table, board, vue détail), CRA, fiche et
    journal d'une expérience, teinte des glyphes d'état ; détail dans son `github.md`. `_ds_src/`
    recompilé (278 exports, les 160 composants employés présents).
  - **Contrôle** : cartes du système comparées avant et après, seules changent celles des composants
    touchés ou qui les affichent ; écrans de la maquette capturés à 1440 et 390 px, modification en place
    et confirmation pilotées ; seule erreur console, `DCLogic is not defined`, déjà présente avant.
  - **Envoi** : fichiers distants vérifiés identiques à la copie d'avant, relus après identiques à la
    copie locale.

- **Section Technique du journal (envoyé le 2026-12-22)** : maquette seule, à la demande du
  propriétaire, pour le sub-project `domaine-freelance-missions/12`. Section « 🛠️ Technique » du journal
  d'une expérience après « 👥 Rôle et équipe », au gabarit et dans les journaux d'exemple : un
  sous-titre `##` par projet, puis `###` Stack, Réalisations et Impact. Le mock de l'éditeur montre
  le gras en `**` brut, sa fiche le dit (une ligne de source par `<input>`).
  - **Contrôle** : captures à 1440 et 390 px de l'Historique, de trois fiches et de deux modales,
    avant et après ; Historique et fiche sans bilan identiques à l'octet ; titres du journal à 18, 16
    et 14 px ; seule erreur console, `DCLogic is not defined`, déjà présente avant.
  - **Envoi** : `Espace admin.dc.html` et `github.md`, version 30 de la maquette, relue en ligne
    identique à la copie locale ; système non touché.

- **Clôture de l'epic des missions (envoyé le 2026-12-18)** : arbitrages du `DESIGN.md` réalignés à la
  demande du propriétaire, système et maquette.
  - **Système** (version 41) : miroirs `CompanyPageHeader`, `FactCard` (`FactGrid`, `TextValue`,
    `StackedValue`, `RhythmValue`), `ItemRow`, `DatedNotesBlock` et `ToolKindGlyph`, bundle recompilé ;
    glyphe `file-text` redessiné d'après `lucide-react`, recopié dans la maquette.
  - **Maquette** (version 27) : « expérience » dans l'Historique, la fiche et le journal ; cellule
    Suivi à un lien par projet public, à son titre ; journal à écrire en valeur vide, « Rempli » seul en
    badge ; fiche sans bilan en `EmptyNote` ; corbeille du journal désactivée sans journal. Facture via
    une ESN : « Facturé à » porte l'ESN, titre `<Mois Année> - <Client> (<ESN>)`, colonne « Facturé à »
    de la liste et « Rattaché à » des justificatifs en `TitleCell` (partie facturée, client final
    dessous en régie), sélecteurs de mission et de facture au même libellé ; la vue Clients actifs
    reste regroupée par client final. `_ds_src/` recompilé (267 exports, les 160 composants employés
    présents).
  - **Contrôle** : 161 cartes du système identiques avant et après ; écrans de la maquette capturés à
    1440 et 390 px, Opportunités, Mission et Historique identiques hors des points traités ; seule
    erreur console, le 404 d'aperçu déjà présent.
  - **Envoi** : fichiers distants relus avant l'envoi, identiques à la copie d'avant ; relus après,
    identiques à la copie locale.

- **Historique et journal des engagements (envoyé le 2026-12-17)** : maquette seule, à la demande du
  propriétaire, avant le spec `domaine-freelance-missions/12`. Entrée « Historique » au pied du groupe
  « Suivi mission » (glyphe `history` ajouté à `assets/icons/lucide/`) ; liste `isHistorique` sur le
  gabarit des opportunités, dont la ligne ouvre la fiche ; fiche `isEngagement` sur le gabarit de la
  page Mission (cartes Journal, Notes, Fiches rattachées), modale « Modifier le journal » et
  confirmation de suppression du journal. Réalignements sur le code au passage : crayon et corbeille au
  survol des lignes d'éléments d'un chantier (visibles au toucher), bloc Notes rendu commun, carte
  Rythme sur trois lignes, page Mission comprise.
  - **Contrôle** : captures à 1440 et 390 px de la liste, des deux fiches, de la modale, de la
    confirmation et de la vue détail d'un chantier ; Opportunités identique à l'octet hors menu, Mission
    seulement changée par la carte Rythme ; seule erreur console, `DCLogic is not defined`, déjà
    présente avant.
  - **Envoi** : trois fichiers (`Espace admin.dc.html`, `assets/icons/lucide/history.svg`,
    `github.md`), version 24 de la maquette, relue en ligne identique à la copie locale ; système non
    touché.

- **Refonte UI de l'admin (synchronisée le 2026-12-03)** : système et maquette réalignés sur la
  branche `feat/admin-ui` et sur `docs/DESIGN.md` réécrit le même jour.
  - **Système** (version 31) : `DataTable` à en-tête et colonne d'identité collants, actions de
    ligne à 64 px, largeurs minimales au prorata, poignée sur `#` ; libellé compact au téléphone
    (`CompactLabel`) ; `BadgeList` à badges liés, `TruncateTooltip` sur deux lignes, `EventCalendar`
    `fit`, carte `Kanban` du pipeline ; six miroirs ajoutés (`StackedCell`, `ContactLink`,
    `EmptyNote`, `RunGlyph`, `ActiveRunsButton`, `ActiveRunsPanel`) et le glyphe `activity`.
  - **Maquette** (version 18) : les huit anciens arbitrages appliqués, listes (colonne Run retirée,
    glyphe de run, cellules sur deux lignes, largeurs des `*-table-widths.ts`), liens entre fiches,
    e-mail et téléphone cliquables, boutons compacts au téléphone, calendriers à la hauteur de la
    page, Pipeline en vue d'arrivée, dépôt d'asset en onglets, accueil en tableau de bord, runs en
    cours ; `_ds_src/` recompilé (253 exports, les 80 composants employés présents) ; écarts 4 à 6
    ajoutés à `ecarts-design-system.md`.
  - **Contrôle** : 117 miroirs compilés, 161 cartes et 19 écrans capturés avant et après à 1440 et
    390 px, sans erreur console ni régression.

- **Statut Refusé, micro de la saisie et page Conversations (synchronisés le 2026-11-27)** : la
  maquette applique les deux arbitrages de `docs/DESIGN.md`, qui en sortent : statut d'action Refusé
  entre Converti et Ignoré (colonne du pipeline, option, facette, pastille `destructive`, glyphe
  `circle-slash` ajouté à `assets/icons/lucide/`), page Conversations sans colonne ni filtre Origine.
  `chatPrompt` gagne un bouton micro à droite du trombone : enfoncé pendant la dictée (fond `--accent`,
  glyphe `--primary`), le texte s'écrit dans le champ au fil de la voix. Design system aligné le même
  jour : micro dans les exemples de saisie, marqueur de reprise sans Telegram, glyphe `circle-slash`.
- **Fil d'un job et arrêt depuis la fiche (synchronisés le 2026-11-27)** : le fil montre les états du
  run (en file, échec avec raison et heure de reprise, interrompu), l'accord d'outil en carte, une
  suite demandée sur un run terminé (saisie sans trombone) et un bouton d'arrêt dans l'en-tête ; la
  vue détail entreprise gagne la ligne Run et « Arrêter le run » pendant un run. Design system
  inchangé.
- **Ajout de lead suivi dans la vue Sourcing (synchronisé le 2026-11-27)** : un candidat gardé reste
  dans la vue, sans case et avec le badge de son run, tant que son ajout tourne ; en échec ou
  interrompu il reprend sa case et « Garder » relance l'ajout. « Rechercher et créer » ne crée plus
  le lead d'avance et ouvre le fil. Pied du détail d'un lead : « Arrêter le run » pendant un run.
  « Pré-remplir » absent de la société du propriétaire. Design system inchangé.
- **Page Conversations (synchronisée le 2026-11-27)** : le titre d'une conversation est son premier
  message, la sous-ligne le début de la dernière réponse ; la suppression passe par
  `ConfirmDeleteDialog`. Design system inchangé.
- **Écrans des jobs de la Feature 4 (synchronisés le 2026-11-15)** : la maquette dessine les
  arbitrages du 2026-11-15 de `docs/BRAINSTORM.md` (Feature 4) : fil d'un job dans la fenêtre de l'assistant, ouvert
  par le badge de la colonne Run (leads, entreprises) ou par le bouton du job, qui porte l'état
  pendant un run ; vue Sourcing des leads (case par ligne, écart n° 3) ; modale « Nouveau lead » ;
  « Qualifier » et « Enrichir » dans le pied des vues détail ; score du lead en lecture seule et
  card Qualification ; « Pré-remplir » sur l'entité légale ; « Revue du jour » et « Préparer avec
  l'agent » ; l'assistant suit la procédure d'un job. Arbitrages votés sur une page de rendu réel :
  fil sur l'échelle admin (questions à 14px, choix et réponse à 32px, interligne de 20px), proposition
  d'écriture à la place du récap (Refuser et Accepter en icônes à droite du titre, issue en glyphe
  coloré), écrits dans `docs/DESIGN.md`.
  - **Système** : feuille du chat sur cette échelle, `DetailDialog` gagne `actions`, fiches `Item`,
    `Questionnaire` et `DetailDialog` à jour, `lastChange` posé.
  - **Contrôle** : 16 écrans joués en local sans erreur de page (les deux avertissements React de la
    console sont antérieurs) ; le bundle de `_ds_src/` recompilé ne diffère de l'ancien que par
    `DetailDialog`.
  - **Envoi** : système (version 25) et maquette (version 6), puis copie locale remplacée par les
    fichiers relus en ligne : seules leurs fins de ligne différaient.

- **Page des clés d'API (envoyée le 2026-11-06)** : écrans `isApiKeys`, `dlgApiKeyForm`,
  `dlgApiKeyCreated` et confirmation `delete-api-key` ajoutés à la maquette, ouverts par une entrée
  « Clés d'API » du menu de compte. Placement choisi par le propriétaire sur une page de quatre
  options rendues en local (menu de compte, pied de sidebar, groupe Réglages, modale Paramètres),
  vocabulaire « Supprimer » retenu partout, alerte de `dlgApiKeyCreated` comprise (« supprimez-la »,
  renvoyée le même jour), `ConfirmDeleteDialog` restant inchangé. Glyphe `key-round`
  ajouté à la maquette (le système l'a reçu à la sync qui suit). Contrôle : sept vues capturées en local sans
  erreur console. **Envoi** : trois fichiers de la maquette (`Espace admin.dc.html`,
  `assets/icons/lucide/key-round.svg`, `github.md`), système non touché.

- **`InputGroup` sort de `post-mvp/` (système synchronisé le 2026-11-06)** : le composant est dans le
  code depuis longtemps (cadre du champ de recherche de `Command`) et la page des clés d'API l'emploie
  pour la valeur secrète affichée une fois. Le système le range sous `core/`, sa fiche dit « installé »
  avec le chemin du code et ses usages réels (le prompt de chat reste post-MVP), `bundle.js`,
  `_ds_manifest.json`, readme, `index.d.ts` et `COMPONENTS.md` suivent. Glyphe `key-round` ajouté
  au système et à la carte `Iconography`, que huit glyphes plus anciens n'ont jamais rejointe.
  - **Contrôle du système** : 111 miroirs compilés ; dix cartes capturées avant et après, sans erreur
    ni racine vide ni hauteur nulle, identiques au pixel sauf `Iconography` (le glyphe) et quelques
    pixels de curseur ou d'animation qui bougent déjà entre deux rendus d'un bundle inchangé ;
    `bundle.js` publié rend comme les miroirs compilés.
  - **Maquette** : `_ds_src/` recompilé (bundle octet pour octet reproductible depuis l'ancien état
    avant la modification, 240 exports identiques, les 80 composants employés présents), `readme.md`
    corrigé à la main (son texte garde la disposition de l'export, pas celle de l'artifact). Onze vues
    capturées avant et après, aucun écart hors du bruit de rendu.
  - **Envoi** : le système par l'outil Artifact (voir `github.md`), puis trois fichiers de la
    maquette par `DesignSync` le même jour (`_ds_src/_ds_bundle.js`, `_ds_src/readme.md`,
    `github.md`). Un sous-agent n'a pas toujours `DesignSync` : l'envoi de la maquette se fait depuis
    la session principale.

- **Set Lucide réaligné, cartes `Iconography` et `InputGroup` (système synchronisé le 2026-11-06)** :
  la maquette avait 167 glyphes, le système 136 ; les 32 absents du système y entrent, `maximize-2`, seul du système, passe dans la maquette et
  `circle-dashed`, qu’aucun des deux n’avait, rejoint les deux (les dossiers portent les mêmes 169 noms).
  `Iconography` recense les 169 (dont huit anciens jamais montrés), `InputGroup` montre en plus du prompt
  de chat (post-MVP) le cadre du champ de recherche de `Command` et la valeur secrète avec « Copier »,
  viewport de 394 à 600 px ; readme du système et de `_ds_src/` à 169 glyphes.
  - **Contrôle du système** : les deux cartes capturées avant et après avec le Chromium de Playwright,
    sans erreur console hors polices externes, sans 404, sans image cassée, sans racine vide ni hauteur
    nulle ; aucun glyphe copié sans `stroke`, `viewBox 0 0 24 24` ou `stroke-width 2` ; `key-round` passe à
    sa place alphabétique dans la carte.
  - **Maquette** : aucun écran modifié ; les noms d'icônes de `Espace admin.dc.html` contrôlés contre
    `assets/icons/lucide/` : seul `circle-dashed` manquait (statut « En cours » des chantiers, `CH_ICON`), ajouté aux deux ; plus
    aucun 404 sur l’écran des chantiers.
  - **Envoi** : le système par l'outil Artifact (voir `github.md`) ; la maquette (`assets/icons/lucide/maximize-2.svg`, `assets/icons/lucide/circle-dashed.svg`,
    `_ds_src/readme.md`, `github.md`) sera envoyée depuis la session principale, `DesignSync` n'étant pas
    dans celle d'un sous-agent.

- **Étude de cas et formulaires de la v2.4.0, puis fin de la liste des arbitrages (préparés le
  2026-10-27)** : six arbitrages du 2026-10-26 reportés, et les six du 2026-10-14 restés ouverts
  appliqués à la maquette (colonnes et facettes par vue, date d'une action au jour, plus de
  « Marquer fait », titres des vues entreprises, sous-titre À venir, déplacement refusé d'une carte
  opposée). Plus aucun écart ouvert : `docs/DESIGN.md` perd sa sous-rubrique Arbitrages, chaque
  règle vivant dans sa section, et le readme du système cesse de la recopier, ses fiches renvoyant
  aux sections.
  - **Système** :
    - trois miroirs, `core/StatusDot`, `patterns/LocalizedTabsCard` et `patterns/ZoomableImage` ;
    - `FormCard` cale son action en bas, `TabsContent` prend `forceMount` ;
    - `Editor` va de 8rem à 60vh, son menu « / » sort de la zone qui défile ;
    - le kit public reçoit les liens sur la ligne des badges, la frise en mois, la durée en mois
      inclusifs et la couverture agrandissable ;
    - deux cartes, le glyphe `maximize-2`, une illustration neutre.
  - **Contrôle du système** : 111 miroirs compilés, 64 cartes rendues, 59 des 62 existantes
    identiques au pixel.
  - **Maquette** :
    - en-tête non collant ;
    - barre collante sur les six formulaires en page ;
    - Description et Case study du projet en onglets de langue ;
    - `_ds_src/` recompilé.
  - **Contrôle de la maquette** : les six formulaires pilotés.
  - **Envoi** : les deux projets le 2026-10-27 (62 fichiers et le drapeau de recompilation pour le
    système, 6 pour la maquette). Détail dans les `github.md` des deux projets.
- **Piège du rendu local** : plafonné, l'éditeur tassait ses lignes au lieu de défiler, ses blocs
  étant des enfants flex. Corrigé par `flex-shrink:0` sur `editor-block`.

- **Composants de chat et écrans des agents (synchronisés le 2026-10-24)** : le système gagne
  `post-mvp/chat/` (ADR-027) : `Message`, `Bubble`, `Marker`, `MessageScroller`, `InputGroup`,
  `Attachment`, `Questionnaire`, `Trace`, `CodeBlock` et `Item` lus du registry `radix-nova`, plus
  `FloatingPanel`, composant maison ; une carte de dossier, quatre cartes `showcase/post-mvp-chat-*`,
  sept glyphes Lucide. Contrôle : 108 miroirs compilés, 62 cartes rendues sans erreur hors les 404
  voulus, questionnaire et fenêtre pilotés. Arbitrages du propriétaire votés sur une page de rendu
  réel : lanceur en icône dans l'en-tête, historique par « Conversations » dans le menu de l'avatar,
  « Specs & docs » au-dessus de Kanban (`docs/DESIGN.md`, ligne Fenêtre de l'assistant). La maquette
  dessine la fenêtre de l'assistant, la page Conversations et le créateur de specs (lancement,
  session en attente, session terminée) ; `_ds_src/` recompilé ; 11 écrans capturés avant et après,
  seule l'icône de l'en-tête change. Détail dans les `github.md` des deux projets.
- **Système et maquette réalignés sur le code et les arbitrages (synchronisés le 2026-10-13)** :
  le système sort du `post-mvp/` ce que le CRM a installé (`EventCalendar`, `Kanban`, `Editor` et
  `ScrollArea` vers `core/`, champs date et fiches rattachées vers `patterns/`), retire
  `Collapsible`, gagne neuf miroirs (`TitleCell` à la place de `NameSlugCell`, `RecordLink`,
  `AssetTileLink`, `DateField`, `ReadOnlyField`, `FormCard`, `AssetField`, `PeriodSelect`,
  `CreateLinkButton`), réécrit `DetailDialog` et `RelatedLinksList` sur l'API du code, donne à
  `Combobox` une précision atténuée et à l'éditeur son menu complet, puis suit les chemins du dépôt
  après le rangement de l'admin ; readme (arbitrages recopiés tels quels) et `github.md` à jour.
  Contrôle : 97 miroirs compilés, 57 cartes rendues sans erreur hors les anomalies voulues. La
  maquette applique les vingt-neuf arbitrages du 2026-10-06 au 2026-10-13 (le trentième, le menu de l'éditeur, relève du système) et les décisions des specs
  13, 17 et 18 ; `_ds_src/` recompilé ; 33 écrans capturés avant et après, sans erreur hors les
  aperçus manquants voulus. Détail dans les `github.md` des deux projets.
- **Revue de la maquette par le propriétaire (synchronisée le 2026-10-02)** : formulaires, modales et
  vues détail passés au crible, deux colonnes sans champ orphelin, ordre logique, vue détail dans
  l'ordre de son formulaire hors champs placés en tête ; la personne partagée ne se voit plus (lead
  toujours nouveau, contact « Depuis un lead », correspondant créé en ligne comme contact du type
  choisi) ; fiches rattachées en `RelatedLinksList`, nouveau composant du système, cliquables vers
  l'autre fiche, cards rattachées sous Détails ; « Missions » du CRM devenues « Opportunités », menu
  dans l'ordre du pipeline ; glyphes sur les énumérations (55 glyphes Lucide ajoutés au système) ;
  `MonthField` en sélecteur de mois ; panneaux de `Popover`, `Select` et `Tooltip` placés sur leur
  cible dans une modale ; sélecteur d'asset par contexte. Reporté le même jour dans les specs et
  plans `domaine-freelance-crm` (modèle `Opportunity`, sub-projects `14-opportunites-donnees` et
  `15-ecran-opportunites`, route `/admin/opportunites`), dans `DESIGN.md` (vue détail, lignes et
  fiches rattachées, glyphes d'énumération, mois de démarrage) et dans `BRAINSTORM.md`.
- **Audit de cohérence code, doc, système et maquette (synchronisé le 2026-10-02)** : `DESIGN.md`
  corrigé sur neuf points que le code dément (ordre de `LABEL_CLASS`, `leading-none` de
  `DialogTitle`, rayons des lignes à cocher, `LocationLine` sur `/contact` seul, formulaire de
  contact en onglets, logo du badge entreprise, taille maximale d'un dépôt, troisième `!important`,
  retrait de page admin) ; le système suit le code (pager à cinq emplacements, Malt, lien de langue
  du footer, bouton CV, logo du badge entreprise) et son readme liste chaque écart d'API assumé ;
  la maquette applique les arbitrages aux écrans sans spec et ses pieds de liste passent par des
  clés `*Pager`, les `*Foot` portant déjà des totaux ; les plans 10, 18 et 19 donnent à leurs
  modales un titre qui nomme l'élément et une description qui dit l'action.
- **Maquette réalignée sur l'ADR-026 (synchronisée le 2026-10-02)** : le Kanban (Dev) passe en
  cartes stockées en base, liées à une spec ou à un plan du dépôt, avec l'état du run en badge et
  « Lancer » dans la vue détail, sans issues GitHub ni cron. Les Audits (Dev) lancent leurs runs à
  la demande avec les mêmes états ; Telegram prévient quand un run attend une réponse ou se
  termine ; un constat retenu devient une carte du Kanban.
- **Audits du design system et de la maquette (synchronisé le 2026-10-01)** : les quatre
  composants CRM non installés (`DateTimeField`, `OptionalDateField`, `MonthField`,
  `RelatedLinksCard`) passent sous `post-mvp/`, comme `DESIGN.md` les range ; `GoogleSignInButton`
  entre avec la carte `patterns-admin-login` et le glyphe Google ; les fiches `Sidebar`, `Avatar`,
  `AssetPreview` et `Footer` nomment les fichiers du code qui les composent ; `DetailDialog` prend
  un `onEdit` facultatif (plan `08`) ; readme et `github.md` corrigés (rayons, comptes, arbitrages).
  Maquette : écarts visibles corrigés (actions de ligne, tailles de page, recherche, badges, rail,
  connexion). Puis `DataTable` mis à l'API du code et `ConfirmDeleteDialog` rendu pilotable :
  listes livrées et du CRM sur `DataTable`, chaque écran dans `AdminPageShell`, pieds sur
  `PaginationFooter`, suppressions sur `ConfirmDeleteDialog`. Les en-têtes triables trop étroits
  ont révélé des largeurs fausses dans les plans 08, 10, 13, 17 et 18, corrigées. Restent composés
  à la main : les tables des écrans sans spec et le pied des CRA, voir
  `maquette/ecarts-design-system.md`.
- **Composants des plans CRM ajoutés au système (synchronisé le 2026-10-01)** : sept
  composants que les plans `domaine-freelance-crm` emploient et que le système n'avait pas, chacun
  avec miroir, `.d.ts`, fiche et carte : `DateTimeField`, `OptionalDateField`, `MonthField`,
  `RelatedLinksCard`, `MultiSelectCombobox` (patterns), `MarkdownContent` (core) et `Editor`
  (post-MVP, mock de Pages CMS Editor, ADR-024). Échelle compacte du markdown de l'admin, décidée
  par le propriétaire le même jour : `MarkdownContent` en variante `admin` et l'éditeur partagent
  « # » 18 px, « ## » 16 px, « ### » 14 px, texte 14 px. Le mock de l'éditeur ne crée plus de
  paragraphe vide pour une ligne blanche du markdown. `_ds_src/` recompilé (151 exports), puis la
  maquette branchée dessus : Détails (éditeur et lecture), étude de cas des projets, cards de fiches
  rattachées, date de rencontre, date et heure d'une action et d'un entretien, date d'un signal,
  démarrage d'une mission, zones, secteurs et correspondants. Les champs date du système gardent
  sous eux le conteneur d'erreur vide de `FormField`, comme le code : 8 px de plus qu'un champ fait
  main, voulu.
- **Audit des plans, specs et maquette contre les arbitrages (2026-10-01)** : cinq contrôles
  indépendants. Corrigés : valeurs d'énumération en badge dans les vues détail des plans (19
  occurrences) et de la maquette, ordre du bloc Pipeline du lead, aide de la card Notes passée par
  `FormField`, vue Journal des entretiens et des revues qui montre toutes ses colonnes, taux de revue
  absent rendu par `EmptyValue`, type de signal en badge, champs RCS sur leur propre rangée,
  `OptionalDateField` créé au plan 05 (date d'assujettissement à la TVA) puis réutilisé par 08 et 19.
  L'état posé à droite du titre d'une vue détail garde le `Badge` `outline` `meta`, comme dans l'app :
  l'arbitrage « En-tête d'une vue détail » le porte.
- **Maquette réalignée sur le CRM (synchronisée le 2026-10-01)** : écrans CRM refaits sur
  les specs `domaine-freelance-crm` (entreprises, leads, contacts, missions, entretiens, actions de
  prospection, revues hebdo, signaux), arbitrages transverses de `docs/DESIGN.md` appliqués aussi aux
  tags, projets et assets, couche IA retirée (« Pré-remplir », score calculé). `_ds_src/`
  resynchronisé : bundle compilé depuis l'export (144 exports, les 72 composants de la maquette
  présents), `components.css`, `post-mvp.css`, readme. Contrôle par 78 captures : rendu identique au
  bundle de test, écarts avec la référence limités aux changements voulus. Le rendu a révélé un
  défaut du système : `NameSlugCell` donnait au nom la police mono du slug, corrigé dans le
  `components.css` de l'export, envoyé avec le sync des composants le même jour (écart n° 4
  d'`ecarts-design-system.md`, réglé ; le fichier gagne aussi les écarts 2 et 3). Un audit ligne à ligne des
  arbitrages de `docs/DESIGN.md` contre la maquette a ensuite fait reprendre ce que le premier
  passage avait manqué (badges d'énumération des vues détail, état vide filtré commun à toutes les
  listes, pied de pagination et état vide des assets), puis les écrans Projets et Assets ont été
  réalignés sur le code livré (nature en boutons radio, card Liens, libellés bilingues en toutes
  lettres, tags en badges, table au téléphone, tuiles d'asset, titre de suppression qui nomme
  l'élément) : tous les arbitrages portent leur date de réalignement. Deux logos d'exemple pointent
  vers des PNG de `branding/logos/` dans le dossier de la maquette, pour que la grille d'assets
  montre un aperçu réel à côté d'un aperçu manquant.
- **Clôture de l'epic espace-admin (synchronisé le 2026-09-25)** : les sub-projects 08 à
  14 n'avaient donné lieu à aucun sync, le système en était resté au 07. Seize patterns admin y
  entrent (`RowActionButton`, `TruncateTooltip`, `BadgeList`, `ConfirmDeleteDialog`, `DetailDialog`,
  `OptionsPopover`, `SearchInput`, `FacetFilter`, `PaginationFooter`, `EmptyState`, `TitledBlock`,
  `NameSlugCell`, `EmptyValue`, `ExternalUrl`, `CompanyLogoTile`, `AssetPreview`), avec `core/Empty`
  qui leur manquait et cinq cartes `patterns-admin-*`. `Breadcrumb`, `RadioGroup` et `Calendar`
  quittent `post-mvp/` pour `core/`, règles CSS comprises, et `post-mvp/navigation/` disparaît,
  vidé. Le readme, `github.md` et les fiches `DataTable`, `Combobox`, `AlertDialog`, `Tooltip`,
  `Badge`, `Table`, `Checkbox`, `DropdownMenu`, `Avatar` sont réalignés sur ce que le produit fait
  vraiment. Deux glyphes Lucide ajoutés (`file-text`, `image`), que `AssetPreview` réclamait.
  Vérifié par compilation (81 miroirs), par montage SSR (21 composants) et **par capture : 28 des
  29 cartes rendent sans anomalie**, la dernière ne portant que les deux 404 volontaires qui
  démontrent l'aperçu manquant. Le rendu a corrigé ce que le reste avait laissé passer : nom et
  dossier collés sur une tuile d'asset, un panneau de filtres ouvert qui recouvrait deux pieds de
  pagination, un cadre de vue détail trop court qui coupait ses deux dernières lignes.
  `ecarts-design-system.md` perd son patron « trois badges puis un compteur », que `BadgeList` règle.
- **Resté ouvert après ce sync, réglé le 2026-10-01** : le `_ds_src/` de la maquette était resté au
  19 septembre. Resynchronisé une fois le projet du système recompilé par l'app.

- **Sub-project 06, shell admin** : ajout de `BrandMark` et `AdminPageShell` dans
  `components/patterns/`, fiches `Sidebar`, `Avatar` et `Tooltip` mises à jour (installés en
  production), `readme.md` corrigé sur l'existence de l'admin. Correction de `Sidebar.jsx` :
  `data-collapsible` n'est plus posé que replié, comme dans le registre et comme dans
  `src/components/ui/sidebar.tsx`. C'est l'écart n° 2 d'`ecarts-design-system.md` : la maquette
  peut retirer la `ScrollArea` qui le contournait. `github.md` porte la trace datée du sync et la
  table des écrans, corrigée : `Sidebar`, `Avatar` et `Tooltip` ne sont plus annoncés comme absents
  du dépôt.
- **Sub-project 07, tags (sync du 2026-09-19)** : treize composants installés passent de
  `post-mvp/` à `components/core/`, fiches au statut installé ; arbitrages du propriétaire portés
  dans le readme et les fiches `Dialog`, `AlertDialog` et `Input` (`AlertDialogMedia` sans tuile) ;
  `Command` réaligné sur le registre plus récent installé au 07 ; `AdminPageShell` reçoit
  `actions` et son sous-titre de 14px ; motif `DataTable` ajouté avec la carte `patterns-admin` ;
  cartes de guidelines palette des graphiques et drapeaux ; taille `xs` du fil d'ariane, qui
  n'avait pas de règle. `Dialog size="lg"` et `DialogBody` restent (la maquette s'en sert) et sont
  écrits comme raccourcis du système, le code élargissant par classe. Détail dans `github.md`.
- **Maquette réalignée (2026-09-19)** : sur le code du 07 et les huit arbitrages de `docs/DESIGN.md`
  (six catégories de tag, formulaire de tag du code, refus de suppression dans le texte, 16px entre
  champs en modale, formats et contrats de la base). Sa copie `_ds_src/` resynchronisée depuis
  l'export du système (bundle, manifeste, `components.css`, `post-mvp.css`, readme), après contrôle
  que les 60 composants utilisés existent et capture des 23 écrans avant et après : seules les
  modales changent. Écart n° 2 réglé, `ScrollArea` de la sidebar retirée. Détail dans le
  `github.md` de la maquette.
- **Reste ouvert** : écart n° 1, `Kanban` n'accepte que trois champs par carte, la maquette propose
  un champ `meta` ou `badges` et un `line-clamp-2`.
- **2026-10-29, migration en artifact** : le design system devient l'artifact
  https://claude.ai/artifact/1YqgqnqwrcJV9M2GZmusWi, mis au format (« Finish setting up »), complété
  des cartes de l'ancien projet (18 guidelines et kit) et de ses groupes d'origine, puis téléchargé en
  entier à la place de l'ancien export, anciens fichiers sous `archived/`. Aperçus `Effects` et
  `Patterns` renommés `EffectsCard` et `PatternsCard` : ils ne différaient des dossiers de sources
  `effects/` et `patterns/` que par la casse, que Windows ne distingue pas. 126 sous-éléments sans
  fiche (`CardTitle`, `DialogFooter`…) retirés de la liste des composants du bundle, un aperçu ajouté
  à chacun des 93 composants qui n'en avaient pas (817 fichiers). La maquette Espace Admin reste sur
  claude.ai/design, déplacement pas encore proposé sur le compte ce jour-là ; le site ferme le
  2026-12-14 (aide Anthropic « Move from standalone Claude Design to Claude »).
- **2026-11-11, migration de la maquette en artifact** : l'Espace Admin devient l'artifact
  https://claude.ai/artifact/8mEBAdNbDfbBf3tc6yYTPE, copie locale identique à l'octet près pour la
  page et les sources (422 fichiers aux mêmes chemins ; seuls diffèrent la signature d'export de 59
  icônes et le manifeste `_ds_src/_ds_manifest.json`, régénéré). Les sept logos d'entreprise de la
  maquette, chargés depuis `img.logo.dev`, ne s'affichaient plus dans l'artifact (hôte externe bloqué) :
  ils sont embarqués dans `assets/logos/` depuis le 2026-11-12.
