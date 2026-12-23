---
title: "DESIGN - Thibaud Geisler Portfolio"
description: "Design system : typographie, couleurs, librairies UI, mapping composants et conventions de style."
date: "2026-12-03"
keywords: ["design", "ui", "design-system", "typography", "colors", "animations", "layout", "dark-mode", "icons", "components", "spacing", "admin", "dataviz"]
scope: ["docs", "frontend"]
technologies: ["Next.js", "Tailwind CSS", "shadcn/ui", "Magic UI", "Aceternity UI", "ReUI", "Tiptap", "Motion", "next-intl"]
---

# 🎨 Identité Visuelle

## Typographie

### Police Principale

**Famille** : `Geist Sans`

**Source** : Google Fonts via `next/font/google`

**Usage** : corps de texte, UI générale, titres H2-H3, navigation, boutons

**Tokens** : `--font-sans`, plus `--font-heading` qui en est un alias hérité de shadcn, consommé par les titres de `Card`, `Sheet`, `Dialog`, `AlertDialog` et `Empty`

### Police Display (Secondaire)

**Famille** : `Sansation`

**Source** : locale (`next/font/local`, fichier partagé avec les images OG), `700` (Bold) uniquement

**Usage** : titres hero (H1), titres de cards des surfaces marketing, éléments de marque, logo, sections display marketing

**Tokens** : `--font-display`, exposé en classe `font-display`

### Police Monospace

**Famille** : `Geist Mono`

**Source** : Google Fonts via `next/font/google`

**Usage** : blocs de code, mois court et année aux deux bouts de la frise d'étude de cas (« janv. 2026 », « Jan 2026 »), la durée restant dans la grille de métadonnées, identifiants de l'admin (slug, colonne `#`, rang d'un tag, clé d'icône, dossier sous un aperçu d'asset)

**Tokens** : `--font-mono`, exposé en classe `font-mono`

### Scale Typographique

> Une seule taille signifie aucun palier responsive. Le cas échéant, le palier est indiqué à la suite.

| Usage | Taille | Poids | Classe Tailwind |
|-------|--------|-------|-----------------|
| H1 (display) | 2.25rem (36px), 3rem (48px) dès sm | 700 (Bold) | `font-display text-4xl font-bold tracking-tight text-balance sm:text-5xl` |
| H1 hero (landing) | idem, plus 3.75rem (60px) dès lg | 700 (Bold) | `lg:text-6xl` en override local sur le seul H1 du hero, pour l'impact marketing |
| H2 | 1.875rem (30px), 2.25rem (36px) dès sm | 600 (SemiBold) | `text-3xl font-semibold tracking-tight text-balance sm:text-4xl` |
| H3 | 1.5rem (24px) | 600 (SemiBold) | `text-2xl font-semibold tracking-tight` |
| Lead (paragraphe d'accroche sous un H1) | 1.25rem (20px) | 400 (Regular) | `text-xl` : taglines du hero et de `/a-propos`, chapô d'étude de cas |
| Subtitle (en-tête de page, texte de section) | 1.125rem (18px) | 400 (Regular) | `text-lg` : sous-titres centrés de `PageShell`, CTA final |
| Body | 1rem (16px) | 400 (Regular) | `text-base` |
| Small / Caption | 0.875rem (14px) | 400 (Regular) | `text-sm` |
| Libellé de champ | 0.875rem (14px) | 500 (Medium) | `text-sm font-medium` : `Label` d'un formulaire, libellé d'une ligne de vue détail, titre de la barre supérieure admin, titre d'un état vide, question et titre de proposition d'un fil de chat, en-tête de colonne d'une liste et tout bouton `sm` de l'admin. Ce dernier se règle une fois sur le `body` du layout admin, portails compris : le `sm` du registry (0.8rem) reste au site public |
| Aide et méta | 0.75rem (12px) | 400 (Regular) | `text-xs` en `text-muted-foreground` : aide persistante d'un champ, sous-titre de la première colonne d'une liste, date ou chiffre à droite d'une ligne de fiche rattachée, barre légale du footer |
| Compteur et rang | 10px | 500 (Medium) | `text-[10px]` : compteur d'un bouton de barre d'outils et d'un titre de card (`COUNTER_BADGE_CLASS`), rang d'un tag réordonnable en préfixe de son badge, en mono, sans pastille |
| Label (intitulé de section ou de donnée) | 0.875rem (14px) | 500 (Medium) | `text-sm font-medium tracking-[0.25em] text-muted-foreground uppercase` : stack, stats, signature de la landing, métadonnées d'étude de cas, sections de la sidebar admin, titres de bloc (`TitledBlock`). En `text-xs` sur les mois d'une liste de fiches rattachées et les colonnes du kanban. Constante `LABEL_CLASS`. Ajouter `text-balance` au-delà d'une dizaine de caractères, l'espacement large faisant vite déborder |
| Titre de card marketing | 1.5rem (24px) | 700 (Bold) | `font-display text-2xl font-bold tracking-normal` : cards services et projets. Taille fixe quel que soit le niveau du titre, d'où le `text-2xl` explicite |
| Display number (chiffre clé) | 3rem (48px), 3.75rem (60px) dès sm | 700 (Bold) | `font-display text-5xl font-bold text-primary sm:text-6xl` : chiffres des stats `/a-propos` |
| Titre d'écran (admin) | 1.5rem (24px) | 600 (SemiBold) | `font-sans text-2xl font-semibold tracking-tight` : `h1` d'`AdminPageShell`, des pages de formulaire, de l'en-tête de mission (nom du client), de la connexion et de l'écran d'accès refusé |
| Titre de section (admin) | 1.125rem (18px) | 600 (SemiBold) | `font-sans text-lg font-semibold tracking-tight` : `h2` d'un bloc sans card, « Suivi mission » de l'accueil admin |
| Titre de modale | 1.125rem (18px) | 600 (SemiBold) | `text-lg font-semibold`, porté par `AlertDialogTitle` et par `DialogTitle`, qui y ajoute `leading-none` |
| Titre de card et de panneau | 1rem (16px) | 500 (Medium) | `text-base font-medium`, valeur du registry (`CardTitle`, `SheetTitle`) : cards des formulaires admin, card « Actions du jour » de l'accueil admin |
| Markdown admin | 1.125rem (18px) à 0.875rem (14px) | 600 (SemiBold) pour les titres | `ADMIN_MARKDOWN_CLASS` : `#` en `text-lg`, `##` en `text-base`, `###` en `text-sm`, texte en `text-sm`. Même échelle dans l'éditeur Détails et en lecture dans la vue détail. Liste de tâches : la case seule, sans puce |

> `leading-sm` (token `--leading-sm`, 1.25rem soit 20px) nomme l'interligne de `text-sm`, que les composants du registry remplacent par `leading-snug`, `leading-normal` ou `leading-relaxed` : les composants de chat (`bubble`, `item`, `questionnaire`, `trace`) le posent pour que tout le fil se lise sur la même ligne de base.

> Les styles de base H1, H2 et H3 sont appliqués globalement via `@layer base` dans `globals.css` (mobile-first, palier `sm:` pour le desktop). Pas besoin de répéter ces classes sur chaque balise, sauf override ponctuel.

> `font-display` est appliquée par défaut sur H1 via `@layer base`, les autres niveaux utilisant Geist Sans.

> **Exceptions** : `font-display` s'ajoute aussi aux titres de cards marketing et aux H2 des sections de la landing, pour la cohérence éditoriale avec les H1 hero. Les H2 des autres pages, les pages de lecture (légales, case studies) et les pages internes (admin, formulaires) gardent Geist Sans. Le `tracking-tight` de la base corrige l'impression de relâchement des grandes tailles : à 24px il étrangle, d'où le `tracking-normal` de la card marketing.

> **Le niveau d'un titre suit la structure de la page, jamais son apparence.** Une card marketing est un cran sous le titre qui la précède : H2 quand elle suit le H1 de la page (`/services`, `/projets`), H3 quand elle vit sous un H2 de section (accueil). `ServiceCard` et `ProjectCard` prennent donc un `headingLevel` de leur appelant et gardent la même apparence dans les deux cas.

> **L'espace admin démarre un cran plus bas** : un titre d'écran de 48px pousserait la première ligne d'une liste dense sous la ligne de flottaison. Seule l'apparence descend, la balise suivant toujours la structure. Le poids reste 600, celui des titres d'écran et de modale ; les titres de card, de panneau et d'état vide gardent le 500 du registry, comme les libellés d'interface.

## Palette de Couleurs

### Tokens / Variables

> Valeurs en **OKLCH**, format de `globals.css` (convention shadcn/ui + Tailwind CSS v4), pour qu'un écart entre doc et code se voie à la lecture. Les trois nombres sont clarté, saturation, teinte.

| Token | Light | Dark | Usage |
|-------|-------|------|-------|
| `--background` | `oklch(1 0 0)` | `oklch(0.145 0 0)` | Fond de page |
| `--foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` | Texte principal |
| `--primary` | `oklch(0.53 0.04 140)` | `oklch(0.68 0.03 140)` | CTA, accent principal (vert sauge), filet d'un paragraphe d'accroche (`primary/60`), colonne Converti du kanban des actions |
| `--primary-foreground` | `oklch(1 0 0)` | `oklch(0.145 0 0)` | Texte sur primary |
| `--secondary` | `oklch(0.97 0 0)` | `oklch(0.269 0 0)` | Fond secondaire, identique à `--muted` |
| `--secondary-foreground` | `oklch(0.205 0 0)` | `oklch(0.985 0 0)` | Texte sur secondary |
| `--muted` | `oklch(0.97 0 0)` | `oklch(0.269 0 0)` | Fond atténué |
| `--muted-foreground` | `oklch(0.556 0 0)` | `oklch(0.708 0 0)` | Texte atténué, placeholders, projet archivé, colonne À faire du kanban des actions, glyphes des états pas commencés ou clos sans suite (§ Icônes) |
| `--accent` | `oklch(0.965 0.008 140)` | `oklch(0.28 0.03 140)` | Fond accent (teinte sauge très légère), dégradé `primary/20 → accent/20` d'un aperçu ou d'un logo manquant |
| `--accent-foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` | Texte sur accent |
| `--border` | `oklch(0.922 0 0)` | `oklch(1 0 0 / 10%)` | Bordures |
| `--input` | `oklch(0.922 0 0)` | `oklch(1 0 0 / 15%)` | Bordures inputs, plus contrastées que `--border` en dark |
| `--ring` | `oklch(0.53 0.04 140)` | `oklch(0.68 0.03 140)` | Focus ring (vert sauge) |
| `--destructive` | `oklch(0.53 0.16 25)` | `oklch(0.68 0.15 25)` | Erreurs, actions destructives, statuts négatifs (action refusée ou ignorée, revue hebdo mauvaise, run en échec), intérêt Hot d'un lead. Rouge brique, cf. § Couleurs Sémantiques |
| `--card` | `oklch(1 0 0)` | `oklch(0.205 0 0)` | Fond des cartes |
| `--card-foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` | Texte des cartes |
| `--popover` | `oklch(1 0 0)` | `oklch(0.205 0 0)` | Fond des popovers |
| `--popover-foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` | Texte des popovers |
| `--chart-1` | `oklch(0.42 0.05 140)` | `oklch(0.82 0.05 140)` | Première série de graphique, sauge profond : jours travaillés par mois de l'onglet CRA |
| `--chart-2` | `oklch(0.62 0.045 140)` | `oklch(0.64 0.045 140)` | Deuxième série, sauge clair. Réservé |
| `--chart-3` | `oklch(0.45 0.06 250)` | `oklch(0.8 0.06 250)` | Troisième série, ardoise profonde. Réservé |
| `--chart-4` | `oklch(0.65 0.055 250)` | `oklch(0.62 0.06 250)` | Quatrième série, ardoise claire. Réservé |
| `--chart-5` | `oklch(0.8 0 0)` | `oklch(0.48 0 0)` | Cinquième série, gris neutre. Réservé |

> Les huit `--sidebar-*` sont les tokens du composant Sidebar (§ Navigation). Les `--chart-*` colorent les séries des graphiques (§ Mapping Composants > Données chiffrées).

### Couleurs Sémantiques

> ℹ️ Tokens custom, non générés par shadcn/ui. Chacun a son `-foreground` dans `globals.css`, réservé : aucun texte ne se pose sur ces fonds (constaté le 2026-10-13).

| Token | Light | Dark | Usage |
|-------|-------|------|-------|
| `--success` | `oklch(0.55 0.11 148)` | `oklch(0.72 0.11 148)` | Succès : projet publié, action répondue, action convertie dans le calendrier, revue hebdo bonne, run terminé |
| `--warning` | `oklch(0.56 0.11 72)` | `oklch(0.76 0.11 72)` | Attention : projet en brouillon, action à faire dans le calendrier, revue hebdo moyenne, run en attente d'une réponse, intérêt Warm d'un lead |
| `--info` | `oklch(0.52 0.07 250)` | `oklch(0.72 0.07 250)` | État en cours : action faite, run en cours ; intérêt Cold d'un lead. Ardoise, pas un bleu franc |
| `--shine` | `oklch(1 0 0 / 0.95)` | `oklch(1 0 0 / 0.95)` | Reflet lumineux constant (BorderBeam, effets shimmer), volontairement non-thémé pour conserver l'effet de brillance en dark mode. Uniquement sur des surfaces `bg-primary`, invisible sur une carte claire |

> Contraintes à tenir si l'un de ces tokens bouge ou si un cinquième s'ajoute : **chroma entre 0,11 et 0,16** (sauf `--info`, à 0,07), au-delà la couleur crie à côté d'un accent à 0,04 ; `--success` en teinte **148**, qui se confondrait avec `--primary` en 140 ; `--info-foreground` sombre en dark, l'ardoise y étant claire.

### Règles

- ✅ Toujours référencer les couleurs par token CSS, jamais de valeur hex en dur dans les composants : un seul endroit à modifier par mode
- ✅ L'accent vert sauge est utilisé avec parcimonie : CTA, liens de contenu et liens externes, hover states, éléments de marque. Pas de surfaces d'interface entièrement vertes.
- ✅ Privilégier le contraste : le texte principal doit toujours avoir un ratio WCAG AA minimum (4.5:1)
- ✅ Graphiques (§ Mapping Composants > Données chiffrées) : leurs aplats échappent à la parcimonie du vert, ce sont des données. Deux clartés de sauge (teinte 140), deux d'ardoise (teinte 250, celle de `--info`), un gris pour fermer : la teinte sépare les familles de séries, la clarté l'intérieur d'une famille. `--chart-1` à `--chart-5` par position pour des séries de même nature, rampes nommées (`primary`, `info`) pour des natures différentes, rampe sémantique quand la couleur porte un sens. Au-delà de cinq séries, la queue se regroupe en « Autres ». Aplats à 3:1 sur le fond (WCAG 1.4.11), pas les 4,5:1 du texte
- ✅ Les gris neutres (`muted`, `border`) n'ont pas de teinte colorée : ils restent purement neutres pour renforcer l'impact du vert sauge quand il apparaît
- ✅ Une couleur garde sa teinte entre light et dark, sa clarté s'adaptant au fond : elle reste lisible sans devenir une autre couleur. Le chroma ne bouge qu'à la marge (`--primary` de 0.04 à 0.03, `--destructive` de 0.16 à 0.15), sauf `--accent`, à 0.008 en light et 0.03 en dark

## Formes

### Border Radius

**Base** : `--radius: 0.625rem` (10px), les variants sont dérivées proportionnellement via `calc()` (multiplicateurs).

| Token | Valeur | Usage |
|-------|--------|-------|
| `--radius-xs` | `0.125rem` → 2px | Défaut Tailwind, seul palier non dérivé de `--radius`. Réservé |
| `--radius-sm` | `calc(var(--radius) * 0.6)` → 6px | Badges et tags, lignes à cocher des panneaux, éléments d'un `Command`, logo de 16px |
| `--radius-md` | `calc(var(--radius) * 0.8)` → 8px | Boutons `sm` et `xs`, éléments de menu, tooltips, squelettes, aperçu d'asset, logo de 28px, pastilles sociales |
| `--radius-lg` | `var(--radius)` → 10px | Boutons et champs par défaut, popovers, menus, alertes, cards bento, image de 48px d'une vue détail |
| `--radius-xl` | `calc(var(--radius) * 1.4)` → 14px | `Card`, modales, états vides, sections larges, photo de `/a-propos`, colonnes du kanban, agenda |
| `--radius-2xl` | `calc(var(--radius) * 1.8)` → 18px | Couverture d'une étude de cas, bouton principal du hero |
| `--radius-3xl` | `calc(var(--radius) * 2.2)` → 22px | Cards hero, blocs display. Réservé |
| `--radius-4xl` | `calc(var(--radius) * 2.6)` → 26px | Surfaces décoratives très arrondies. Réservé |

> Convention shadcn/ui : modifier uniquement `--radius` pour ajuster proportionnellement toute l'échelle. Style arrondi doux, moderne et accueillant.

### Ombres / Élévation

| Token | Valeur | Usage |
|-------|--------|-------|
| `shadow-xs` | `0 1px 2px 0 rgb(0 0 0 / 0.05)` | Défaut Tailwind. Champs de l'éditeur markdown ; `radix-nova` cerne les autres d'un anneau |
| `shadow-sm` | `0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)` | Repos des cards en grille, onglet actif, barres flottantes de l'éditeur |
| `shadow-md` | `0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)` | Pastilles au hover, popovers, listes et menus (valeur `radix-nova`) |
| `shadow-lg` | `0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)` | Panneau latéral (`Sheet`), sous-menus, fenêtre flottante |
| `shadow-xl` | `0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)` | Cards au hover de la vitrine |

> Valeurs par défaut Tailwind CSS v4 (utilitaires renommés depuis v3 : `shadow-sm` → `shadow-xs`, `shadow` → `shadow-sm`). Les composants shadcn/ui utilisent des **bordures** (`--border`) par défaut ; seules leurs surfaces flottantes (popovers, listes, menus, panneaux latéraux) y ajoutent une ombre. Ailleurs, les ombres sont réservées aux composants custom ou aux effets de hover. En dark mode, privilégier les bordures et les différences de fond (`--card` vs `--background`) pour la hiérarchie visuelle.

## Dark / Light Mode

**Stratégie** : store maison `src/lib/theme.ts`. Pas `next-themes`, dont le thème reste périmé sous React 19 Activity

**Mécanisme** : CSS variables sur `:root` (light) et `.dark` (dark), classe posée sur `<html>` par le store `src/lib/theme.ts` (singleton `useSyncExternalStore` + script inline anti-FOUC). Tant que le visiteur n'a rien choisi, le mode se résout depuis `prefers-color-scheme`.

### Règles

- ✅ Le thème suit la préférence OS du visiteur tant qu'il n'a rien choisi, `'system'` étant la valeur de repli du store : approche inclusive, pas de surprise pour les visiteurs non-dev
- ✅ Le toggle dark/light est accessible depuis la navbar pour permettre de forcer un mode
- ✅ Le design doit fonctionner aussi bien en light qu'en dark (pas optimisé pour un seul mode)

---

# 📦 Librairies UI

## Outils & Discovery

### Mécanismes disponibles

| Type | Outil / Ressource | Usage |
|------|-------------------|-------|
| CLI | `pnpm dlx shadcn@latest` | Point d'entrée unifié discovery / audit / install pour tous les registries déclarés dans `components.json`. Détail des commandes dans le skill shadcn. |
| Skill | `.claude/skills/shadcn/` | Skill officiel shadcn auto-chargé : CLI reference complète, critical rules de composition, patterns officiels. Remplace la redocumentation locale des commandes CLI |

### Configuration projet

Voir `components.json` (racine projet) pour la déclaration des registries / namespaces. Installation via syntaxe namespace : `pnpm dlx shadcn@latest add @magicui/<component>`, `@aceternity/<component>`, `@shadcn/<component>`.

## Stack UI

| Librairie | Rôle | Périmètre |
|-----------|------|-----------|
| shadcn/ui | Composants fonctionnels (Radix UI + Tailwind) | Boutons, forms, modales, navigation, cards, tables, toute l'UI fonctionnelle. Style **`radix-nova`** (compact : contrôles à 32px, paliers `sm` 28px et `xs` 24px, `rounded-lg`, padding 10px), pour le site public comme pour l'admin. En changer impose de réinstaller tous les composants. Choix de shadcn/ui : [ADR-009](adrs/009-ui-system.md) |
| Magic UI | Effets visuels copy-paste | Enrichissements marketing : typographie animée, bento grid, marquee, bordure animée, bouton shimmer, bascule de thème |
| Aceternity UI | Effets visuels copy-paste | Effets hero premium : Background Ripple Effect, les candidats étant listés en § Mapping Composants > Post-MVP |
| ReUI | Composants absents du registry shadcn | Admin : `Kanban` (boards par statut : actions de prospection, chantiers d'une mission, Kanban de Dev) et `EventCalendar` (calendriers des actions et des revues hebdo), glisser-déposer par dnd-kit. Registry compatible shadcn CLI, déclaré dans `components.json` (`@reui` → `https://reui.io/r/{style}/{name}.json`) |
| Pages CMS Editor (Tiptap) | Éditeur markdown | Champ markdown de l'admin (Détails des fiches, étude de cas d'un projet), installé par URL depuis le registre shadcn de Pages CMS, hors des registries de `components.json` ([ADR-024](adrs/024-editeur-markdown-admin.md)) |
| Tailwind CSS | Styling utilitaire | Tout le styling, composition de classes |
| `@tailwindcss/typography` | Rendu markdown (plugin Tailwind) | Classes `prose` appliquées sur le markdown des case studies et des pages légales (`prose dark:prose-invert max-w-none`). Chargé via `@plugin` dans `globals.css` |
| `c15t` | Consent Management Platform | Bandeau RGPD et modale de préférences aux tokens du design system, widget Calendly bloqué tant que les cookies marketing sont refusés. Intégration : [knowledges/c15t.md](knowledges/c15t.md) |

> Magic UI et Aceternity UI sont **réservés aux surfaces marketing** du site public : l'espace admin n'en reprend que la bascule de thème, partagée avec la navbar. Il s'appuie sur shadcn/ui, complété par ReUI pour l'agenda et le kanban, que le registry shadcn n'a pas.

### Convention de structure

Chaque lib UI a son sous-dossier dans `src/components/` pour la séparation visuelle :

| Lib | Sous-dossier | Note |
|-----|--------------|------|
| shadcn/ui | `src/components/ui/` | Défaut shadcn CLI. Accueille aussi l'éditeur Pages CMS (`ui/editor/`) et des composants maison transverses (`FormField`, `LabeledText`, `LeadParagraph`, `MotionItem`, `StackedSkeleton`, `StatusDot`) |
| Magic UI | `src/components/magicui/` | Défaut Magic UI |
| Aceternity UI | `src/components/aceternity/` | Défaut Aceternity = `ui/`, customisé via `-p src/components/aceternity` ou `aliases` dans `components.json` |
| ReUI | `src/components/reui/` | Chemin posé par le registre, sans alias dans `components.json` : `Kanban`, `EventCalendar` et sa dépendance `IconStack` |

## Mapping Composants

> Une section par famille d'usage. Les composants **post-MVP** vivent dans la dernière section et rejoignent leur famille au moment de leur installation ; la section disparaît quand elle se vide.

### Navigation

| Catégorie | Composant | Librairie | Notes |
|-----------|-----------|-----------|-------|
| Navbar | Navbar, Mobile Menu | nav custom + shadcn/ui (Sheet) | `sticky top-0` + `backdrop-blur` + `border-b border-border`, contient logo, liens, sélecteur de langue et bascule de thème. Liens plats en `ul`/`li` avec état actif via `usePathname`, NavigationMenu écarté (pensé pour des menus à sous-panneaux). Sheet pour le menu mobile |
| Footer | Footer | composant maison | Layout custom sur toutes les pages publiques, séparé du contenu par un `border-t border-border`. Contient logo, tagline, localisation, réseaux sociaux, lien CV, lien vers l'autre langue, copyright avec SIRET et navigation légale (mentions, confidentialité, cookies) |
| Language Switcher | DropdownMenu + icône Globe (Lucide) + drapeaux (`country-flag-icons`) | shadcn/ui | Switch FR / EN dans la navbar, locale courante en `font-semibold` |
| Theme Toggle | AnimatedThemeToggler | Magic UI + store `src/lib/theme.ts` | Toggle dark/light dans navbar et barre supérieure admin, icône soleil ou lune (§ Composants Animés) |
| Filtres projets | ProjectFilters, tabs custom (boutons HTML + sémantique ARIA) | shadcn/ui tokens | Filtres client / personnel / tous sur `/projets`. Tabs custom avec `role="tablist"` + `role="tab"` + `aria-selected`. Style via tokens Tailwind (`border-primary`, `text-muted-foreground`) |
| Onglets contact | Tabs | shadcn/ui (Radix) | Bascule formulaire / Calendly sur `/contact`. L'onglet Calendly est monté en `forceMount` et masqué en CSS, pour que le widget ne se réinitialise pas à chaque bascule ; la `key={pathname}` remet l'onglet par défaut au changement de locale |
| Navigation admin | Sidebar | shadcn/ui | Repliable, gère le mobile nativement : logo vers `/admin` en tête, `BrandMark` une fois replié, `Tooltip` sur chaque item replié. Bordures `--sidebar-border` en tête (prolonge le filet de la barre supérieure) et en pied. Tiroir mobile : bouton de fermeture du `Sheet` réaffiché, le registry le masquant |
| Fil d'ariane | Breadcrumb, composé par `AdminBreadcrumb` | shadcn/ui | Chemin depuis la liste d'un écran admin jusqu'à toute page qui s'ouvre depuis elle : formulaire en création comme en édition, fiche en page. Il tient lieu de bouton de retour ; une page ouverte par le menu et une vue détail en modale n'en ont pas. `AdminBreadcrumb` prend une liste `{ label, href? }` : un maillon cliquable par entrée avec `href`, un `BreadcrumbPage` pour la dernière. En édition il vit dans le composant async, son dernier maillon portant une donnée chargée |
| Barre supérieure admin | Button `ghost` `icon-lg` | shadcn/ui | De gauche à droite à droite du titre : pastille des runs, Assistant, bascule de thème, menu du compte, tous à 36px sans infobulle. La pastille est toujours affichée ; son compteur (`Badge`) n'apparaît qu'avec un run actif, teinté `--info` quand un run attend une réponse, et ouvre le panneau des runs (§ Overlays) |
| Menu du compte admin | Avatar + DropdownMenu | shadcn/ui | Barre supérieure admin, à droite de la bascule de thème. Photo Google, deux initiales en secours, à 24px dans un bouton de 36px comme la bascule. Ouvre nom et email, puis les pages absentes de la navigation latérale (« Clés d'API »), chacune avec son icône, puis « Déconnexion ». La barre supérieure titre ces pages du libellé de leur entrée |

### Actions

| Catégorie | Composant | Librairie | Notes |
|-----------|-----------|-----------|-------|
| Boutons | Button | shadcn/ui | Variants `default`, `outline`, `ghost`, `secondary`, `destructive`, `link` ; taille `icon` pour les boutons à glyphe seul. `destructive` est une teinte `destructive/10` avec texte `--destructive`, pas un aplat rouge. Disposition dans un pied : § Conventions de Code > Règles |
| Bouton CTA hero | ShimmerButton | Magic UI | Hero de la landing uniquement, effet shimmer sur `--shine` |
| Téléchargement CV | DownloadCvButton | composant maison (Button) | Navbar, footer et `/a-propos`, en `variant="outline" size="sm"` dans les deux premiers |
| Connexion Google | GoogleSignInButton | composant maison (Button) | Seule action de la card de connexion admin, pleine largeur en `variant="outline" size="lg"`, logo Simple Icons en `data-icon="inline-start"`. `outline` : convention des boutons de connexion tiers |
| Actions de ligne | Button, composé par `RowActionButton` | shadcn/ui | `variant="ghost" size="icon-sm"`, glyphe seul sans `Tooltip`, l'`aria-label` nommant l'élément, 20px de large pour que les deux actions se lisent comme une paire dans la colonne de 64px que pose `actionsColumn`, la même dans toutes les listes, puis tuile d'asset. Le crayon mène à la page d'édition (`EditRowLink`) ou ouvre la modale (`EditRowButton`), la corbeille est le déclencheur par défaut de `ConfirmDeleteDialog` |
| Liens d'une étude de cas | Button + BorderBeam, composés par `CaseStudyLinks` | shadcn/ui + Magic UI | « Voir la démo » et « Voir le code » sur la ligne des badges de format, alignés à droite, passant sous les badges quand la largeur manque, rappelés en pied d'étude au-dessus du retour aux projets |
| Bouton de job | Button `outline` | shadcn/ui | À la taille des autres actions de son en-tête (`sm` dans une card). Pendant un run, le glyphe coloré de l'état (§ Icônes) remplace son icône, l'état suit le libellé en `--muted-foreground` et le clic ouvre le fil. Jamais de badge d'état à côté d'un bouton. Un job qui demande un choix ouvre au repos un `DropdownMenu` de ses choix (`JobMenuButton`), désactivé avec une infobulle quand il n'en a aucun. Au téléphone, réduit à son glyphe dans un en-tête (`CompactLabel`) |
| Run dans une fiche | Badge d'état de run dans un bouton nu | shadcn/ui | Ligne « Run » d'une vue détail (entreprise, lead, carte de Dev), aucune colonne en liste : le badge ouvre le fil du job ou du run de dev. Fond `--accent` sur le badge au survol (le bouton nu n'a pas de fond propre), anneau `--ring` au focus clavier |
| Création depuis une liste | Button + Link, composé par `CreateLinkButton` | shadcn/ui | `default` à icône `Plus` dans l'en-tête de page d'une liste dont la fiche s'édite en page (« Nouvelle opportunité »), réduit au « + » à droite du titre au téléphone comme tout bouton d'en-tête dont le libellé passe par `CompactLabel`, carré à la hauteur de son palier (32px, 28px en `sm`) sauf un bouton qui garde son compteur (« Colonnes », « Filtres ») ; `outline` `sm` dans l'en-tête d'une card, que la création ouvre une page ou une modale (« Nouvel entretien », « Nouvelle phase », « Nouveau chantier ») : une page sans liste (accueil, page Mission, fiche d'une expérience) ne porte aucun bouton de création `default` |

### Formulaires

| Catégorie | Composant | Librairie | Notes |
|-----------|-----------|-----------|-------|
| Champs | Input, Textarea, Label | shadcn/ui | Formulaire contact et formulaires admin. Texte saisi en `text-base` sous `md` et `text-sm` au-delà, pour `Input`, `Textarea` et la réponse libre du `Questionnaire` : iOS zoome au focus d'un champ de moins de 16px |
| Champ de formulaire | Label + contrôle, composé par `FormField` | composant maison | Libellé, contrôle, erreur sous le champ en `text-sm text-destructive`, puis aide persistante (§ Scale Typographique) citée par l'`aria-describedby` du contrôle (id `<champ>-help`). L'aide n'énonce jamais une évidence ni une unité, celle-ci passant dans le libellé (« Durée (mois) »). Formulaires admin et contact |
| Champ texte (admin) | `FormField` + Input ou Textarea, composés par `FieldInput`, `NumberField` et `TextareaField` | composant maison | Tout champ texte d'un formulaire admin, en page comme en modale : câble seul `aria-invalid` et `aria-describedby` (erreur, aide). Un `Select` d'énumération passe par `SelectField`, qui pose en première option la sentinelle « Non renseigné » dès que `noneLabel` est donné |
| Notes (admin) | `TextareaField`, composé par `NotesField` | composant maison | Marqueurs courts séparés par `|`, 200 caractères au plus : zone de texte de trois lignes au repos, dans la colonne droite d'une page de formulaire, compteur à droite de l'aide. Résumé d'une fiche, lu juste avant Détails en vue détail |
| Valeur en lecture seule | Input `readOnly`, composé par `ReadOnlyField` | composant maison | Champ grisé (`bg-muted text-muted-foreground`) plutôt qu'un texte, seul un champ étant labelable. Valeurs reprises d'un lead dans le mode « Depuis un lead » d'un contact : `MirroredField` les substitue à la saisie, qui reste montée et masquée |
| Valeur secrète affichée une fois | InputGroup + InputGroupInput `readOnly` + InputGroupButton | shadcn/ui | Valeur en `font-mono` dans le champ, bouton « Copier » à icône `Copy` dans l'addon de fin, toast à la copie, puis une `Alert` qui prévient que la valeur ne s'affichera plus. Clé d'API à sa création |
| Cases d'une énumération | Checkbox + Label, composés par `CheckboxGroupField` | shadcn/ui | Choix multiple parmi six valeurs au plus : types d'une entreprise ou d'un contact, formats d'un projet. Un `MultiSelectCombobox` à badges prend le relais au-delà, ou dès que la liste est appelée à croître même courte : domaines d'une clé d'API. Une case par valeur, son glyphe devant le libellé (§ Icônes), sur deux colonnes (trois dès `sm` pour les formats) |
| Sélecteur de personne | Combobox, composé par `PersonCombobox` sur `SingleSelectCombobox` | shadcn/ui | Option en nom puis entreprise en `text-muted-foreground`, sans suffixe de rôle, dans le sélecteur « Depuis un lead » aussi. « Aucun » en tête quand le champ est facultatif ; l'entreprise passe par `CompanyCombobox`, « Aucune » retirée quand elle est obligatoire |
| Formulaire en page | Card + Button, composés par `FormPage` dans `AdminFormPage` | composant maison | Pour une fiche à texte long et à cards rattachées ; une fiche courte (tag, signal, action, revue) et un élément de mission (phase, CRA, pièce, chantier) se modifient en modale (§ Overlays). Titre, Annuler et Enregistrer dans une barre (`FormBar`) collée en haut au défilement : 56px sur une ligne dès `lg`, filet bas une fois collée. Au téléphone, les actions tiennent sur une ligne, « Ne plus contacter » réduit à son glyphe (`CompactLabel`). 16px (`gap-4`) entre fil d'Ariane, barre et grille ; dès `lg`, colonne principale et colonne droite (`1.7fr` / `1fr`) collée sous la barre, à 72px du haut, sauf sur une fiche éditée sur place (expérience, projet de développement), dont les cards allongent cette colonne. Chaque card est une `FormCard`, le padding de page vient d'`AdminFormPage` |
| Contenu de Détails | `DetailsCard` | composant maison | Du texte libre seulement, bilan d'une expérience compris : une donnée qui a son champ ou sa fiche n'y figure jamais |
| Formulaire contact | Card + Input + Textarea + Button + Label | shadcn/ui | Une colonne : localisation et réseaux en tête, puis formulaire et Calendly en onglets (§ Navigation). Sans abstraction Form : validation Zod dans la Server Action, confirmation par toast |
| Champs à choix fermé | Select, Checkbox | shadcn/ui | `Select` pour une liste fermée d'une dizaine d'options au plus, validée par Zod côté serveur. Ouvert sous le champ, calé à gauche (`position="popper"`, `align="start"` par défaut), là où le registry l'ouvre par-dessus. Options d'une énumération par `EnumSelectItems` (§ Icônes). `Checkbox` : cases des filtres d'une liste, cochées sur toute la hauteur de leur ligne |
| Champ de recherche | Combobox (Popover + Command) | shadcn/ui | Composition, pas un composant du registry, pour plus d'une dizaine d'options. Panneau à la largeur du déclencheur (`w-(--radix-popper-anchor-width)`). Coche pilotée par `data-checked` sur `CommandItem`, `Command` rendant mal l'état sélectionné en `radix-nova` ([#9228](https://github.com/shadcn-ui/ui/issues/9228)). Sélection multiple : badges retirables sous le champ (`MultiSelectCombobox`, `ProjectTagsField` numéroté et réordonnable) |
| Choix entre deux catégories | RadioGroup | shadcn/ui | Deux options côte à côte, libellés en formes courtes de l'énumération (« Client » et « Perso »), le `Switch` étant réservé à un réglage appliqué à l'instant |
| Sélecteur de date | Popover + Calendar, composé par `DatePicker`, posé par `DateField` | shadcn/ui | Base de tout champ date de l'admin : déclencheur `outline` pleine largeur à l'icône calendrier, panneau calé à gauche, `locale` française et semaine commençant lundi (le registry rend en anglais). Le champ qui l'emploie fixe le texte vide, le format affiché, les jours désactivés, le mois ouvert et le libellé d'effacement |
| Date facultative | `DatePicker`, composé par `OptionalDateField` | shadcn/ui | Date seule effaçable depuis son panneau : assujettissement à la TVA, rencontre d'une personne, réponse à une action |
| Mois de démarrage | Popover + Button, composé par `MonthField` | shadcn/ui | Démarrage d'une opportunité, fin d'une expérience : le bouton des champs date ouvre une grille des douze mois sous une année à faire défiler, avec « Effacer » ; valeur `AAAA-MM` entière ou vide |
| Champ date et heure | `DatePicker` + Input, composé par `DateTimeField` | shadcn/ui | Date et heure d'un entretien, affichées « 01/12/2025 · 11:00 », le point médian séparant les deux comme toute paire de l'admin |
| Champ markdown (admin) | Editor, composé par `MarkdownEditorField` | Pages CMS Editor (Tiptap) | Détails des fiches et étude de cas d'un projet, saisie à la Notion, `format="markdown"`, images coupées ([ADR-024](adrs/024-editeur-markdown-admin.md)). Même échelle que la lecture en vue détail (§ Scale Typographique, Markdown admin). Hauteur de 8rem à 60vh selon le texte, puis défilement dans le cadre de l'éditeur. Menus en français, le menu « / » et le sélecteur de bloc gardant toutes les entrées de l'éditeur |
| Texte long bilingue (admin) | FormCard + Tabs, composés par `LocalizedTabsCard` | shadcn/ui (Radix) | `TabsList` dans l'action de la card (`CardAction` calée sur le bas), un panneau par langue monté en `forceMount` et masqué en CSS pour que les deux langues partent avec le formulaire, libellé du champ en `sr-only`. Puce `StatusDot` `warning` sur l'onglet d'une langue sans contenu, `destructive` sur celui d'une langue en erreur, ouvert de lui-même au retour du serveur. Titres et noms courts restent côte à côte, modales comprises |

### Cards et grilles

| Catégorie | Composant | Librairie | Notes |
|-----------|-----------|-----------|-------|
| Cards services | Card | shadcn/ui | Grille uniforme, 2 colonnes dès `md` puis 3 dès `lg`, focus contenu textuel (landing + /services) |
| Cards projets | BentoCard | Magic UI | Showcase visuel dans BentoGrid (landing + `/projets`) |
| Bento Grid | BentoGrid + BentoCard | Magic UI | Grille asymétrique et son conteneur : cards projets (landing + `/projets`) et stack `/a-propos`. Conteneur visuel seul (`rounded-lg`, bordure, `shadow-sm`), l'affordance de survol vivant sur l'élément cliquable |
| Table simple | Table | shadcn/ui | Données figées, ni tri ni pagination : table de la politique de confidentialité, sur le site public |
| Accueil admin | Card + `EmptyNote` + `AdminMonthCalendar` | shadcn/ui + ReUI | « Bonjour » et la date du jour en titre et sous-titre d'`AdminPageShell`, 24px entre les blocs. Card « Actions du jour » : compteur au format Compteur à côté du titre (§ Scale Typographique), une rangée cliquable par action (logo 16px, titre et personne tronqués, badge de canal, échéance en `--warning` aujourd'hui, `--destructive` en retard). Section « Suivi mission - `<année>` » : une carte cliquable par mission en cours, en pleine largeur quand elle est seule, en grille de deux colonnes dès `md` à partir de deux (logo 28px, client et badge « via `<ESN>` », rôle et rythme en `text-xs` muted, phase du jour précédée d'un `StatusDot` `success`, anneau `ProgressCircle` des jours consommés en haut à droite, leur compte dans son infobulle, puis sous un `Separator` les chantiers en cours, les points ouverts en `--warning` et l'état du CRA du mois) ; `EmptyNote` « Aucune mission en cours. » sans mission. Agenda du mois en lecture : actions, entretiens planifiés, CRA envoyés (couleur de la mission) et à envoyer (`--warning`), fins de phase (muted), 640px de haut |
| Table de liste (admin) | Table, Pagination | shadcn/ui | Composée dans `DataTable`. Table bord à bord dans sa `Card` : cellules de bord à 16px, autres à 8px. Un seul conteneur de défilement, borné à la hauteur de l'écran moins 256px, défile sur les deux axes : l'en-tête reste en haut ; dès `sm`, la colonne d'identité (première colonne, `#` comprise) reste à gauche et les boutons de ligne à droite, sur fond `--card`, sans filet (au téléphone, elles mangeraient la largeur qui défile). Toutes les colonnes s'affichent à toutes les largeurs, le téléphone défilant comme le bureau ; aucune colonne Run, l'état d'un run se lit par le glyphe à côté du nom (§ Références de fiche). Colonnes `table-fixed` (§ Conventions de Code > Règles), texte long tronqué, colonne d'identité en `TitleCell`. En-tête en `text-sm font-medium`, sur deux lignes au plus ; celui des boutons de ligne en `sr-only`. Se trient un nom, une date, un nombre et un niveau ordonné ; une autre énumération se filtre. Ligne de groupe `GroupRow` : « `<libellé>` - `<total>` » au registre Label sur `bg-muted/50`, la même dans une card ; `aria-sort` sur le `th`. Pied sous la card sur la rangée `xs` : compteur et lignes par page (5, 10, 25, 50, 100 ; 25 par défaut) à gauche, pager à droite ; `Select` reçoit le palier `xs`. Le clic d'une ligne ouvre sa vue détail, ou la page de la fiche quand celle-ci est une page (expériences, projets de développement) |
| Barre d'outils de liste | Input + Button + Popover + Checkbox + Badge, composés par `ListToolbar` et `OptionsPopover` | shadcn/ui | Au-dessus de la table d'une liste ou du Kanban de Dev, ou dans l'en-tête d'une card (chantiers, assets) : recherche à loupe (320px au plus), puis « Colonnes » et « Filtres » en `outline`, chacun avec son compteur en `Badge` `default`, tous à 32px. « Colonnes » reste aux listes en page, jamais dans une card ni sur un board. Un emplacement de fin, aligné à droite, reçoit la bascule de vue d'une card (Table et Board des chantiers) ou le sélecteur de période du Kanban de Dev. Au téléphone, une seule ligne : « Colonnes » et « Filtres » réduits à leur glyphe et leur compteur (`CompactLabel`), texte d'aide de la recherche raccourci à « Rechercher ». Panneaux en `align="end"` : blocs `TitledBlock` sur deux colonnes dès plus d'un élément, `Separator` entre axes, un bloc par rubrique quand l'axe en a (dossiers d'Assets), une `Checkbox` par valeur appliquée au clic, sans option « Tous », compteurs facettés ; pied « Réinitialiser » puis « Appliquer » (§ Conventions de Code > Règles, Pied d'action) |
| Sélection de lignes | Checkbox dans une colonne de 48px | shadcn/ui | Vue Sourcing des leads : une case par ligne, sans en-tête. Les actions de la sélection vivent dans l'en-tête de l'écran, désactivées sans sélection. Une ligne dont l'ajout tourne n'est plus sélectionnable : cellule vide, sans `EmptyValue` |
| Sélecteur de période | Select, composé par `PeriodSelect` | shadcn/ui | Choix unique avec valeur par défaut, `aria-label` « Période », au-dessus du kanban des actions et de la vue Revue des revues hebdo, et en fin de barre d'outils du Kanban de Dev, où il ne filtre que la colonne « Fait ». Largeur fixe de 200px dès `sm` ; au téléphone, celle de son libellé, ce qui laisse sa place à la recherche là où elle partage sa ligne (Kanban de Dev) |
| Card de connexion admin | Card + Separator | shadcn/ui | Centrée en `max-w-sm` sur `/admin/login`. En-tête centré : logo, `Separator`, titre à l'échelle admin, `CardDescription`. Contenu : avis d'erreur éventuel puis bouton de connexion |
| Lignes rattachées | Link + `TruncateTooltip` + Button, composé par `RelatedLinksList` sur `RelatedLinkRow` | composant maison | Une rangée par fiche : `marker` (glyphe de l'énumération en 14px ou point neutre), libellé en lien (une adresse externe, dépôt GitHub par exemple, s'ouvre dans un nouvel onglet), méta tronquée sous `TruncateTooltip`, puis à droite `trailing` (date ou chiffre en `tabular-nums`) et `actions` sans gap. Rangées groupées sous un en-tête de mois |
| Card à tableau (admin) | Card + Table + Button + Pagination, composés par `TableCard` | composant maison | Tableau court d'une page de fiche : titre, description d'une phrase au plus et bouton d'ajout `outline` `sm` à droite dans l'en-tête, table bord à bord dans `CardContent` (cellules de bord à 16px, autres à 8px) sans tri, qui défile horizontalement, état vide par `EmptyState`, `PaginationFooter` au-delà d'une page. Ligne cliquable hors de la colonne Actions, qui ouvre la vue détail ; en-tête de cette colonne en `sr-only`, comme dans une liste. Le corps (table, état vide, pagination) est `CardTable`, que la card Chantiers reprend sous sa barre d'outils. Phases contractuelles, chantiers et CRA de l'écran mission |
| Lignes d'éléments (admin) | `ItemRow` (`ItemLine`, `CheckLine`, `RowActions`, `ItemFields`, `ItemAddForm`, `EditableRow`, `InlineForm`) | composant maison | Une ligne par epic, tâche, point ouvert, note ou relevé, la même partout : à gauche la case à cocher ou le glyphe de l'élément, le texte, puis sa date au bord droit en `text-xs` `tabular-nums` muted. Fond `--accent` au survol ; au survol ou au focus, le crayon puis la corbeille remplacent la date, au toucher (`pointer-coarse`) ils la suivent. La corbeille demande confirmation dans un popover. Ajout au pied de la liste, sur une rangée : le texte (`ItemTextField`, qui grandit avec la saisie, validé par Entrée sauf une note), un champ court de 144px (date), puis « + » en `outline`. Le crayon remplace la ligne par les mêmes rangées, tout ce que l'élément porte (l'epic d'une tâche au champ court), ✕ en `outline` et ✓ en `default` au bout de la dernière : rien ne s'applique avant ✓, aucun menu ni modale |
| Liste repliable (admin) | Collapsible sur `ItemRow` et `TitledBlock` | shadcn/ui | Tâches d'un chantier, rangées par epic du plus récent au plus ancien, « Sans epic » en dernier ; sans epic, une liste simple. La ligne d'un epic replie ses tâches : chevron à gauche, avancement au bord droit, `circle-check` `--success` quand tout est fait. Un epic fini s'ouvre replié. Ses tâches sont en retrait, texte aligné sous son nom, `divide-y` entre deux epics |
| Notes datées (admin) | `DatedNotesBlock` sur `ItemRow` | composant maison | Fil d'un élément suivi dans le temps (chantier, expérience), texte en markdown `admin`, glyphe `sticky-note` muted. Elles suivent le contenu, juste avant les fiches rattachées ; une fiche du CRM n'en porte pas, ses actions et ses entretiens datent déjà son histoire |
| Fiches rattachées | Card, composé par `RelatedLinksCard` sur `RelatedLinksList` | shadcn/ui | Card d'une page de fiche, dans la colonne principale sous la card Détails, dans la colonne droite sous la card Projet sur la page d'un projet de développement. Le bloc de la vue détail reprend les mêmes lignes sans la card |
| Fiches rattachées avec création | Card + Button, composé par `RelatedCreateCard` | composant maison | Compose `RelatedLinksCard`, `PendingRelatedCard` (card vide, bouton d'ajout `outline` désactivé) et `CreateLinkButton` (« Nouveau … » en `outline` `sm`). Entretiens et opportunités d'un lead, entretiens d'une opportunité |
| Tableau kanban | Kanban | ReUI | **Headless**, cadre commun `StatusBoard` : colonne et carte composées en `Card` (colonne : icône du statut, libellé au registre Label, compteur en `Badge` `outline` ; carte `size="sm"`), contenu de la carte fourni par l'écran. Colonnes toujours de même largeur, à 8px l'une de l'autre : dès que le tableau dispose de 60rem (menu ouvert sur un écran de 1280px), elles se partagent sa place sans jamais déborder ; en dessous, 13.5rem chacune et défilement horizontal. Marges resserrées : 6px autour des cartes, 10px dans une carte et dans l'en-tête de colonne. Aucune poignée de colonne, ordre fixe, une colonne par statut. Carte : titre sur deux lignes au plus puis tronqué, relu au survol. Actions (vue d'arrivée de la section) : le tableau remplit la hauteur de l'écran sous l'en-tête, colonnes pleine hauteur même vides, cartes qui défilent dans leur colonne (`overflow-y-auto`, `no-scrollbar`), six colonnes dans l'ordre de l'énumération (Refusé avant Ignoré), personne puis date sous le titre. Chantiers d'une mission : dans leur card, à la hauteur de leur contenu, bornée à l'écran moins 256px comme une table de liste, les cartes défilant dans leur colonne au-delà, cinq colonnes dans l'ordre Backlog, En cours, Fait, En pause, Abandonné ; carte : titre et glyphe de priorité en haut à droite (§ Icônes), types en texte sur une ligne tronquée (`text-xs` muted), au pied la prise en charge, puis à droite les points ouverts, l'anneau des tâches et l'estimation. Kanban de Dev (vue d'arrivée de la section) : hauteur de l'écran comme Actions, cinq colonnes dans l'ordre Backlog, Prêt, En cours, En revue, Fait ; carte : titre et glyphe de priorité comme un chantier, « type · projet » en texte sur une ligne tronquée (`text-xs` muted), au pied le numéro, suivi de l'anneau des tâches de la session quand elle en tient une liste, puis à droite le badge d'état ; les deux pour un run actif, échoué ou arrêté (`RunStatusBadge`), rien une fois terminé |
| Agenda mensuel | EventCalendar, composé par `AdminMonthCalendar` | ReUI | Sur une surface `bg-card` cerclée comme une `Card`. Vue mois seule (`showViewSwitcher={false}`), grille affichée même vide, en français, semaine au lundi. Sur un écran calendrier, le mois tient dans la hauteur de l'écran sous l'en-tête (écran moins 196px, ce qui l'entoure dans la page, 480px au moins), sans défilement : une case pleine passe en « +N » sur sa propre ligne ; ailleurs l'appelant fixe sa hauteur. Une action ou une revue occupe une journée entière, sa pastille teintée par son statut (§ Couleurs Sémantiques) ; un entretien occupe son heure, en `--primary`. Pas de bouton « Ajouter » dans la barre ; tire `ScrollArea` (shadcn) pour ses surfaces défilantes |

### Badges

| Catégorie | Composant | Librairie | Notes |
|-----------|-----------|-----------|-------|
| Badges Tag (technos/infra/outils/expertises) | TagBadge | shadcn/ui + @icons-pack/react-simple-icons + lucide-react | `variant="secondary"` + `border-border` portée par le CVA comme pour les badges meta, casse normale (noms de marque). Renderer choisi selon le préfixe `tag.icon` : `"simple-icons:*"` (technos, infra, outils), `"lucide:*"` (expertises) ou `"custom:*"` (SVG maison). Cards projets, case studies et stack `/a-propos` |
| Badges Meta (format, entreprise, compteur, statut) | Badge, prop `meta` ; FormatBadges pour les formats | shadcn/ui | `meta` applique `uppercase tracking-wider` ; `variant="outline"`, `default` pour un état unique mis en avant. Logo de l'entreprise en 14px devant son nom. Une liste de badges en affichage s'arrête à trois puis « +N » en `outline` (`BadgeList`), muet sur la vitrine, relu au survol par `Tooltip` côté admin, qui ne nomme que les masqués. En liste, la colonne tient deux badges par rangée : trois badges et le « +N » font deux rangées au plus. Une vue détail et un champ d'édition les affichent tous |
| Valeur d'énumération | Badge + Lucide, composé par `EnumBadge` | shadcn/ui | Badge `secondary` d'une valeur d'énumération du CRM, son glyphe devant le libellé quand l'énumération en a (§ Icônes), sinon `labelBadge` ; en-tête de vue détail par `headerBadge`. Les badges d'en-tête (nature d'un projet, catégorie d'un tag) passent en `outline` `meta`, le statut d'un projet en puce `StatusDot`. Le même glyphe précède l'option d'un `Select` (`EnumSelectItems`). États d'un run : table § Icônes |
| Intermédiaire d'une mission | Badge `secondary` | shadcn/ui | « via `<ESN>` » à côté du client quand la mission a un client et un intermédiaire, rien pour une mission en direct ni quand l'intermédiaire est seul : en-tête de l'écran mission et card de suivi de l'accueil |

### Feedback et chargement

| Catégorie | Composant | Librairie | Notes |
|-----------|-----------|-----------|-------|
| Feedback | Toast | shadcn/ui (Sonner) | Confirmation formulaire, échec de déconnexion admin. Dans l'admin, `useSaveFeedback` pose le toast d'enregistrement, accordé à l'élément (« Action créée » à la création, « Action mise à jour » à la modification), celui d'erreur et celui d'une fiche supprimée entre-temps, qui ramène à la liste |
| Avis | Alert | shadcn/ui | Avis persistant en tête d'écran : refus de connexion admin, en `variant="destructive"` avec `ShieldBan` pour un compte refusé et `CircleAlert` sinon. Une erreur de champ reste sous son champ (§ Formulaires) |
| Chargement | Skeleton, StackedSkeleton, DataTableSkeleton | shadcn/ui + composants maison | `StackedSkeleton` empile des `Skeleton` aux hauteurs passées en props : fallback de `<Suspense>` des pages publiques et des sections de l'accueil, d'`AdminFormPage` et de l'écran Assets. `DataTableSkeleton` reprend la barre d'outils, la card et les lignes d'une table de liste admin, en fallback de ses écrans |
| État vide | Empty, composé par `EmptyState` | shadcn/ui | `EmptyState` rend l'état filtré et son bouton « Réinitialiser les filtres » (`outline`, `sm`) ; l'écran fournit icône, titre et texte de la base vide. Bordure pleine (`border-solid`), pas le `border-dashed` du registry, comme les autres surfaces admin ; aucune bordure dans une cellule de table |
| Bloc vide ou réservé | Empty, composé par `EmptyNote` | shadcn/ui | Une phrase en `text-muted-foreground` dans un cadre pointillé : bloc de l'accueil sans donnée (« Rien à faire aujourd'hui. ») ou bloc réservé à une section pas encore livrée |

### Overlays

| Catégorie | Composant | Librairie | Notes |
|-----------|-----------|-----------|-------|
| Panneau latéral | Sheet | shadcn/ui | Menu mobile, navigation admin au téléphone |
| Modales | Dialog, AlertDialog | shadcn/ui | `AlertDialog` pour confirmer une suppression ou une action de run, à la largeur du registry ; une modale de formulaire ou de lecture passe à 640px pour tenir deux colonnes. L'en-tête laisse 32px à la croix de fermeture, un titre long ne passe pas dessous. Pied en bandeau `muted/50` d'un bord à l'autre. La confirmation porte `TriangleAlert` (32px) en `text-destructive` dans `AlertDialogMedia`, sans tuile, titre et texte alignés à gauche. `ConfirmDeleteDialog` : titre qui nomme l'élément (« Supprimer « Agents IA » ? ») et bouton « Supprimer » |
| Agrandissement d'image | Dialog, composé par `ZoomableImage` | shadcn/ui | Vignette cliquable, image entière jusqu'à 80dvh de haut et pleine largeur moins les marges de la modale, bouton Fermer dans le coin haut droit de l'écran, légende sous l'image reprise de l'alt. Voile et contenu en thème sombre quel que soit le thème. Glyphe `Maximize2` dans le coin de la vignette, en pastille sombre translucide, visible au survol ou au focus sur un pointeur fin et en permanence sur écran tactile (`pointer-coarse`) |
| Formulaire en modale | Dialog, composé par `FormDialog` et `FormDialogForm` | shadcn/ui | Repart d'un formulaire neuf à chaque ouverture. Titre d'une modification nommant l'élément (« Modifier Agents IA »), description disant l'action (« Créer un tag pour catégoriser les projets. »). Plafond de `85svh` (`svh`, la barre d'URL mobile faussant `vh`) : champs sur deux colonnes qui défilent seuls dans `DialogBody`, en-tête et pied fixes. Pleine largeur pour un titre, une adresse, une sélection multiple ou un texte long. Pied Annuler et Enregistrer, à l'icône `Save` ; action secondaire (« Pré-remplir ») entre les deux, en `outline`, par `ActionFooter` comme dans une vue détail |
| Vue détail (admin) | Dialog, composé par `DetailDialog` | shadcn/ui | L'écran ne fournit que des données : image (`AssetTileLink`), titre, sous-titre, badges `outline` `meta` à droite du titre, sous lui au téléphone, blocs titrés (`TitledBlock`) séparés d'un `Separator`. Deux colonnes, pleine largeur pour un texte long ou une liste de fiches rattachées ; libellé au registre Libellé de champ (§ Scale Typographique). Pied « Fermer » et « Modifier » ; une action de run s'y pose selon § Conventions de Code > Règles, Pied d'action, confirmée par une `AlertDialog` propre (`ConfirmDeleteDialog` reste celui de la suppression). Un bloc sans donnée reste affiché, ses valeurs absentes rendues par `EmptyValue`. Seule exception à la pleine largeur réservée aux textes longs : l'URL d'une offre (bloc Source d'un candidat), qui s'y tronquerait. La fiche ouverte s'écrit dans l'adresse (`?detail=`), Retour remonte la chaîne des fiches ouvertes |
| Consentement cookies | ConsentBanner, ConsentDialog | `c15t` (`c15t/next`) | Bandeau au premier passage ; modale de préférences rouverte par « Gérer mes cookies » au footer (`OpenCookiePreferencesLink`), par la politique de confidentialité et par le widget Calendly bloqué (`OpenCookiePreferencesButton`). Tokens du design system rendus par `ConsentTheme` (layout serveur), parties ajustées par les slots de `src/components/cookies/consent-theme.ts`. Rendu aligné sur c15t 2 : filet `border` au-dessus du pied de la modale, boutons du pied qui rétrécissent au lieu de déborder, liens non soulignés (exception volontaire à la règle des liens : le texte du bandeau est court et le lien y est déjà en `text-primary`). Titre du bandeau et de la modale en `h2`, boutons d'accordéon dans la police du site, Geist |
| Panneau des runs | Popover, composé par `ActiveRunsPanel` | shadcn/ui | Sous la pastille de la barre supérieure : runs actifs (en attente de réponse, puis en cours, puis en file), puis échecs non relancés avec « Relancer » (`outline` `sm`). Une ligne : glyphe d'état, job ou type de run de dev, puis la fiche visée (« C-22 · <projet> » pour une carte) ; son clic ouvre le fil du run sans quitter la page. Hauteur de son contenu, 520px au plus et l'écran moins 80px, la liste défilant dedans. Vide : `EmptyNote` |
| Panneau contextuel | Popover | shadcn/ui | Ancré sur son déclencheur. Seul, `align="end"` sous une barre d'outils (filtres d'une liste), ou en composition (Combobox, sélecteur de date). Son pied suit celui d'une modale (§ Conventions de Code > Règles, Pied d'action) |
| Fenêtre flottante | `FloatingPanel` | composant maison | Non modale, déplacée par son en-tête, redimensionnée par ses coins bas. Ouverte à 380 × 520 sous l'en-tête, à droite (top 64, right 16), minimum 320 × 360, jamais au-dessus de `minTop` 56 (hauteur de l'en-tête admin), bornée au viewport y compris quand le navigateur rétrécit. `z-20` : sous les menus, popovers et modales (`z-50`). Échap la ferme, sauf si une modale ou un menu l'a déjà consommé. Ombre `shadow-lg` (surface flottante, § Ombres / Élévation). Porte l'assistant et le fil d'un job : badge d'état et, pendant un run, « Arrêter le run » (`ghost`, glyphe `octagon-x`) dans l'en-tête ; un état qui retient ou clôt le run (en file, échec, interrompu) s'écrit en `Marker`, glyphe coloré comme dans son badge |

### Données chiffrées

| Catégorie | Composant | Librairie | Notes |
|-----------|-----------|-----------|-------|
| Progression | `ProgressCircle` | composant maison (conventions Tremor) | Anneau de 20px, 16px sur une ligne de texte `xs` (pied d'une carte du board), sur un total connu : jours consommés sur jours vendus d'une phase (colonne Jours des phases, en haut à droite de la carte de suivi mission de l'accueil), tâches faites d'un chantier (colonne Tâches, tiret sans tâche ; au pied d'une carte du board, devant l'estimation), tâches de la session d'un run de dev (à droite du numéro de sa carte). Piste à 20 % de la couleur de l'arc, `--success` jusqu'au total, plein en `--warning` au-delà. Le chiffre vit dans son infobulle et son nom accessible (`FocusableTooltip`, focusable au clavier), jamais écrit à côté. SVG maison, pas une dépendance |
| Graphique | Chart | shadcn/ui (Recharts) | Dans une `Card` à titre et description. Aire : trait de 2px de la série sur un dégradé qui passe de 30 % à rien vers l'axe ; grille horizontale en tirets, sans axes ni traits de graduation, graduations en `--muted-foreground`, infobulle à libellé long (« septembre 2026 »). Jours travaillés par mois au-dessus de la table des CRA, du plus ancien au plus récent, carte absente sans CRA. Couleurs de série : § Palette de Couleurs > Règles |

### Contenu et texte

| Catégorie | Composant | Librairie | Notes |
|-----------|-----------|-----------|-------|
| Paragraphe d'accroche | LeadParagraph | composant maison | Filet `border-l-2 border-primary/60` + `pl-5` sur la tagline `/a-propos` et le chapô d'étude de cas |
| Texte à libellé | LabeledText | composant maison | Met en gras le libellé d'un paragraphe traduit jusqu'aux deux-points, au-delà de 30 caractères le texte est rendu tel quel. Utilisé sur `/a-propos` et dans les cards services, où le gras vit dans le composant plutôt que dans les fichiers de traduction |
| Typographie display | HyperText, WordRotate | Magic UI | Effets textes animés sur surfaces marketing (tagline hero scrambled, CTAs rotation de mots) |
| Number Ticker | NumberTicker, composé par NumberTickerStats | Magic UI | Chiffres clés animés sur /a-propos (années d'expérience, projets livrés, etc.) |
| Marquee | Marquee | Magic UI | Bande de logos de la stack qui défile sous le CTA final de la landing, avec fondu sur les bords |
| Rendu markdown | MarkdownContent | composant maison (`@tailwindcss/typography`) | Case studies et pages légales, classes `prose` et overrides `prose-h2` / `prose-h3` alignés sur la scale. Variante `admin` pour Détails en vue détail (§ Scale Typographique, Markdown admin). Titres : le contenu public part de `##` sous le `h1` de la page ; le markdown admin découpe ses sections en `#`, rendues en `h1` sous le titre de la fiche, accepté (admin mono-utilisateur, non indexé) |
| Texte tronqué (admin) | Tooltip, composé par `TruncateTooltip` | shadcn/ui | Toute cellule ou libellé tronqué (`truncate`) d'une liste ou fiche admin : pose un `Tooltip` seulement si le texte déborde réellement, réévalué au redimensionnement. Aucune cellule n'est rendue focusable |
| Valeur absente (admin) | `EmptyValue` | composant maison | Tiret cadratin en `text-muted-foreground`, rendu par `DataTable` et `DetailDialog` pour toute valeur `null`, jamais un tiret écrit par l'écran ; le tiret cadratin lui est réservé, un séparateur dans un libellé s'écrivant avec des deux-points |
| Adresse web, email et téléphone (admin) | `ExternalUrl` par `externalUrlLine`, `emailLine`, `phoneLine` | composant maison | Lien `text-primary` souligné au survol, une ligne tronquée relue au survol, en liste comme en vue détail : site, profil LinkedIn ou source dans un nouvel onglet, `mailto:` et `tel:` (chiffres et « + » seuls). Une valeur qui ne forme pas une adresse valide reste en texte simple |
| Bloc titré (admin) | `TitledBlock` | composant maison | Titre au registre Label puis contenu, sur deux colonnes dès plus d'un élément : blocs d'une vue détail, panneaux Filtres et Colonnes. Un compte discret (`meta`, « 2 sur 3 ») suit le titre sur sa ligne de base, en `text-xs` `--muted-foreground` : tâches faites d'un chantier, relevés déposés d'un CRA. Le bouton qui ajoute au bloc se pose au bord droit du titre, en `outline` `sm` (« Nouvel epic ») |

### Références de fiche (admin)

| Catégorie | Composant | Librairie | Notes |
|-----------|-----------|-----------|-------|
| Lien vers une fiche | `RecordLink`, composé par `CompanyLink`, `PersonRecordLink` et `PersonLink` | composant maison | Entreprise ou personne, la même en colonne (`companyCell`) et en vue détail : logo de l'entreprise en 16px, puis le nom, un seul lien vers sa vue détail. Sans fiche à ouvrir, la référence reste en texte simple. `PersonLink` ajoute un `Badge` `outline` à une personne opposée. Dans une ligne déjà tronquée (`StackedCell`), `InlineRecordLink` : le nom seul, souligné au survol. Tout nom d'une autre fiche se lie en liste : entreprise sous le nom d'une personne, apporteur et ESN, opportunité d'un entretien, correspondants et clients finaux en badges liés (`BadgeList`), projets publics et suivis d'une fiche l'un sous l'autre (`recordLinksCell`) |
| Première colonne d'une liste | `TitleCell` sur `StackedCell` | composant maison | Titre en `font-medium`, puis sous-titre choisi par la liste (§ Scale Typographique, Aide et méta), en mono pour un slug, visuel facultatif à gauche ; le logo, le slug et l'entreprise d'une personne n'ont pas de colonne propre, leads et contacts n'ayant pas de colonne Entreprise |
| Cellule sur deux lignes | `StackedCell` | composant maison | Une donnée et celle qui la précise dessous en Aide et méta, chaque ligne tronquée et relue au survol, plutôt qu'une colonne de plus : date puis heure (rien à minuit, heure inconnue), entretien puis opportunité, apporteur puis ESN (l'ESN seule sans apporteur), jours par semaine puis jours sur site (« 5 j », « 2 j site ») |
| État d'un run en liste | `RunGlyph` | composant maison | Glyphe d'état (§ Icônes) en ligne avant le nom, dans la première colonne des entreprises, des leads, du Sourcing et du journal des cartes de Dev : run actif ou dernier run échoué ou interrompu, rien une fois réussi. À 6px du nom, abaissé de 2px pour s'asseoir sur la ligne de texte. Nom accessible et infobulle portent l'état |
| Logo d'entreprise | `CompanyLogoTile` | composant maison | Pastille carrée à trois tailles : 16px devant une référence (`RecordLink`), 28px dans la première colonne (`TitleCell`, taille `md` du design system), 48px dans l'en-tête d'une vue détail. Image entière sur fond neutre, dégradé quand le logo manque, comme une tuile d'aperçu |
| En-tête d'une page de fiche | `RecordPageHeader`, `RecordHeading` sans les actions | composant maison | Vignette en 48px, nom de la fiche en seul `h1` suivi de ses badges, sous-titre fourni par la page, puis à droite les actions, qui passent entières à la ligne quand la place manque. Page Mission et fiche d'une expérience par `CompanyPageHeader` et `CompanyHeading` : logo, nom de l'entreprise, badge « via » `<ESN>`. Une fiche éditée sur place met ce titre dans la barre de son formulaire : expérience (état « en cours », `StatusDot` `success`, devant Annuler et Enregistrer), projet de développement (badge de statut) |
| Vignette à glyphe | `GlyphTile` | composant maison | Fiche sans image : glyphe muted sur fond `card` cerclé, aux tailles et rayons du logo d'entreprise, glyphe de 16px en 28px et de 24px en 48px. Projet de développement : logo GitHub avec un dépôt, `folder-kanban` sans |
| Fait de page (admin) | `FactCard` (`TextValue`, `StackedValue`, `RhythmValue`) dans `FactGrid` | composant maison | Card `sm` d'un fait court : libellé au registre Label, puis sa valeur et, dessous, une précision en `text-xs` muted ; une valeur absente en `EmptyValue`. `FactGrid` les range en grille auto, 180px au moins par carte, 16px d'écart : rangée de faits de la page Mission et de la fiche d'une expérience |
| Image d'une vue détail | `AssetTileLink` | composant maison | Logo d'une entreprise ou couverture d'un projet, en 48px à gauche du titre, cliquable vers son fichier dans Assets quand il existe, sans bloc Logo ni bloc Couverture dans le corps |

### Assets (admin)

| Catégorie | Composant | Librairie | Notes |
|-----------|-----------|-----------|-------|
| Grille d'assets | Card + Input + Popover + Checkbox + Empty + Pagination, composés par `AssetsBrowser` | shadcn/ui | L'écran Assets : même barre d'outils qu'une liste admin avec deux facettes (dossier rangé par domaine, nature image ou PDF), même état vide et même pied de pagination, mais une grille de tuiles à la place de la table : une colonne au téléphone, jusqu'à cinq en `xl`. Tous les fichiers du stockage y figurent. Chaque tuile porte ses actions de ligne (ouvrir, copier le chemin, supprimer) et sa rangée de rattachements, réservée sur toutes les tuiles : nom de la fiche qui l'utilise, `BadgeList` `singleRow` |
| Tuile d'aperçu | `AssetPreview` sur `AssetFrame` | composant maison | Vignette `aspect-video` bord à bord, puis nom du fichier tronqué sous `TruncateTooltip` et dossier parent. Sur l'écran Assets (`caption`) : nom d'origine, libellé du dossier. Image entière sur fond `muted`, dégradé `primary/20 → accent/20` pour un aperçu manquant, glyphe pour un PDF. La variante `row` pose la vignette à gauche du nom |
| Image d'asset | `AssetImage` | composant maison (`next/image`) | Construit l'URL selon la clé, route publique ou route gardée, sans optimisation `next/image` sur une clé gardée (rule `nextjs/images`) |
| Sélecteur d'asset | Dialog + Input + Pagination, composés par `AssetPicker` | shadcn/ui | Choix d'un fichier depuis un formulaire, sous un plafond de `85svh` : tuiles d'au moins 140px qui remplissent la modale de 640px, plutôt que les paliers de l'écran Assets, faits pour la largeur de la page. La grille défile seule, même pied de pagination, sans facettes. |
| Dépôt de fichier | Dialog + Tabs + Combobox + Input, composés par `AssetUploadDialog` dans `FormDialog` | shadcn/ui | « Pour » en `Tabs` (Projet, Entreprise, Site), puis la fiche (projet ou entreprise, `SingleSelectCombobox`) ou l'emplacement du site, et le nom du fichier côte à côte ; le chemin final en mono dessous, le dossier et le slug se déduisant de la fiche. Zone de dépôt `FileDropZone`. Bouton d'enregistrement en `Upload` |
| Zone de dépôt | `FileDropZone` | composant maison | Filet pointillé `border-input`, glisser-déposer ou sélecteur natif, formats et plafond annoncés en `text-xs` `text-muted-foreground` ; contour au survol selon § États des Composants. Le fichier part dans le `FormData` sous `file`, son contrôle reste côté serveur. Dans `AssetUploadDialog` et dans le bloc de la pièce d'une phase de mission |
| Fichier d'un formulaire | `AssetField` sur `AssetFrame` | composant maison | Logo d'une entreprise, couverture d'un projet : aperçu entier dans le cadre d'`AssetPreview`, sur fond neutre, nom du fichier dessous, puis la rangée de boutons : les façons de poser le fichier (choisir, récupérer depuis le site), puis « Retirer » en icône `X` à droite |

### Conversation (assistant et jobs)

> Mêmes composants pour l'assistant interne, le créateur de specs, le fil d'un job, celui d'un run de dev et le chatbot public ([ADR-027](adrs/027-composants-chat.md)). Libellés en props : français en dur dans l'admin, next-intl sur le site public. Fichiers du registry `radix-nova` réglés à l'échelle admin : interligne `leading-sm` (§ Scale Typographique) sauf `Attachment`, aucun `cursor-pointer` ni `cursor-default` livré (§ Conventions de Code > Règles). `InputGroup` (`ui/input-group.tsx`) est retouché en local : le groupe ne se grise que sur un champ désactivé, pas dès qu'un bouton interne l'est (envoi sans texte, micro indisponible) ; à reporter après toute réinstallation du composant (`shadcn add --overwrite`).

| Catégorie | Composant | Librairie | Notes |
|-----------|-----------|-----------|-------|
| Fil de conversation | Message, Bubble, MessageScroller, Marker | shadcn/ui (`message`, `bubble`, `message-scroller` sur `@shadcn/react`, `marker`) | Tour de la personne : `align="end"` et `Bubble` `muted`. Réponse de l'agent : sans bulle, texte markdown, `Trace` et `Item` posés dans `MessageContent`. `MessageScrollerContent` porte le padding, pas le viewport. `Marker` pour ce qui n'est pas un tour : page d'origine, séparateur, état qui clôt un run. `BubbleReactions` retiré, absent de la fiche |
| Saisie de message | Prompt Input (pattern AI Elements), sur Input Group (§ Formulaires) | shadcn/ui | Champ sous le fil : joindre et dicter en `outline` rond à gauche, envoyer en `default` à droite ; le micro reste enfoncé pendant la dictée (fond `--accent`, glyphe `--primary`), y compris au survol. Pendant la transcription du repli (dictée enregistrée puis transcrite par `agent-os`), le micro désactivé montre la roue du chargement (`Loader2Icon` animé, comme le toast `loading`) ; un micro indisponible porte l'infobulle « Dictée indisponible », un micro refusé le toast « Micro inaccessible ». Pendant qu'une question attend, ce qui s'y tape répond à la question en cours |
| Pièce jointe d'un message | Attachment (`AttachmentMedia`, `AttachmentTitle`, `AttachmentDescription`, `AttachmentAction`) | shadcn/ui (`attachment`) | `sm` dans l'addon `block-start` de la saisie : glyphe `file-text` (`image` pour une image), nom, format et taille, puis « Retirer <nom> » (✕ 14px, `ghost` `icon-xs`). États `uploading` (titre qui brille), `done`, `error` (cadre `--destructive`, raison en description). Dans un tour envoyé, glyphe et nom seuls, sous la bulle. Interligne `leading-tight` du registry : ses deux lignes de 12px |
| Questions de l'agent | Questionnaire | shadcn/ui (`questionnaire` sur `@shadcn/react`) | Questions posées une à une par l'agent : choix simple ou multiple, réponse libre, étapes. Stepper du créateur de specs. Échelle admin plutôt que les valeurs tactiles du registry : question au registre Libellé de champ, 8px avant ses choix ; choix, réponse libre, boutons et rangée d'actions à 32px, comme les contrôles `radix-nova`. Libellés des boutons passés en français en enfants (le registry les écrit en anglais) |
| Lignes d'état d'un fil | `Marker` | shadcn/ui | Reprise d'un quota épuisé : « reprise possible le <date et heure> » (`formatShortDateTime`), un quota hebdomadaire reprenant un autre jour. Confirmation d'une réponse ou d'un outil : « Le job reprend. » dans le fil d'un job, « L'assistant reprend. » et « L'assistant continue sans lui. » dans celui de l'assistant, « Le run reprend. » et « Le run continue sans lui. » dans celui d'un run de dev. Indicateur d'activité au pied du fil, texte seul en `shimmer` (« Le job travaille… », « L'assistant travaille… », « Le run travaille… ») : run en cours, aucune étape en cours, aucune question en attente, aucun texte depuis une seconde, flux non perdu |
| Fil d'un run de dev | `RunThreadFrame`, `Marker`, Card `sm`, Trace, Attachment | shadcn/ui | Dans l'ordre : origine (lien vers la carte), spec, card « Avancement » (« 2 sur 5 · depuis 1 h 42 », « · en 1 h 42 » une fois fini), sous-agents avec leur durée, dernier message seul, images montrées par la session, question ou accord, ligne d'état. Tâches (`RunProgressList`, reprise dans la fiche de la carte) : glyphe par état, rangées sous leur phase, son état dit aux lecteurs d'écran. En file : ni sous-agents, ni message, ni image. Image : vignette et légende d'`Attachment`, ouverte en grand dans un nouvel onglet |
| Étapes d'une session | Trace (`TraceLine`, `TraceIcon`, `TraceTitle`, `TraceDescription`) | shadcn/ui (`trace`, avec `collapsible`) | Appels d'outils, liste des tâches et agents lancés en parallèle, une ligne atténuée par étape ; `running` fait briller le titre, `error` le passe en `--destructive`, `pending` l'atténue. Détail repliable par `TraceCollapsible` |
| Proposition d'écriture | Item (`ItemHeader`) + Button `icon-sm` + Tooltip | shadcn/ui (`item`) | `ItemSeparator` retiré, absent de la fiche. Titre qui dit l'action, Refuser (✕, `outline`) puis Accepter (✓, `default`) à sa droite, détails dessous en pleine largeur. Tranchée, le glyphe de l'issue remplace les boutons : `circle-check` en `--success`, `circle-x` en `--destructive`, `repeat` en `--muted-foreground` et carte à 50 % d'opacité pour une remplacée, dès l'envoi d'une réponse tapée dans la saisie. Un accord d'outil prend la même carte, Refuser puis Autoriser |
| Réponse en streaming | Bulle markdown | composant maison (`react-markdown`, `remend`) | Markdown réparé à chaque morceau reçu, même rendu que `MarkdownContent`, hors images. Le message en cours se tape à vitesse régulière, chaque bloc reçu se révélant en 0,5 s (`useSmoothedText`) ; un message fini, l'historique, un rejeu et `prefers-reduced-motion` s'affichent entiers ; règles de sécurité dans l'ADR-027 |

### Effets visuels

| Catégorie | Composant | Librairie | Notes |
|-----------|-----------|-----------|-------|
| Hero effects | Background Ripple Effect | Aceternity UI | Fond du hero de l'accueil uniquement, grille de cellules qui ripplent au clic |
| Effets visuels enrichis | Border Beam | Magic UI | Enrichissement visuel des surfaces marketing, always-on aux emplacements que liste § Composants Animés |
| Entrée au scroll | MotionItem | composant maison (`IntersectionObserver`) | Props `index` (rang dans la rangée) et `className` : inséré dans une grille il en devient l'élément, les classes du parent (`col-span`, `h-full`) doivent lui être portées |

### Identité

| Catégorie | Composant | Librairie | Notes |
|-----------|-----------|-----------|-------|
| Logo | BrandLogo | composant maison (`next/image`) | Navbar, footer, menu mobile, connexion admin et rail admin, variante claire ou sombre selon le thème. 140px de base, 200px dès `md` par défaut (navbar, footer) ; fixé à 140px sur la connexion, où 200px dépasserait le titre de la card ; 180px dans le menu mobile ; 120px dans le rail, 150px dès `md`, valeurs du design system, dans les 175px utiles de son en-tête |
| Petit logo | BrandMark | composant maison (`next/image`) | Rail admin replié, à 24px : le logo horizontal ne tient pas dans ses 3rem |
| Réseaux sociaux | SocialLinks | composant maison (Simple Icons + Lucide) | Pastilles de 36px, la taille des boutons icône de la navbar (bascule de thème), en navbar mobile, footer et `/contact` |
| Localisation | LocationLine | composant maison (`country-flag-icons`) | Drapeaux FR et LU, puis une ligne Remote à glyphe `Globe`, sur `/contact` |

### Post-MVP (non installés)

> Chaque entrée rejoint sa famille ci-dessus au moment de son installation.

| Catégorie | Composant | Librairie | Notes |
|-----------|-----------|-----------|-------|
| Réglage appliqué à l'instant | Switch | shadcn/ui | Une bascule qui s'engage sans passer par « Enregistrer ». Un choix soumis par un formulaire reste un `RadioGroup` (§ Formulaires) |

## États des Composants

> Les composants shadcn/ui, Magic UI et Aceternity UI (Button, BentoCard, ShimmerButton, etc.) ont leurs états et animations **intégrés**. Les guidelines ci-dessous s'appliquent uniquement aux composants **custom** non-lib créés from scratch.

| État | Style / Comportement | Contexte |
|------|---------------------|----------|
| Hover (surfaces cliquables custom) | Léger scale `1.01` + ombre + transition `300ms ease-out` | Cards de la vitrine (`shadow-xl`), petits éléments type pastille (`shadow-md`) |
| Hover (surfaces custom non cliquables) | Contour porté à `primary/40`, transition `300ms ease-out`, la surface reste en place | Cards services et tuiles de stack |
| Hover (tuile ou zone cliquable admin) | Contour porté à `border-primary` | Image d'une vue détail, aperçu d'asset en ligne de vue détail, zone de dépôt d'un fichier |
| Hover (liens d'interface) | Transition couleur `150ms` vers `text-primary` | Navbar, indicateur de défilement du hero, entreprise d'une étude de cas |
| Hover (liens discrets) | Transition couleur `150ms` de `text-muted-foreground` vers `text-foreground` | Navigation légale du footer, retour d'une étude de cas, bande de stack du CTA final |
| Hover (liens soulignés) | Soulignement, couleur inchangée | Lien seul sur sa ligne en `text-primary`, lien vers une fiche admin en couleur du texte (§ Conventions de Code > Règles, Liens) |
| Actif (lien de navigation) | `font-semibold text-primary` ; `font-semibold` seul dans le sélecteur de langue ; filtre de `/projets` souligné (`border-b-2 border-primary`) en `font-medium text-foreground` | Item de la navbar correspondant à la route courante, locale courante du sélecteur, filtre courant |
| Ligne de table cliquable | `cursor-pointer`, contour de focus en retrait (`focus-visible:-outline-offset-2`) | Listes admin à vue détail |
| Glisser-déposer | Élément entier en `cursor-grab` : ligne d'une table réordonnable (son clic ouvre toujours le détail), carte de kanban et badge de tag, badge de tag saisi en `cursor-grabbing` à 40 % d'opacité. Cible : fond `bg-muted` sur une ligne de table, anneau `ring-2 ring-primary ring-offset-1` sur une colonne de kanban ou un badge de tag. Le dépôt s'enregistre au lâcher, Échap annule le geste | Listes à ordre éditable, kanban des actions, tags d'un projet |
| Sélection (tuile) | `border-primary bg-accent`, contour `primary/40` au survol d'une tuile non choisie | Tuiles du sélecteur d'asset |
| Loading | Skeleton pulse (`animate-pulse`) | Chargement de contenu dynamique (projets, etc.) |

---

# 🖼️ Icônes

**Librairie UI** : `Lucide React` (incluse avec shadcn/ui)

**Librairie logos** : `Simple Icons` via `@icons-pack/react-simple-icons` (logos techs, frameworks, réseaux sociaux)

**Librairie drapeaux** : `country-flag-icons` (sélecteur de langue, ligne de localisation)

**Règles** :
- Lucide pour toutes les icônes d'interface (flèches, menu, settings, mail, etc.)
- Simple Icons pour les logos de marques et technologies (Python, React, Docker, GitHub, etc.)
- `country-flag-icons` pour les drapeaux, que ni Lucide ni Simple Icons ne fournissent
- LinkedIn et Malt en SVG inline dans `src/lib/icons.tsx` : Simple Icons a retiré le premier pour raisons de licence et n'a pas le second
- Style stroke uniquement (Lucide) : pas de mix stroke/fill
- Taille cohérente par contexte : `16px` inline, `20px` UI standard, `24px` standalone, `32px+` décoratif
- Une icône inscrite dans un conteneur se dimensionne par rapport à lui et sort de cette grille : `12px` dans un badge, imposé par `Badge` via `[&>svg]:size-3!`
- Une énumération du CRM qui a sa table de glyphes Lucide (LinkedIn en logo de marque) les montre partout où sa valeur s'affiche : badge, option de `Select` (`EnumSelectItems`), case d'une grille de `Checkbox`, comme les emojis des selects Notion. Seul le panneau des filtres d'une liste reste en libellé seul : case, libellé et compteur y tiennent déjà la ligne. À l'inverse, la carte du board des chantiers, comme celle du Kanban de Dev, montre la priorité en glyphe seul, à 16px comme l'anneau des tâches de son pied, son libellé dans l'infobulle et le nom accessible (« Priorité : Haute ») : la carte est trop étroite pour un badge de plus. « Autre » n'en a pas ; une énumération sans table (taille, secteurs, zones) n'en reçoit pas : on n'invente pas de glyphe à une classification nominale. La table vit à côté des libellés de chaque domaine (`*_ICONS` près de `*_LABELS`), jamais dans l'écran
- Le type d'un outil de relevé (`COMPANY_TOOL_KIND_ICONS`) fait exception pour « Autre » : `calendar-check` pour Présence, `clock` pour Temps, `file-text` pour Autre, chaque relevé portant un glyphe devant son nom. Badge dans la fiche entreprise, glyphe seul devant le nom dans la modale et la colonne Relevés des CRA (libellé au survol et dans le nom accessible), où il remplace l'icône de lien. Un relevé manquant porte `triangle-alert` à sa place, glyphe et nom en `--warning`, « manquant » en infobulle et dans le nom accessible. Un relevé d'un outil retiré n'a plus de type et garde l'icône de lien
- L'état du journal d'une expérience ou d'un projet de développement ne montre que « Rempli » : `circle-check` en `--success`, en badge à glyphe (`JOURNAL_WRITTEN_BADGE`, libellé et glyphe ensemble). Un journal à écrire n'a ni libellé ni glyphe, la cellule reste vide (`EmptyValue`)
- Statut d'un projet de développement : Actif `circle-check` `--success`, Conception `circle-dashed` `--muted-foreground`, En pause `circle-pause` `--warning`, Archivé `archive` `--muted-foreground`
- Statut d'une carte de Dev : Backlog `circle-dot` `--muted-foreground`, Prêt `clipboard-list` `--primary`, En cours `circle-dashed` `--info` (celui d'un chantier en cours), En revue `eye` `--warning`, Fait `circle-check` `--success`
- Type d'une carte de Dev : Feature `sparkles`, Bug `bug`, Audit `shield-check`, Dette `wrench`, Docs `file-text`
- Une énumération d'état colore son glyphe par le token de son état, partout où sa valeur s'affiche (badge, colonne de kanban, option, pastille) : `--muted-foreground` pas commencé ou clos sans suite, `--info` en cours, `--success` abouti, `--primary` étape gagnée avant l'aboutissement, `--warning` en attente d'une action ou en pause, `--destructive` négatif ou abandonné. Le token colore le glyphe seul, jamais le texte ni le fond du badge (`tintedIcon`). Une catégorie ou un niveau (type, canal, format, contrat, mode de travail, intérêt, motivation) reste sans couleur, sauf la priorité d'un chantier ou d'une carte de Dev : basse `--info`, moyenne `--warning`, haute `--destructive`. L'état d'un run suit la même règle : le même glyphe sert le bouton de job, le badge d'une vue détail, la pastille et le panneau des runs, et `RunGlyph` dans les listes

| État de run | Glyphe Lucide | Token |
|-------------|---------------|-------|
| Pas lancé | `circle-dashed` | `--muted-foreground` |
| En file | `clock` | `--muted-foreground` |
| En cours | `loader-circle` | `--info` |
| En attente | `circle-pause` | `--warning` |
| Terminé | `circle-check` | `--success` |
| Échec | `circle-x` | `--destructive` |
| Interrompu | `octagon-x` | `--muted-foreground` |

---

# ✨ Animations & Motion

## Librairie(s)

| Librairie | Rôle | Périmètre |
|-----------|------|-----------|
| Motion (package `motion`, import `motion/react`) | Moteur d'animation sous-jacent des composants Magic UI | Jamais appelé directement dans le code applicatif |
| Magic UI | Text effects et effets visuels enrichis | HyperText, WordRotate, NumberTicker, Marquee, BorderBeam, ShimmerButton, AnimatedThemeToggler |
| Aceternity UI | Hero effects premium | Background Ripple Effect, hero de l'accueil |

## Principes Directeurs

- **Intensité** : `subtile`, chaque animation a un but fonctionnel (guider l'attention, confirmer une action)
- **Durée standard** : `200-400ms` pour tout ce qui déplace ou fait apparaître ; `150ms` pour les micro-transitions de couleur seule, défaut Tailwind ; `100ms` pour l'ouverture des popovers, menus et panneaux, valeur des composants shadcn. Les boucles always-on (BorderBeam, rebond, pulsation) gardent leur propre cycle
- **Easing** : `ease-out` (entrées), `ease-in-out` (transitions)
- **Intention** : renforcer la sensation de qualité et de fluidité sans distraire. Le contenu prime sur l'effet : 3 à 5 effets Magic UI par page au plus, la landing portant le plafond, un seul ShimmerButton. La bascule de thème de la navbar et le BorderBeam d'un projet en cours, qui suit les données, ne comptent pas
- **Périmètre** : les animations d'entrée au scroll sont réservées aux surfaces marketing (accueil, `/services`, `/projets`, `/a-propos`), les pages de lecture continue et le formulaire de contact affichant leur contenu directement
- **Accessibilité** : `prefers-reduced-motion` coupe l'entrée au scroll (hook maison de `MotionItem` sur `matchMedia`), les transitions de page (`@media` dans `globals.css`), le défilement doux et le rebond de l'indicateur du hero (`motion-safe:`), le contenu s'affichant sans fondu ni délai. Les effets Magic UI et Aceternity n'ont pas de garde

## Composants Animés

> Ce tableau ne liste que les animations **implémentées manuellement** (Motion, transitions Tailwind, CSS), sur des composants custom ou sur des composants shadcn non animés. Celles de Magic UI et d'Aceternity UI sont intégrées à leurs composants. `BorderBeam` et `AnimatedThemeToggler` font exception : l'animation vient de la lib, mais leurs emplacements et leurs paramètres sont une décision projet. Les transitions de survol et d'état actif vivent en § États des Composants.

| Composant | Type d'animation | Librairie | Trigger |
|-----------|-----------------|-----------|---------|
| Sections marketing | Fade-in + slide-up 20px, `400ms ease-out` | CSS + IntersectionObserver (`MotionItem`) | Scroll (viewport entry à 20%) |
| Cards en grille | Idem, en cascade `100ms` par colonne (`index % colonnes`, plafonnée à une rangée). Les trois premières cards, visibles sans défiler, s'affichent sans animation | CSS + IntersectionObserver (`MotionItem`) | Scroll (viewport entry à 20%) |
| Page transitions | Fondu croisé `200ms`, `ease-in-out` en sortie et `ease-out` en entrée | React `ViewTransition` | Changement de route. Porté par `PageShell` pour les pages qui l'utilisent, et par la landing pour elle-même |
| Indicateur de défilement du hero | Rebond (`animate-bounce`), coupé sous `prefers-reduced-motion` | Tailwind | Always-on |
| Étape en cours d'une étude de cas | Pulsation (`animate-pulse`) du point de la timeline, anneau `ring-primary/20` | Tailwind | Always-on |
| Bascule de thème | Échange soleil et lune, nouveau thème révélé en hexagone, `variant="hexagon"`, `duration=200ms` | Magic UI | Clic |
| Badge "En cours" (indicateur live) | BorderBeam rotation bordure, `colorFrom=var(--shine)`, `colorTo=transparent`, `borderWidth=2`, `duration=7s`, `size=30` | Magic UI | Always-on (signale les cards de projets actifs) |
| CTA "Voir la démo" (case study) | BorderBeam rotation bordure, `colorFrom=var(--shine)`, `colorTo=transparent`, `borderWidth=2`, `duration=7s`, `size=40` | Magic UI | Always-on (mise en valeur du CTA principal, uniquement sur bouton démo, pas github, en tête comme en pied d'étude) |
| Card service mise en avant | BorderBeam rotation bordure, `colorFrom=var(--primary)`, `colorTo=transparent`, `borderWidth=2`, `duration=7s`, `size=80` | Magic UI | Always-on (une seule card par grille services, pilotée par `SERVICE_HIGHLIGHTS`) |

---

# 📐 Layout & Espacement

## Structure de Page

| Élément | Valeur | Usage |
|---------|--------|-------|
| Container | `max-w-7xl mx-auto px-4 sm:px-6 lg:px-8` | 1280px max, padding responsive |
| Padding vertical de page | `py-8 lg:py-14` | porté par `PageShell` |
| Padding vertical du footer | `py-8 lg:py-12` | bloc principal ; barre légale en `py-6` |
| Espacement entre sections | `gap-16 sm:gap-20 lg:gap-24` | `PageShell`, toutes les pages sauf la landing |
| Espacement entre sections, landing | `gap-20 sm:gap-24 lg:gap-28`, plus `pb-20 sm:pb-24 lg:pb-28` en bas | rythme majoré d'un cran, porté par le `<main>` propre à la landing, qui laisse le hero déborder du container ; chaque section repose son propre container |
| Spacing pages documentaires | `space-y-12` sur le wrapper, `gap-6` entre sections coded, `prose-h2:mt-12 prose-h2:mb-6` sur le markdown | rythme serré pour la lecture continue (légales, case studies) |
| Rythme interne d'une section | `gap` uniforme, doublé avant un bloc d'un autre registre | CTA final : 32px entre titre, sous-titre et bouton, 64px avant la bande stack |
| Grid principal | CSS Grid ou Flexbox | selon le contexte, pas de librairie de grid externe |
| Container admin | pleine largeur moins la sidebar | sans `max-w-7xl` centré |
| Barre supérieure admin | `56px` | un cran sous les 64px de la navbar publique. L'en-tête du rail s'aligne dessus, et leurs deux bordures basses n'en forment qu'une |
| Rail de navigation admin | `13rem` (208px) | contre 16rem par défaut : « Actions prospection », le plus long libellé, occupe 127px des 152px laissés au texte (mesure du 2026-10-13). Se pose par `style` sur `SidebarProvider` ; le mobile garde la largeur du `Sheet` |
| Padding de page, admin | `px-4 py-6 md:px-6 lg:py-8` | porté par `AdminPageShell`, qui rend aussi le titre d'écran et son sous-titre. La densité prime sur le souffle |

## Responsive

> Approche : `mobile-first` (standard Tailwind CSS)

> L'espace admin y est soumis au même titre que les pages publiques : tables, kanban et formulaires se conçoivent mobile-first, l'outil devant rester utilisable au téléphone.

| Breakpoint | Notation Tailwind | Largeur | Changements clés |
|------------|-------------------|---------|------------------|
| Base | (défaut) | < 640px | Layout single column, navigation hamburger. Deux colonnes admises pour un bloc de contenu court (footer) |
| sm | `sm:` | ≥ 640px | Ajustements mineurs de spacing |
| md | `md:` | ≥ 768px | Grids 2 colonnes, navigation desktop visible |
| lg | `lg:` | ≥ 1024px | Grids 3 colonnes, layout final desktop |
| xl | `xl:` | ≥ 1280px | Container max-width atteint, espacement final |

---

# 🔧 Conventions de Code

## Composition de Styles

**Utilitaire** : `cn()` (shadcn/ui), fourni par le paquet `cn` et réexporté par `src/lib/utils.ts`, même sortie que `clsx` + `tailwind-merge`, pour composer les classes Tailwind sans conflit.

**Ordre d'application** : `layout → spacing → typography → colors → effects → responsive`

```typescript
// Exemple
<div className={cn(
  "flex flex-col gap-4",          // layout
  "p-6",                          // spacing
  "text-base font-medium",        // typography
  "bg-card text-card-foreground", // colors
  "rounded-lg shadow-sm",         // effects
  "md:flex-row md:gap-8"          // responsive
)}>
```

## Règles

- ✅ **`cn()` obligatoire** : toujours utiliser `cn()` pour composer les classes dans les composants React (permet le merge propre et l'override par props)
- ✅ **Composants shadcn** : toujours utiliser les composants shadcn/ui quand ils existent avant de créer un composant custom
- ✅ **Responsive** : écrire le style mobile d'abord, puis élargir avec `sm:`, `md:`, `lg:`
- ✅ **Liens** : un lien dans du texte courant porte `text-primary` et un soulignement permanent léger (`decoration-primary/40`, `underline-offset-4`), plein au survol. Un lien seul sur sa ligne garde la couleur et ne se souligne qu'au survol. Un lien vers une autre fiche de l'admin prend la couleur du texte, précédé de son visuel, souligné au survol : le vert reste aux liens qui sortent de l'admin. Les liens d'interface se distinguent par la couleur seule (§ États des Composants)
- ✅ **Valeurs numériques** : ce qui se compare (montants, quantités, taux, durées) s'aligne à droite en `tabular-nums`, en Geist Sans, le mono gardant ses usages (§ Police Monospace). Ce qui se lit comme une étiquette (années, dates, numéros de facture, identifiants) reste à gauche, une date gardant `tabular-nums`
- ✅ **Pied d'action** : un pied de modale, de panneau ou d'en-tête de formulaire ne porte qu'un seul bouton `default` sauge, celui de l'action principale, placé en dernier à droite ; le reste est `outline` ou `ghost` (« Réinitialiser » avant « Appliquer »), `destructive` pour une action qui interrompt ou abandonne. Une fiche ne montre que les actions que son état permet, jamais un bouton désactivé. Sur une carte de Dev : « Arrêter le run » pendant un run, « Abandonner » puis « Relancer » après un échec ou un arrêt, « Lancer » ou « Clôturer la feature » quand elle a de quoi, rien sinon. Le bouton d'enregistrement porte l'icône `Save` (`Upload` pour un dépôt)
- ✅ **Textes d'interface** : rédaction (libellés, vocabulaire, apostrophe) dans la rule `shadcn-ui/admin-textes` ; l'admin vouvoie, « Entreprise » nomme l'entreprise d'une personne partout (jamais « Société »), « Conservation » l'échéance de conservation d'un lead
- ✅ **Espacement des formulaires** : 16px (`gap-4`) entre les champs et entre les rangées, en modale comme en page
- ✅ **Champs courts** : deux champs courts d'une même card se posent côte à côte en `sm:grid-cols-2`
- ✅ **Ordre d'un formulaire** : aucun champ seul sur une demi-ligne (pleine largeur sinon), nom ou titre d'abord et avant le slug, puis rattachements, qualification, chiffres, dates, textes longs ; les formulaires semblables partagent la même grille
- ✅ **Largeur des champs** : tout contrôle de saisie occupe la largeur de sa colonne, texte, liste déroulante, recherche ou date, pour que les champs d'une rangée s'alignent. À poser explicitement, plusieurs contrôles du registry se dimensionnant sur leur contenu
- ✅ **Largeur d'une colonne de liste** : un multiple de 8, au plus juste entre l'en-tête (icône de tri comprise, deux lignes au plus) et le contenu des lignes à 95 %. Une colonne de badges tient ses deux badges les plus larges côte à côte, sans troncature ; un texte long garde un plafond et se tronque. Ces largeurs sont des minimums : une table qui déborde défile, une table qui tient dans l'écran répartit le surplus au prorata entre ses colonnes de données, les boutons de ligne gardant leurs 64px. Les largeurs vivent à côté de chaque table, les communes (`#`, Actions) dans `src/lib/admin/table-widths.ts`
- ✅ **Texte trop long** : ce qui ne tient pas dans sa colonne se tronque par une ellipse, relue au survol par `Tooltip` côté admin (§ Contenu et texte), muette sur la vitrine. Le `placeholder` fait exception, il doit tenir entier dans son champ
- ✅ **Curseur** : le curseur texte ne paraît que sur les champs de saisie, le pointeur sur ce qui se clique, la flèche partout ailleurs. Posé une fois en `@layer base` dans `globals.css`, jamais composant par composant

## Anti-Patterns

- ❌ **Couleurs en dur** : ne jamais utiliser `bg-green-600` ou `text-[#8FA68E]`, toujours passer par les tokens (`bg-primary`, `text-primary`)
- ❌ **CSS modules / styled-components** : tout le styling passe par Tailwind. Pas de fichiers CSS custom sauf cas exceptionnel (ex: animations keyframes complexes)
- ❌ **`!important`** : ne jamais utiliser `!important`. Si un style ne s'applique pas, corriger la cascade avec `cn()` ou revoir la structure du composant
- ❌ **Inline styles** : ne jamais utiliser `style={{}}` sauf pour des valeurs dynamiques calculées (ex: positions, dimensions variables)
- ❌ **Deux styles shadcn dans le même projet** : `components.json` ne porte qu'une valeur `style`, site public et admin partagent `src/components/ui/`. Maintenir deux jeux de composants pour différencier les surfaces est une sur-ingénierie

> **Exceptions admises** : les composants vendored (shadcn, Magic UI, Aceternity) gardent leurs valeurs d'origine, un `shadcn add --overwrite` les rétablirait ; le template OG passe par Satori, qui ne résout ni les variables CSS ni les classes ; le `themeColor` du viewport s'écrit en hex, le navigateur le lisant hors du CSS ; la largeur du rail admin passe par le `style` de `SidebarProvider`, seul moyen de poser sa variable `--sidebar-width` ; le store de thème injecte un `transition: none !important` éphémère le temps de la bascule ; sous `prefers-reduced-motion`, `globals.css` coupe en `!important` les animations des pseudo-éléments `::view-transition-*`, que le navigateur pose avec une spécificité qu'aucune classe ne bat.

---

# 🔗 Ressources

## Maquette et design system externes

- **Design system** : [Thibaud Geisler Design System](https://claude.ai/artifact/1YqgqnqwrcJV9M2GZmusWi), artifact Claude : composants, fiches d'usage, cartes et kit du site public. Synchronisé à la main depuis le dépôt, fait foi sur les composants
- **Maquette** : [Espace Admin](https://claude.ai/artifact/8mEBAdNbDfbBf3tc6yYTPE), artifact Claude : écrans de l'espace admin, fait foi sur l'apparence des écrans
- **Lecture locale** : copies de la maquette dans `.design-sync/maquette/` et du design system dans `.design-sync/design-system/` (mêmes chemins que leur artifact), ignorées par git, procédure dans `.design-sync/NOTES.md`. À refaire quand la maquette évolue : sa lecture distante est tronquée au-delà de 256 Kio, sans erreur

### Arbitrages

Écarts à la maquette ou au design system tranchés par le propriétaire. Ils priment sur eux pour tous les écrans. Un écart réaligné dans la source sort de cette liste : sa règle vit dans sa section.

- **Indicateurs d'un écran de liste** : `FactGrid` de `FactCard`, valeur neutre et glyphe coloré par son token devant le libellé, là où la maquette (`isFacturation`) colore la valeur en `--success` ou `--warning` sur des cards composées à la main. Décidé le 2026-12-22
- **Statut d'une pièce comptable** : `EnumBadge` à glyphe coloré par son token, comme toute énumération à état, là où la maquette (`isFacturation`, `isDeclarations`) affiche le libellé seul et calcule une couleur qu'elle ne rend pas. Décidé le 2026-12-22
- **Tableaux comptables** : `DataTable` avec groupes d'affichage (total dans l'en-tête de groupe) et pied de totaux sur la liste filtrée, au fond `bg-muted/50` de `TableFooter` comme la ligne de groupe, là où la maquette (`isFacturation`, `isDeclarations`) compose des `table` à la main. Décidé le 2026-12-22
- **ACRE** : ni colonne ni switch ACRE ; le taux de cotisations appliqué, ACRE compris, se lit dans le `Tooltip` du montant des cotisations, là où la maquette (`isFacturation`, `dlgFactForm`, vue URSSAF d'`isDeclarations`) montre une colonne Oui/Non et un switch par facture. Décidé le 2026-12-22
- **Factures liées d'une liste** : `BadgeList` sur une rangée (`max={1}`, premier numéro puis « +N »), alignée à gauche, là où la maquette (`isDeclarations`) centre trois numéros empilés. Décidé le 2026-12-22
- **Card « Fiches rattachées » vide** : la phrase seule de `RelatedLinksCard`, comme sur toutes les fiches, là où la maquette (`isDevProject`) pose un `EmptyNote` en cadre pointillé. Décidé le 2026-12-23
- **Toast d'enregistrement d'une fiche** : le titre seul (« Projet mis à jour »), là où la maquette (`isDevProject`) y ajoute le nom de la fiche. Décidé le 2026-12-23
- **Mise à jour d'une carte de Dev** : date et heure dans la colonne du journal, là où la maquette (`isKanban`) montre la date seule. Décidé le 2026-12-23
- **Anneau d'une carte de Dev** : à droite du numéro, au pied à gauche, le badge d'état restant seul à droite, gardé après un échec ou un arrêt tant que le run n'est ni relancé ni abandonné, là où la maquette (`isKanban`) le pose devant le badge et seulement pendant le run. Décidé le 2026-12-23
- **Pull request d'une carte de Dev** : absente du board, où le badge du run reste seul à droite du pied ; elle se lit dans la fiche, au journal et dans le fil du run, là où la maquette (`isKanban`) écrit son numéro devant le badge. Décidé le 2026-12-23
- **Facette « Projet » des cartes de Dev** : les seuls projets qui ont des cartes, au journal comme au board, là où la maquette (`isKanban`) les liste tous. Décidé le 2026-12-23

## Documentation Officielle
- [shadcn/ui](https://ui.shadcn.com)
- [Tailwind CSS](https://tailwindcss.com/docs)
- [Motion](https://motion.dev)
- [Lucide Icons](https://lucide.dev)
- [Simple Icons](https://simpleicons.org)
- [country-flag-icons](https://catamphetamine.gitlab.io/country-flag-icons/)

## Ressources Complémentaires
- [Magic UI](https://magicui.design) : effets visuels copy-paste (ADR-009)
- [Aceternity UI](https://ui.aceternity.com) : effets visuels copy-paste (ADR-009)
- [ReUI](https://reui.io) : registry compatible shadcn CLI, `Kanban` et `EventCalendar` pour les boards par statut et les calendriers de l'admin
- [Geist Font](https://vercel.com/font) : polices Geist Sans et Geist Mono (Vercel)
- [Sansation](https://fonts.google.com/specimen/Sansation) : police display, par Bernd Montag, sous licence OFL
