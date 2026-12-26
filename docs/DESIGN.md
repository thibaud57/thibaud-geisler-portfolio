---
title: "DESIGN - Thibaud Geisler Portfolio"
description: "Design system : fondations, librairies UI et rôle des composants."
date: "2026-12-03"
keywords: ["design", "ui", "design-system", "typography", "colors", "animations", "layout", "dark-mode", "icons", "components", "spacing", "admin", "dataviz"]
scope: ["docs", "frontend"]
technologies: ["Next.js", "Tailwind CSS", "shadcn/ui", "Magic UI", "Aceternity UI", "ReUI", "Tiptap", "Motion", "next-intl"]
---

# 🎨 Identité Visuelle

## Typographie

### Police Principale

**Famille** : `Geist Sans`

**Source** : Google Fonts

**Usage** : corps de texte, interface, titres H2 et H3

**Tokens** : `--font-sans`, exposé en classe `font-sans` ; `--font-heading` en est l'alias, lu par les titres des composants shadcn

### Police Display (Secondaire)

**Famille** : `Sansation`

**Source** : locale, `700` (Bold)

**Usage** : titres H1, titres de cards marketing, H2 des sections de la landing, logo

**Tokens** : `--font-display`, exposé en classe `font-display`

### Police Monospace

**Famille** : `Geist Mono`

**Source** : Google Fonts

**Usage** : blocs de code, identifiants (slug, clé, rang), repères de date d'une frise

**Tokens** : `--font-mono`, exposé en classe `font-mono`

### Scale Typographique

> Une seule taille signifie aucun palier responsive. Un palier s'indique à la suite de la taille.

| Usage | Taille | Poids | Classe / Style |
|-------|--------|-------|----------------|
| H1 | 2.25rem (36px), 3rem (48px) dès `sm` | 700 (Bold) | style de base de la balise, en `font-display` |
| H1 de hero | idem, 3.75rem (60px) dès `lg` | 700 (Bold) | `lg:text-6xl` sur ce seul H1 |
| H2 | 1.875rem (30px), 2.25rem (36px) dès `sm` | 600 (SemiBold) | style de base de la balise |
| H3 | 1.5rem (24px) | 600 (SemiBold) | style de base de la balise |
| Lead (accroche sous un H1) | 1.25rem (20px) | 400 (Regular) | `text-xl` |
| Subtitle (en-tête de page, texte de section) | 1.125rem (18px) | 400 (Regular) | `text-lg` |
| Body | 1rem (16px) | 400 (Regular) | `text-base` |
| Small / Caption | 0.875rem (14px) | 400 (Regular) | `text-sm` |
| Libellé d'interface (champ, en-tête de colonne, titre d'état vide) | 0.875rem (14px) | 500 (Medium) | `text-sm font-medium` |
| Aide et méta | 0.75rem (12px) | 400 (Regular) | `text-xs text-muted-foreground` |
| Compteur et rang | 10px | 500 (Medium) | `COUNTER_BADGE_CLASS` |
| Label (intitulé de section ou de donnée) | 0.875rem (14px), 0.75rem (12px) en en-tête de groupe | 500 (Medium) | `LABEL_CLASS` |
| Texte saisi dans un champ | 1rem (16px), 0.875rem (14px) dès `md` | 400 (Regular) | réglé dans `Input` et `Textarea` : iOS zoome sous 16px |
| Bouton `sm` | 0.8rem (12.8px) sur le site public, 0.875rem (14px) dans l'admin | 500 (Medium) | valeur de `radix-nova`, relevée une fois sur le layout admin |
| Titre de card marketing | 1.5rem (24px) | 700 (Bold) | `font-display text-2xl tracking-normal` |
| Chiffre clé | 3rem (48px), 3.75rem (60px) dès `sm` | 700 (Bold) | `font-display text-5xl sm:text-6xl text-primary` |
| Titre d'écran (admin) | 1.5rem (24px) | 600 (SemiBold) | `ADMIN_SCREEN_TITLE_CLASS` |
| Titre de section (admin) | 1.125rem (18px) | 600 (SemiBold) | `font-sans text-lg font-semibold tracking-tight` |
| Titre de modale | 1.125rem (18px) | 600 (SemiBold) | porté par `DialogTitle` et `AlertDialogTitle` |
| Titre de card et de panneau | 1rem (16px) | 500 (Medium) | valeur de `radix-nova` |
| Markdown de l'admin | 1.125rem (18px) à 0.875rem (14px) | 600 (SemiBold) pour les titres | `ADMIN_MARKDOWN_CLASS` |

**Interlignes** : défaut Tailwind de chaque taille, `leading-sm` (`--leading-sm`, 20px) sur les composants de chat pour que tout un fil se lise sur la même ligne de base

> La balise d'un titre suit la structure de la page, sa taille suit cette échelle : les cards marketing et l'espace admin gardent leur taille quel que soit leur niveau.

## Palette de Couleurs

### Tokens / Variables

| Token | Light | Dark | Usage |
|-------|-------|------|-------|
| `--background` | `oklch(1 0 0)` | `oklch(0.145 0 0)` | Fond de page |
| `--foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` | Texte principal |
| `--primary` | `oklch(0.53 0.04 140)` | `oklch(0.68 0.03 140)` | Vert sauge : CTA, liens de contenu, éléments de marque, étape gagnée d'un état ; jamais une surface entière |
| `--primary-foreground` | `oklch(1 0 0)` | `oklch(0.145 0 0)` | Texte sur primary |
| `--secondary` | `oklch(0.97 0 0)` | `oklch(0.269 0 0)` | Fond secondaire, identique à `--muted` |
| `--secondary-foreground` | `oklch(0.205 0 0)` | `oklch(0.985 0 0)` | Texte sur secondary |
| `--muted` | `oklch(0.97 0 0)` | `oklch(0.269 0 0)` | Fond atténué |
| `--muted-foreground` | `oklch(0.556 0 0)` | `oklch(0.708 0 0)` | Texte atténué, placeholders, état pas commencé ou clos sans suite |
| `--accent` | `oklch(0.965 0.008 140)` | `oklch(0.28 0.03 140)` | Fond de survol, teinte sauge très légère |
| `--accent-foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` | Texte sur accent |
| `--border` | `oklch(0.922 0 0)` | `oklch(1 0 0 / 10%)` | Bordures |
| `--input` | `oklch(0.922 0 0)` | `oklch(1 0 0 / 15%)` | Bordure des champs, plus contrastée que `--border` en dark |
| `--ring` | `oklch(0.53 0.04 140)` | `oklch(0.68 0.03 140)` | Anneau de focus |
| `--destructive` | `oklch(0.53 0.16 25)` | `oklch(0.68 0.15 25)` | Rouge brique : erreurs, actions destructives, état négatif ou abandonné |
| `--card` | `oklch(1 0 0)` | `oklch(0.205 0 0)` | Fond des cartes |
| `--card-foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` | Texte des cartes |
| `--popover` | `oklch(1 0 0)` | `oklch(0.205 0 0)` | Fond des popovers |
| `--popover-foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` | Texte des popovers |
| `--chart-1` | `oklch(0.42 0.05 140)` | `oklch(0.82 0.05 140)` | Première série d'un graphique, sauge profond |
| `--chart-2` | `oklch(0.62 0.045 140)` | `oklch(0.64 0.045 140)` | Deuxième série, sauge clair |
| `--chart-3` | `oklch(0.45 0.06 250)` | `oklch(0.8 0.06 250)` | Troisième série, ardoise profonde |
| `--chart-4` | `oklch(0.65 0.055 250)` | `oklch(0.62 0.06 250)` | Quatrième série, ardoise claire |
| `--chart-5` | `oklch(0.8 0 0)` | `oklch(0.48 0 0)` | Cinquième série, gris neutre |

### Couleurs Sémantiques

| Token | Light | Dark | Usage |
|-------|-------|------|-------|
| `--success` | `oklch(0.55 0.11 148)` | `oklch(0.72 0.11 148)` | État abouti. Teinte 148, pour ne pas se confondre avec `--primary` |
| `--warning` | `oklch(0.56 0.11 72)` | `oklch(0.76 0.11 72)` | État en attente d'une action ou en pause |
| `--info` | `oklch(0.52 0.07 250)` | `oklch(0.72 0.07 250)` | État en cours. Ardoise, pas un bleu franc |
| `--success-foreground`, `--warning-foreground`, `--info-foreground` | `oklch(1 0 0)` | `oklch(0.145 0 0)` | Texte sur un aplat d'état |
| `--shine` | `oklch(1 0 0 / 0.95)` | `oklch(1 0 0 / 0.95)` | Reflet des effets animés, non thémé, sur une surface `bg-primary` seulement |

> Neutres sans teinte. Une couleur garde sa teinte entre light et dark, seule sa clarté s'adapte. Un token d'état garde un chroma de 0,11 à 0,16 (`--info` à 0,07) : au-delà il crie à côté d'un accent à 0,04. Séries d'un graphique : la teinte sépare les familles, la clarté les séries d'une famille, aplats à 3:1 sur le fond.

## Formes

### Border Radius

| Token | Valeur | Usage |
|-------|--------|-------|
| `--radius` | `0.625rem` (10px) | Base dont dérivent tous les paliers, seule valeur à modifier |
| `--radius-xs` | 2px | Réservé |
| `--radius-sm` | 6px | Marqueur : badge, tag, ligne à cocher, petit logo |
| `--radius-md` | 8px | Petit contrôle : bouton `sm`, élément de menu, tooltip, squelette, vignette |
| `--radius-lg` | 10px | Contrôle et surface flottante : bouton, champ, popover, menu, alerte |
| `--radius-xl` | 14px | Posé dans la page : card, modale, état vide, colonne de kanban |
| `--radius-2xl` | 18px | Visuel marketing : couverture, bouton principal du hero |
| `--radius-3xl` | 22px | Réservé |
| `--radius-4xl` | 26px | Réservé |

### Bordures

| Rôle | Couleur | Classe / Style |
|------|---------|----------------|
| Champ | `--input` | `border border-input` |
| Filet de structure (barre, séparateur, pied) | `--border` | `border-border` |
| Card et modale | `--foreground` à 10 % | `ring-1 ring-foreground/10`, valeur de `radix-nova` |
| État vide d'une liste | `--border` | bordure pleine, pas le pointillé du registry |
| Bloc vide ou réservé | `--border` | pointillé du registry |
| Zone de dépôt | `--input` | bordure pointillée |

### Ombres / Élévation

| Token | Valeur | Usage |
|-------|--------|-------|
| `shadow-xs` | défaut Tailwind | Champ de l'éditeur markdown |
| `shadow-sm` | défaut Tailwind | Repos d'une card en grille, onglet actif |
| `shadow-md` | défaut Tailwind | Popover, liste, menu ; survol d'un petit élément cliquable |
| `shadow-lg` | défaut Tailwind | Panneau latéral, sous-menu, fenêtre flottante |
| `shadow-xl` | défaut Tailwind | Survol d'une card cliquable de la vitrine |

> Ombres réservées aux surfaces flottantes et au survol. En dark, la hiérarchie se lit par le fond (`--card` sur `--background`).

## Dark / Light Mode

**Stratégie** : `CSS classes`, classe `.dark` posée sur `<html>` par le store de thème du projet

**Par défaut** : préférence OS, bascule dans la navbar et dans la barre supérieure de l'admin

---

# 📦 Librairies UI

## Outils & Discovery

| Type | Outil / Ressource | Usage |
|------|-------------------|-------|
| CLI | `pnpm dlx shadcn@latest` | Discovery, audit et install pour tous les registries déclarés |
| Skill | `shadcn` | Contexte auto-chargé : CLI et règles de composition |

**Configuration projet** : `components.json` déclare les registries `@magicui`, `@aceternity` et `@reui`.

## Stack UI

| Librairie | Rôle | Périmètre |
|-----------|------|-----------|
| shadcn/ui | Composants d'interface | Toute l'UI fonctionnelle, site public et admin, en style `radix-nova` ([ADR-009](adrs/009-ui-system.md)) |
| Magic UI | Effets visuels | Surfaces marketing du site public ; l'admin n'en reprend que la bascule de thème |
| Aceternity UI | Effets de hero | Surfaces marketing du site public |
| ReUI | Composants absents du registry shadcn | Kanban et agenda de l'admin |
| Pages CMS Editor (Tiptap) | Éditeur markdown | Champs markdown de l'admin ([ADR-024](adrs/024-editeur-markdown-admin.md)) |
| Motion | Moteur d'animation de Magic UI | Jamais appelé directement |
| Tailwind CSS | Styling utilitaire | Tout le styling |
| `@tailwindcss/typography` | Rendu markdown | Contenus longs |
| `c15t` | Consentement cookies | Bandeau et modale de préférences ([fiche](knowledges/c15t.md)) |

### Convention de structure

| Lib | Sous-dossier | Note |
|-----|--------------|------|
| shadcn/ui | `src/components/ui/` | Défaut du CLI, éditeur markdown compris (`ui/editor/`) |
| Magic UI | `src/components/magicui/` | Défaut du registry |
| Aceternity UI | `src/components/aceternity/` | Customisé par le flag `-p` du CLI, son défaut étant `ui/` |
| ReUI | `src/components/reui/` | Chemin posé par le registry |
| Composants partagés | `src/components/ui/`, `src/components/layout/`, `src/components/markdown/` | Communs au site public et à l'admin |
| Composants partagés de l'admin | `src/components/features/admin/{form,display,table,detail,board}/` | Cadres communs à tous les domaines de l'admin |
| Composants d'un domaine repris ailleurs | `src/components/features/<zone>/<domaine>/` | Restent dans leur domaine d'origine |

## Composants

> Une ligne par composant de librairie employé ou par composant partagé du projet, rangée par famille d'usage.

### Cadres de page

| Usage | Composant | Source | Quand le prendre |
|-------|-----------|--------|------------------|
| Page publique | `PageShell` | partagé | Toute page publique sauf la landing, qui porte son propre rythme |
| Page de l'admin | `AdminPageShell` | partagé | Titre d'écran, sous-titre et actions d'en-tête |
| Écran de liste de l'admin | `AdminListPage` | partagé | En-tête, bouton de création et squelette de chargement |
| Formulaire en page | `FormPage` dans `AdminFormPage` | partagé | Fiche à texte long ou à cards rattachées ; une fiche courte s'édite en modale |
| Page de fiche à deux colonnes | `FormColumns` | partagé | Contenu au centre, cards de contexte à droite, en saisie comme en lecture seule |
| Card d'un formulaire | `FormCard` | partagé | Toute card d'un formulaire en page |
| En-tête de card | `CardHeading` | partagé | Titre, description, action et barre d'outils d'une card |
| En-tête d'une page de fiche | `RecordPageHeader` (`CompanyPageHeader`) | partagé | Vignette, nom en seul `h1`, badges, actions à droite |
| Gestes d'une page de fiche | `HeaderActions` | partagé | Actions de son en-tête, réduites à leur glyphe au téléphone |
| Bloc titré | `TitledBlock` | partagé | Titre au registre Label, compte discret et bouton d'ajout au bord droit |

### Navigation

| Usage | Composant | Source | Quand le prendre |
|-------|-----------|--------|------------------|
| Barre de navigation publique | `Navbar`, `MobileMenu` | partagé | |
| Pied de page public | `Footer` | partagé | |
| Sélecteur de langue | `LanguageSwitcher` | partagé | |
| Bascule de thème | `ThemeToggle` (`AnimatedThemeToggler`, Magic UI) | partagé | |
| Navigation de l'admin | `AdminSidebar` (`Sidebar`) | partagé | |
| Barre supérieure de l'admin | `AdminHeader` | partagé | |
| Menu du compte | `AdminUserMenu` | partagé | Porte les pages absentes de la navigation latérale |
| Fil d'ariane | `AdminBreadcrumb` | partagé | De la liste à toute page ouverte depuis elle : il tient lieu de retour |
| Onglets | `Tabs` | shadcn/ui | Vues d'un même contenu |
| Menu de choix ou d'actions | `DropdownMenu` | shadcn/ui | |

### Actions

| Usage | Composant | Source | Quand le prendre |
|-------|-----------|--------|------------------|
| Action principale | `Button` `default` | shadcn/ui | Une seule par pied ou en-tête, en dernier à droite, icône `Save` pour enregistrer |
| Autre action | `Button` `outline` ou `ghost` | shadcn/ui | |
| Action qui interrompt ou abandonne | `Button` `destructive` | shadcn/ui | Teinte `destructive/10` et texte `--destructive`, pas un aplat |
| Bouton à glyphe seul | `Button` `size="icon"` | shadcn/ui | Nommé par `aria-label` |
| Appel à l'action du hero | `ShimmerButton` | Magic UI | Un seul par page |
| Téléchargement du CV | `DownloadCvButton` | partagé | |
| Connexion par un tiers | `GoogleSignInButton` | partagé | `outline`, convention des boutons de connexion tiers |
| Actions d'une ligne | `RowActionButton` (`EditRowLink`, `EditRowButton`, `OpenRowLink`, `ExternalRowLink`) | partagé | Crayon puis corbeille, ou le seul lien vers l'écran qui porte une ligne en lecture seule, glyphe seul nommé par `aria-label` |
| Création depuis une liste | `CreateLinkButton` | partagé | `default` dans l'en-tête d'une liste à fiche en page, `outline` `sm` dans une card |
| Création en modale | `CreateButton` (`HeaderCreateButton`) | partagé | Fiche courte ; dans l'en-tête, le bouton attend ses données sans bloquer la page |
| Libellé d'un bouton d'en-tête | `CompactLabel` | partagé | Bouton réduit à son glyphe au téléphone |
| Lancement d'un job | `JobButton`, `JobMenuButton` | partagé | Glyphe d'état pendant le run, jamais de badge à côté ; menu quand le job demande un choix |

### Formulaires

| Usage | Composant | Source | Quand le prendre |
|-------|-----------|--------|------------------|
| Champ : libellé, contrôle, erreur, aide | `FormField` | partagé | Tout champ, du site public comme de l'admin |
| Contrôle de saisie | `Input`, `Textarea`, `Label` | shadcn/ui | Posés par `FormField` |
| Champ texte de l'admin | `FieldInput`, `NumberField`, `TextareaField` | partagé | En page comme en modale |
| Notes courtes d'une fiche | `NotesField`, `NotesCard` | partagé | Marqueurs courts, 200 caractères au plus |
| Texte libre d'une fiche | `DetailsCard` | partagé | Jamais une donnée qui a son champ ou sa fiche |
| Valeur en lecture seule | `ReadOnlyField` | partagé | Champ grisé plutôt qu'un texte, seul un champ étant labelable |
| Valeur reprise d'une autre fiche | `MirroredField` | partagé | La saisie reste montée, masquée |
| Champ à bouton intégré | `InputGroup` | shadcn/ui | Valeur à copier, saisie de message |
| Liste fermée | `SelectField`, `OptionSelect` | partagé | Une dizaine d'options au plus, « Non renseigné » en tête d'un champ facultatif |
| Options d'une énumération | `EnumSelectItems` | partagé | Dans tout `Select` d'énumération, glyphe devant le libellé |
| Zone géographique | `ZoneSelect` | partagé | |
| Recherche dans une longue liste | `SingleSelectCombobox`, `MultiSelectCombobox` | partagé | Au-delà d'une dizaine d'options ; badges retirables en sélection multiple |
| Choix d'une personne, d'une entreprise | `PersonCombobox`, `CompanyCombobox` | partagé | |
| Choix d'un projet de Dev | `DevProjectCombobox` | partagé | Modale d'une carte, d'un audit ou d'une session ; retrouvé par son nom ou son dépôt |
| Refus qui porte sur tout le formulaire | `FormError` | partagé | En dernier dans le corps d'une modale, amené à la vue ; une erreur de champ reste sous son champ |
| Choix multiple court | `CheckboxGroupField` | partagé | Six valeurs au plus ; `MultiSelectCombobox` au-delà ou si la liste doit croître |
| Case à cocher | `Checkbox` | shadcn/ui | Filtres d'une liste, cases d'un groupe |
| Choix entre deux catégories | `RadioGroup` | shadcn/ui | Choix soumis par un formulaire |
| Réglage appliqué à l'instant | `Switch` | shadcn/ui, prévu | Bascule qui s'engage sans « Enregistrer » |
| Date | `DateField` (`DatePicker`) | partagé | Tout champ date de l'admin |
| Date facultative | `OptionalDateField` | partagé | Date effaçable depuis son panneau |
| Mois | `MonthField` | partagé | Valeur au mois près, effaçable |
| Texte markdown | `MarkdownEditorField` | partagé | Tout texte markdown de l'admin |
| Texte long bilingue | `LocalizedTabsCard` | partagé | Un onglet par langue, puce d'état sur une langue vide ou en erreur |
| Fichier d'une fiche | `AssetField` | partagé | Logo, couverture : aperçu, puis choisir ou retirer |
| Zone de dépôt | `FileDropZone` | partagé | Glisser-déposer ou sélecteur natif ; `multiple` quand l'appelant tient la liste des fichiers, sinon un seul, que le suivant remplace |
| Ligne retirable d'une saisie | `RemovableAttachment` (`PromptAttachmentItem`) | partagé | Pièce ou adresse jointe, tant que la saisie n'est pas partie |
| Ligne d'une pièce ou d'une adresse | `AttachmentRow` (`PromptAttachmentItem`) | partagé | Source déjà envoyée, à relire sans la retirer |

### Cards et grilles

| Usage | Composant | Source | Quand le prendre |
|-------|-----------|--------|------------------|
| Conteneur de contenu | `Card` | shadcn/ui | |
| Grille de mise en avant | `BentoGrid`, `BentoCard` | Magic UI | Surfaces marketing |
| Données figées | `Table` | shadcn/ui | Sans tri ni pagination |
| Liste de l'admin | `DataTable` | partagé | Toute liste : tri, colonne d'identité figée, groupes, pied de totaux, pagination, clic vers la fiche |
| Ligne de groupe d'une liste | `GroupRow` | partagé | Seulement quand le groupe porte un total ou un ordre utile (année comptable, client, phase, constats à traiter d'un projet) ; sinon une colonne |
| Pied de pagination | `PaginationFooter` | partagé | Sous toute liste paginée |
| Barre d'outils d'une liste | `ListToolbar`, `OptionsPopover` | partagé | Recherche et « Filtres » ; « Colonnes » sur une liste en page seulement |
| Filtres à facettes hors `DataTable` | `FacetToolbar` (`FacetFilter`) | partagé | Liste rendue sans `DataTable` : le même bouton « Filtres » dans sa barre d'outils |
| Sélecteur de période | `PeriodSelect` (`BoardPeriodSelect`) | partagé | Choix unique avec valeur par défaut |
| Tableau court d'une fiche | `TableCard`, `CardTable` | partagé | Sans tri, ajout `outline` `sm` dans l'en-tête |
| Card à deux vues | `CardViews`, `CardViewsToolbar` | partagé | Un même contenu en table et en board : recherche, filtres et bascule dans l'en-tête, la période passant sous la barre au téléphone |
| Ligne d'élément éditable en place | `ItemRow` | partagé | Tâche, note, point ouvert : édition sur la ligne, sans menu ni modale |
| Liste repliable | `Collapsible` | shadcn/ui | Groupe de lignes à replier |
| Notes datées | `DatedNotesBlock` | partagé | Fil d'un élément suivi dans le temps |
| Fiches rattachées | `RelatedLinksCard`, `RelatedLinksList` | partagé | Card d'une page de fiche, mêmes lignes sans card en vue détail |
| Fiches rattachées avec création | `RelatedCreateCard`, `PendingRelatedCard` | partagé | Card vide et ajout désactivé tant que la fiche n'existe pas |
| Fait court d'une page | `FactCard` dans `FactGrid` | partagé | Valeur neutre, glyphe coloré par son token devant le libellé |
| Indicateurs d'une liste | `IndicatorCards` | partagé | Rangée de `FactCard` au-dessus de la liste, les mêmes cards pendant la lecture |
| Ligne d'une card chiffrée | `CardLine`, `CardLineLabel` | partagé | Libellé, précision dessous, valeur au bord droit |
| Tableau kanban | `StatusBoard` (`Kanban`, ReUI) | partagé | Une colonne par statut en ordre fixe, contenu de carte fourni par l'écran |
| Contenu d'une carte de board | `BoardCardContent` (`PriorityGlyph`) | partagé | Titre et priorité, faits, pied : le même pour les chantiers et les cartes de Dev |
| Agenda mensuel | `AdminMonthCalendar` (`EventCalendar`, ReUI) | partagé | Vue mois en lecture, pastille teintée par l'état |
| Séparateur | `Separator` | shadcn/ui | Entre les blocs d'une vue détail, les axes d'un panneau |

### Badges

| Usage | Composant | Source | Quand le prendre |
|-------|-----------|--------|------------------|
| Tag de technologie ou d'expertise | `TagBadge` | partagé | Icône de marque ou glyphe devant le nom |
| Métadonnée | `Badge` `outline`, prop `meta` | shadcn/ui | `default` pour un état unique mis en avant |
| Liste de badges | `BadgeList` | partagé | Trois puis « +N » en affichage ; vue détail et édition les montrent tous |
| Valeur d'énumération | `EnumBadge` | partagé | Un état colore son seul glyphe par son token, une catégorie reste neutre |
| État d'un run | `RunStatusBadge` | partagé | En fiche, en liste et sur une carte ; `ThreadBadge` quand il ouvre le fil |
| Puce d'état | `StatusDot` | partagé | État porté sans libellé |
| Type d'un audit | `GlyphTile`, option de `Select` | partagé | Dépôt `FolderGit2`, site `Globe`, neutres |
| Type d'une session de specs | `GlyphTile`, `EnumBadge`, option de `Select` | partagé | Document `FilePenLine`, découpage `ListTodo`, spec rapide `Plus`, neutres |
| Gravité d'un constat | `EnumBadge` | partagé | Barres de signal décroissantes (`Signal`, `SignalHigh`, `SignalMedium`, `SignalLow`) : `--destructive` aux deux niveaux hauts, puis `--warning` et `--info` |
| État d'un constat | `EnumBadge` | partagé | Ouvert `CircleDot` atténué, carte créée `Columns3` `--info`, corrigé `CircleCheck` `--success`, accepté `CircleSlash` atténué |
| État d'une feature | `EnumBadge` | partagé | À cadrer `CircleDashed` atténué, cadrée `ClipboardList` `--primary`, en cours `CircleDashed` `--info`, livrée `CircleCheck` `--success` |
| État d'un sub-project | Glyphe de ligne de `RelatedLinksList` | partagé | À faire `CircleDashed` atténué, en cours `CircleDashed` `--info`, livré `CircleCheck` `--success`, libellé neutre en fin de ligne |

### Feedback et chargement

| Usage | Composant | Source | Quand le prendre |
|-------|-----------|--------|------------------|
| Confirmation d'une action | `Toast` | shadcn/ui (Sonner) | Posé par `useSaveFeedback` pour tout enregistrement de l'admin |
| Avis persistant | `Alert` | shadcn/ui | Le ton (`warning`, `destructive`, `default`) porte l'icône et la couleur ; une erreur de champ reste sous son champ |
| Bloc en chargement | `Skeleton` | shadcn/ui | Aux dimensions du contenu attendu |
| Chargement d'une page | `StackedSkeleton` | partagé | Fallback de `<Suspense>` |
| Chargement d'une liste | `DataTableSkeleton` | partagé | |
| Chargement d'un board | `BoardSkeleton` (`DevCardsBoardSkeleton`) | partagé | |
| Chargement d'un fait | `FactValueSkeleton` | partagé | Valeur d'une `FactCard` lue après la page |
| État vide d'une liste | `EmptyState` | partagé | Base vide ou filtre sans résultat, avec « Réinitialiser les filtres » |
| Bloc vide ou réservé | `EmptyNote` | partagé | Une phrase atténuée dans un cadre pointillé |

### Overlays

| Usage | Composant | Source | Quand le prendre |
|-------|-----------|--------|------------------|
| Panneau latéral | `Sheet` | shadcn/ui | Menu mobile, navigation de l'admin au téléphone |
| Confirmation destructive | `ConfirmDialog` | partagé | Avant toute action irréversible, hors suppression d'un élément : Annuler puis action destructive |
| Arrêt ou abandon d'un run | `StopRunDialog`, `AbandonRunDialog` | partagé | Avant tout geste sur un run : ce qui se perd, en une phrase |
| Suppression | `ConfirmDeleteDialog` | partagé | Titre qui nomme l'élément, bouton « Supprimer » |
| Retrait en place | `RemovalConfirmation` | partagé | Confirmation dans un popover, sur une ligne d'élément |
| Modale de lecture | `Dialog` | shadcn/ui | |
| Formulaire en modale | `FormDialog`, `FormDialogForm` | partagé | Fiche courte : titre qui nomme l'élément, corps défilant, en-tête et pied fixes |
| Vue détail | `DetailDialog` | partagé | Lecture d'une fiche pilotée par données ; un bloc sans donnée reste affiché |
| Pied de modale | `ActionFooter` | partagé | Fermer, actions secondaires `outline`, action principale en dernier |
| Agrandissement d'image | `ZoomableImage` | partagé | Vignette agrandie en modale sombre |
| Panneau contextuel | `Popover` | shadcn/ui | Ancré sur son déclencheur ; son pied suit celui d'une modale |
| Infobulle | `Tooltip` | shadcn/ui | |
| Infobulle d'un glyphe | `FocusableTooltip` | partagé | Glyphe ou bouton désactivé, atteint au clavier |
| Fenêtre flottante | `FloatingPanel` | partagé | Non modale, déplaçable, sous les modales |
| Consentement cookies | `ConsentBanner`, `ConsentDialog` | `c15t` | Thémés par `consentTheme` |

### Données chiffrées

| Usage | Composant | Source | Quand le prendre |
|-------|-----------|--------|------------------|
| Part d'un total connu | `ProgressCircle` | partagé | `--success` jusqu'au total, `--warning` au-delà ; le chiffre vit dans l'infobulle, des phases qui se comptent seules ayant chacune leur anneau |
| Graphique | `Chart` | shadcn/ui (Recharts) | Dans une card titrée ; queue regroupée en « Autres » au-delà de cinq séries |
| Évolution dans le temps | `AreaTrendChart` | partagé | Aire d'une ou plusieurs séries, nommées en légende à partir de deux |
| Ligne d'infobulle d'un graphique | `ChartTooltipRow` | partagé | Libellé et valeur formatée d'une série ou d'une part |

### Contenu et texte

| Usage | Composant | Source | Quand le prendre |
|-------|-----------|--------|------------------|
| Paragraphe d'accroche | `LeadParagraph` | partagé | Sous un H1 |
| Paragraphe à libellé | `LabeledText` | partagé | Libellé en gras jusqu'aux deux-points, dans un texte traduit |
| Texte animé | `HyperText`, `WordRotate` | Magic UI | Surfaces marketing |
| Chiffre clé animé | `NumberTicker` | Magic UI | |
| Bande défilante | `Marquee` | Magic UI | |
| Rendu markdown | `MarkdownContent` | partagé | `prose` sur le site public, variante `admin` dans une fiche |
| Texte tronqué | `TruncateTooltip` | partagé | Toute cellule ou libellé tronqué de l'admin, relu au survol s'il déborde |
| Valeur absente | `EmptyValue` | partagé | Toute valeur `null`, jamais un tiret écrit par l'écran ; une lecture en échec n'en est pas une : la colonne qui la porte (Features) dit seule « Indisponible » en texte atténué, les valeurs qui en dépendent (En cours, faits de la page) restant vides |
| Adresse web, email, téléphone | `ExternalUrl` (`externalUrlLine`, `emailLine`, `phoneLine`) | partagé | Texte simple quand la valeur ne forme pas une adresse valide |
| Image selon le thème | `ThemedImage` | partagé | Visuel à variante claire et sombre |
| Image du stockage | `AssetImage` | partagé | Route publique ou gardée selon la clé |

### Références de fiche (admin)

| Usage | Composant | Source | Quand le prendre |
|-------|-----------|--------|------------------|
| Lien vers une fiche | `RecordLink` (`CompanyLink`, `PersonRecordLink`, `PersonLink`, `InlineRecordLink`, `InlineRecordButton`) | partagé | Tout nom d'une autre fiche se lie, en bouton quand il ouvre sans adresse ; texte simple sans fiche à ouvrir |
| Première colonne d'une liste | `TitleCell` | partagé | Titre, sous-titre et visuel : ni logo, ni slug, ni entreprise en colonne propre |
| Cellule sur deux lignes | `StackedCell` | partagé | Une donnée et celle qui la précise, plutôt qu'une colonne de plus ; `wrap="phone"` quand la seconde ligne nomme la fiche, faute d'infobulle au téléphone ; `wrap="always"` quand une ligne porte sa propre infobulle ou ne doit jamais se tronquer |
| État d'un run en liste | `RunGlyph` | partagé | Devant le nom tant que le run est actif ou en échec ; aucune colonne Run |
| Client d'une mission en liste | `ClientCell` | partagé | Logo, nom du client, intermédiaire dessous |
| Logo d'entreprise | `CompanyLogoTile` | partagé | 16px devant une référence, 28px en première colonne, 48px en en-tête |
| Vignette d'une fiche sans image | `GlyphTile` | partagé | Glyphe aux tailles du logo d'entreprise |
| Image d'une vue détail | `AssetTileLink` | partagé | À gauche du titre, liée à son fichier |

### Conversation

> Mêmes composants pour tous les fils, réglés à l'échelle de l'admin ([ADR-027](adrs/027-composants-chat.md)).

| Usage | Composant | Source | Quand le prendre |
|-------|-----------|--------|------------------|
| Fil de conversation | `Message`, `Bubble`, `MessageScroller` | shadcn/ui | Propriétaire en bulle `muted` à droite, agent sans bulle |
| Ligne hors tour | `Marker` (`IconMarker`, `PageMarker`) | shadcn/ui, partagé | Origine, séparateur, état qui retient ou clôt un run ; glyphe au ton de l'état |
| Message du propriétaire | `OwnerTurn` | partagé | Sa bulle et ses pièces dessous, sans bulle quand il n'envoie que des pièces |
| Saisie de message | `ChatPrompt` (`InputGroup`) | partagé | Présente dès qu'un message peut partir, envoi retenu pendant le travail et champ borné qui défile : joindre et dicter à gauche, envoyer à droite |
| Image montrée par une session | `RunImage` | partagé | Vignette et légende, l'image ouverte dans un nouvel onglet |
| Pièce jointe | `Attachment` | shadcn/ui | `xs` sous une bulle, `sm` dans la saisie aux états `uploading`, `done`, `error` |
| Questions de l'agent | `Questionnaire` | shadcn/ui | Posées une à une |
| Étapes d'une session | `Trace` (`TraceEntry`) | shadcn/ui, partagé | Lignes regroupées sous un repliable ; l'état colore le seul glyphe |
| Groupe d'étapes d'un fil | `StepGroup` | partagé | Les étapes finies se replient sous leur compte dès la deuxième, un échec ouvre le groupe |
| Avancement d'un fil | `RunProgressStrip` | partagé | Épinglé sous l'en-tête tant que la session tient une liste, dépliable sur elle |
| Tâches d'une session | `RunProgressList` | partagé | Sous le bandeau d'un fil comme dans une fiche, un glyphe par état |
| Avancement d'une page | `RunProgressCard` | partagé | Card de contexte d'un run : compte et état en description, tâches dessous |
| Avancement en liste ou sur une carte | `RunProgressRing` | partagé | À côté de l'état du run, rien sans liste de tâches |
| Résultat d'un run | `RunResultCard` | partagé | Card de contexte : une ligne par chose produite, celles à venir atténuées |
| Fenêtre du fil d'un run | `RunThreadFrame` | partagé | Fil d'un job comme d'un run de dev : en-tête, état, arrêt |
| Corps du fil d'un run | `RunThreadBody` | partagé | Défilement, travail en cours et erreurs, en fenêtre comme en page |
| Badge qui ouvre un fil | `ThreadBadge` | partagé | Ligne « Run » d'une vue détail |
| Proposition à trancher | `Item` | shadcn/ui | Refuser puis Accepter ; texte entier, qui défile au-delà de 240px ; acceptée ou refusée, son glyphe d'issue remplace les boutons ; remplacée, elle se replie en une ligne |
| Réponse en streaming | `StreamingMarkdown` | partagé | Même rendu que `MarkdownContent`, hors images |

### Effets visuels

| Usage | Composant | Source | Quand le prendre |
|-------|-----------|--------|------------------|
| Fond interactif | `BackgroundRippleEffect` | Aceternity UI | Hero de l'accueil seulement |
| Bordure animée | `BorderBeam` | Magic UI | Un élément mis en avant par grille, CTA principal, élément en cours |
| Entrée au scroll | `MotionItem` | partagé | Surfaces marketing ; pages de lecture et formulaires s'affichent sans entrée |

### Identité

| Usage | Composant | Source | Quand le prendre |
|-------|-----------|--------|------------------|
| Logo | `BrandLogo` | partagé | Variante claire ou sombre selon le thème |
| Petit logo | `BrandMark` | partagé | Là où le logo horizontal ne tient pas |
| Réseaux sociaux | `SocialLinks` | partagé | |

## États des Composants

> Les composants de librairie ont leurs états intégrés. Les lignes ci-dessous valent pour les composants créés par le projet.

| État | Style / Comportement | Type de surface |
|------|---------------------|-----------------|
| Hover | Scale `1.01` et ombre, `300ms ease-out` | Surface cliquable de la vitrine |
| Hover | Contour à `primary/40`, `300ms ease-out`, la surface reste en place | Surface inerte de la vitrine |
| Hover | Contour à `border-primary` | Tuile ou zone cliquable de l'admin |
| Hover | Couleur vers `text-primary`, `150ms` | Lien d'interface |
| Hover | De `text-muted-foreground` vers `text-foreground`, `150ms` | Lien discret |
| Hover | Soulignement, couleur inchangée | Lien seul sur sa ligne, lien vers une fiche |
| Actif | `font-semibold text-primary` | Lien de navigation courant |
| Glisser-déposer | `cursor-grab`, cible signalée, enregistrement au lâcher, Échap annule | Élément réordonnable |
| Sélection | `border-primary bg-accent` | Tuile à choisir |
| Loading | `animate-pulse` | Contenu en chargement |

---

# 🖼️ Icônes

**Librairie UI** : `Lucide React`

**Librairie logos** : `Simple Icons`, LinkedIn et Malt en SVG du projet

**Librairie drapeaux** : `country-flag-icons`

**Style** : stroke uniquement

**Tailles** : `16px` inline, `20px` UI standard, `24px` standalone, `32px`+ décoratif

**Exception** : une icône inscrite dans un conteneur se dimensionne sur lui, `12px` dans un badge

---

# ✨ Animations & Motion

## Principes Directeurs

- **Intensité** : `subtile`
- **Durée standard** : `200-400ms` pour ce qui déplace ou fait apparaître, `150ms` pour une transition de couleur seule, `100ms` à l'ouverture d'un popover, d'un menu ou d'un panneau (valeur de shadcn)
- **Easing** : `ease-out` en entrée, `ease-in-out` en transition
- **Intention** : le contenu prime sur l'effet, trois à cinq effets Magic UI par page au plus
- **Accessibilité** : `prefers-reduced-motion` coupe l'entrée au scroll, les transitions de page et le défilement doux ; les effets Magic UI et Aceternity UI n'ont pas de garde

---

# 📐 Layout & Espacement

## Structure de Page

| Élément | Valeur | Usage |
|---------|--------|-------|
| Container | `max-w-7xl`, `px-4 sm:px-6 lg:px-8` | 1280px max, pages publiques |
| Padding vertical de page | `py-8 lg:py-14` | Pages publiques |
| Espacement entre sections | `gap-16 sm:gap-20 lg:gap-24`, un cran de plus sur la landing | Pages publiques |
| Rythme d'une page de lecture | `space-y-12`, `gap-6` entre sections | Pages légales, études de cas |
| Rythme interne d'une section | `gap` uniforme, doublé avant un bloc d'un autre registre | Toutes les sections |
| Container de l'admin | pleine largeur moins le rail | Sans largeur maximale |
| Padding de page de l'admin | `px-4 py-6 md:px-6 lg:py-8` | La densité prime sur le souffle |
| Barre supérieure | 64px sur le site public, 56px dans l'admin | L'en-tête du rail admin s'aligne dessus |
| Rail de navigation de l'admin | `13rem` (208px) | Mesuré sur son plus long libellé |
| Hauteur de contrôle | `h-8` (32px), paliers `h-7`, `h-6` et `h-9` | Style `radix-nova` |
| Espacement d'un formulaire | 16px (`gap-4`) entre champs et entre rangées | En page comme en modale |
| Grille d'un formulaire | deux colonnes dès `sm`, pleine largeur pour un champ seul ou un texte long | Chaque contrôle occupe la largeur de sa colonne |
| Ordre d'un formulaire | nom ou titre, rattachements, qualification, chiffres, dates, textes longs | Formulaires semblables sur la même grille |
| Modale | 640px de large, plafond `85svh` | Formulaire ou lecture sur deux colonnes |
| Fil tenu dans une page | card de `100dvh` moins 230px, 520px au moins | Le fil y défile, la saisie au pied |
| Cellule de table | 16px aux bords de la card, 8px ailleurs | Table bord à bord dans sa card |
| Largeur d'une colonne de liste | multiple de 8, mesuré sur l'en-tête et le contenu réel | Minimum : le surplus se répartit, le débordement défile |
| Grid principal | CSS Grid ou Flexbox | Sans librairie de grid |

## Responsive

> Approche : `mobile-first`, espace admin compris. Breakpoints du web (largeur de viewport)

| Breakpoint | Notation | Largeur | Règle de mise en page |
|------------|----------|---------|-----------------------|
| Base | (défaut) | < 640px | Une colonne, navigation en menu, tables et boards qui défilent |
| sm | `sm:` | ≥ 640px | Formulaires sur deux colonnes |
| md | `md:` | ≥ 768px | Grilles sur deux colonnes, navigation visible |
| lg | `lg:` | ≥ 1024px | Grilles sur trois colonnes, formulaire en page sur deux colonnes |
| xl | `xl:` | ≥ 1280px | Container à sa largeur maximale |

---

# 🔧 Conventions de Code

## Composition de Styles

**Utilitaire** : `cn()`

**Rôles partagés** :

| Rôle | Nom | Quand l'employer |
|------|-----|------------------|
| Intitulé de section ou de donnée | `LABEL_CLASS` | Au-dessus d'un groupe de données, avec `text-balance` au-delà d'une dizaine de caractères |
| Compteur d'un bouton ou d'un titre | `COUNTER_BADGE_CLASS` | |
| Titre d'écran de l'admin | `ADMIN_SCREEN_TITLE_CLASS` | Posé par `AdminPageShell` et les pages de formulaire |
| Markdown de l'admin | `ADMIN_MARKDOWN_CLASS` | Même échelle en édition et en lecture |
| Lien dans un texte courant | `LINK_CLASS` | Souligné en permanence, plein au survol |
| Lien seul sur sa ligne | `STANDALONE_LINK_CLASS` | Souligné au survol seulement |
| Lien vers une fiche de l'admin | `RecordLink` | Couleur du texte : le vert reste aux liens qui sortent de l'admin |
| Valeur qui se compare | `tabular-nums`, alignée à droite | Montant, quantité, taux, durée ; une étiquette (date, identifiant) reste à gauche |

---

# 🔗 Ressources

## Maquette et design system externes

- **Design system** : [Thibaud Geisler Design System](https://claude.ai/artifact/1YqgqnqwrcJV9M2GZmusWi) : tokens, fiches et aperçu des composants, kit du site public. Synchronisé à la main depuis le dépôt : il montre l'apparence, les règles vivent ici
- **Maquette** : [Espace Admin](https://claude.ai/artifact/8mEBAdNbDfbBf3tc6yYTPE) : écrans de l'espace admin, fait foi sur l'apparence des écrans
- **Lecture locale** : copies dans `.design-sync/maquette/` et `.design-sync/design-system/`, ignorées par git, procédure dans `.design-sync/NOTES.md`. À refaire quand la maquette évolue, sa lecture distante étant tronquée sans erreur au-delà de 256 Kio

### Arbitrages

Écarts à la maquette ou au design system tranchés par le propriétaire. Ils priment sur eux pour tous les écrans. Un écart réaligné dans la source sort de cette liste : sa règle vit dans sa section.

- **Étapes d'outils d'un fil** : lignes regroupées sous une ligne repliable qui les compte, fiche ou fichier nommé sur chaque ligne au glyphe de son type, titre du groupe sur deux lignes au besoin, étapes d'un sous-agent sous la sienne et son échec signalé, là où la maquette (`traceLine` de `jobThreadPanel` et d'`assistantPanel`) pose une ligne par appel, sans groupe. Décidé le 2026-12-23
- **État d'une ligne de fil** : glyphe coloré par son token (`--destructive`, `--warning`, `--info`, `--success`), libellé neutre, là où la maquette (`traceLine`) et la fiche `Trace` passent toute la ligne en `--destructive`. Décidé le 2026-12-23
- **Liste de tâches d'un fil** : bandeau épinglé sous l'en-tête de la fenêtre, dépliable, pour tout fil en fenêtre, là où la maquette (`devThreadPanel`) pose une card « Avancement » dans le fil. Décidé le 2026-12-23
- **Messages du propriétaire dans un fil** : `Bubble` `muted` à droite pour tout ce qu'il écrit, pièces dessous, dans tous les fils, là où la maquette (`jobThreadPanel`, `devThreadPanel`) n'en montre aucun. Décidé le 2026-12-23
- **Saisie d'un fil** : présente dès qu'un message peut partir, avec le trombone et le micro, l'envoi retenu pendant que le run travaille, là où la maquette retire la saisie (`jobThreadPanel`, `devThreadPanel`) et réserve le trombone à l'assistant et à la session de specs. Décidé le 2026-12-23
- **Proposition d'écriture** : détail dans le fil, carte réduite à son titre et à ses lignes de suppression, proposition remplacée repliée en une ligne, là où la maquette (`chatProposal`) garde le détail dans la carte et l'atténue à 50 %. Décidé le 2026-12-23
- **Card « Fiches rattachées » vide** : la phrase seule de `RelatedLinksCard`, comme sur toutes les fiches, là où la maquette (`isDevProject`) pose un `EmptyNote` en cadre pointillé. Décidé le 2026-12-23
- **Toast d'enregistrement d'une fiche** : le titre seul (« Projet mis à jour »), là où la maquette (`isDevProject`) y ajoute le nom de la fiche. Décidé le 2026-12-23
- **Mise à jour d'une carte de Dev** : date et heure dans la colonne du journal, là où la maquette (`isKanban`) montre la date seule. Décidé le 2026-12-23
- **Anneau d'une carte de Dev** : à droite du numéro, au pied à gauche, le badge d'état restant seul à droite, gardé après un échec ou un arrêt tant que le run n'est ni relancé ni abandonné, là où la maquette (`isKanban`) le pose devant le badge et seulement pendant le run. Décidé le 2026-12-23
- **Pull request d'une carte de Dev** : absente du board, où le badge du run reste seul à droite du pied ; elle se lit dans la fiche, au journal et dans le fil du run, là où la maquette (`isKanban`) écrit son numéro devant le badge. Décidé le 2026-12-23
- **Facette « Projet » des cartes de Dev** : les seuls projets qui ont des cartes, au journal comme au board, là où la maquette (`isKanban`) les liste tous. Décidé le 2026-12-23
- **Envoi d'une saisie incomplète** : « Lancer la session » reste actif (désactivé seulement pendant le dépôt d'une pièce ou l'envoi de la session), le clic montre sous chaque champ ce qui manque, là où la maquette grise le bouton d'une spec rapide sans titre ni consigne. Décidé le 2026-12-25
- **Adresse dans un toast** : « vous », comme partout dans l'admin, là où la maquette écrit « Telegram te prévient… ». Décidé le 2026-12-25
- **Adresse tapée non ajoutée** : le lancement s'arrête et le champ demande de l'ajouter ou de le vider, là où la maquette (`isSpecs`) l'ignore. Décidé le 2026-12-25
- **Saisie retenue d'une session** : le champ reste ouvert et dit près de l'envoi ce qu'il attend (« La session travaille. », « Répondez par le questionnaire. », « Autorisez ou refusez l'outil ci-dessus. »), là où la maquette (`sessionPrompt`) grise le champ d'une session au travail et ne dit rien sous un questionnaire ni un accord. Décidé le 2026-12-25
- **Saisie fermée d'une session** : la raison seule, en texte centré à la place du champ, là où la maquette (`sessionPrompt`) la porte dans un champ grisé. Décidé le 2026-12-25
- **Carte à spec pas encore mergée** : « Lancer » retiré en « Backlog » seulement, une carte plus loin ayant déjà sa spec sur `develop`, là où la maquette (`unmergedOf`) le retire dans toutes les colonnes. Décidé le 2026-12-25
- **Résultat d'une session** : une ligne par carte au titre de la carte, son numéro et sa colonne à côté, là où la maquette (`specSessionView`) la nomme par le fichier de sa spec. Décidé le 2026-12-25
- **Découpage en attente de merge** : tant que la pull request de specs d'une feature « À cadrer » est ouverte, sa fiche dit « Découpage en attente de merge. » sans « Découper », là où la maquette (`featureDetail`) propose « Découper » tant qu'aucune spec n'est sur `develop`. Décidé le 2026-12-25
- **Listes Audits et Specs & docs** : à plat avec une colonne « Projet », le plus récent en tête, là où la maquette (`isAudits`, `isSpecs`) les groupe par projet. Décidé le 2026-12-26

## Documentation Officielle
- [shadcn/ui](https://ui.shadcn.com)
- [Tailwind CSS](https://tailwindcss.com/docs)
- [Motion](https://motion.dev)
- [Lucide Icons](https://lucide.dev)
- [Simple Icons](https://simpleicons.org)
- [country-flag-icons](https://catamphetamine.gitlab.io/country-flag-icons/)

## Ressources Complémentaires
- [Magic UI](https://magicui.design) : effets visuels (ADR-009)
- [Aceternity UI](https://ui.aceternity.com) : effets de hero (ADR-009)
- [ReUI](https://reui.io) : registry compatible shadcn CLI, kanban et agenda de l'admin
- [Geist Font](https://vercel.com/font) : polices Geist Sans et Geist Mono (Vercel)
- [Sansation](https://fonts.google.com/specimen/Sansation) : police display, par Bernd Montag, sous licence OFL
