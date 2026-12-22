---
feature: "Feature 9 : Suivi du cycle de développement"
subproject: "ecran-kanban"
goal: "Donner aux cartes de Dev leurs écrans : un board par statut où une carte se glisse, un journal de toutes les cartes, la fiche d'une carte et son formulaire."
status: "approved"
complexity: "L"
tdd_scope: "partial"
execution: "subagent-driven"
model: "sonnet"
effort: "high"
depends_on: ["01-projets-fiche-journal-design.md", "03-cartes-donnees-mcp-design.md"]
date: "2026-12-22"
---

# Écran Kanban de Dev

## Scope

Couvre les deux vues de l'entrée « Kanban » du groupe Dev (board et journal), la vue détail d'une carte, sa création, sa modification, son changement de statut par glisser et sa suppression. Exclus : tout ce qui touche un run (bouton « Lancer », ligne Run, avancement, glyphe en liste, facette Run : `runs-de-carte` et `fil-run-dev`), la pull request (`webhook-pull-request`), le Kanban de la page d'un projet et la création pré-remplie depuis un projet (`projet-suivi-features`).

### État livré

À la fin de ce sub-project, on peut : ouvrir « Kanban » dans le menu Dev, créer une carte sur le projet « Agent de veille », la glisser de « Backlog » à « Prêt » et la retrouver à sa place après rechargement, la filtrer par projet, ouvrir sa fiche pour suivre le lien de sa spec sur GitHub, puis la modifier et la supprimer depuis le journal.

## Dependencies

- `01-projets-fiche-journal-design.md` (statut: approved) : projets, routes `/admin/dev/…`, adresses GitHub
- `03-cartes-donnees-mcp-design.md` (statut: approved) : modèle, écritures, lectures et ordre des cartes, référence d'un sub-project

## Références de design

- **Maquette** : écran `isKanban` (vues board et journal), fiche d'une carte (`kbDetail`), formulaire `dlgKbForm`
- **Design system** : `Kanban`, `DataTable`, `ListToolbar`, `DetailDialog`, `Dialog`, `Badge`, `AdminPageShell`, `EmptyState`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`, `.claude/rules/shadcn-ui/admin.md`, `.claude/rules/shadcn-ui/admin-textes.md`

## Files touched

**Actions et règles**
- **À créer** : `src/server/actions/dev-cards.ts`, `dev-cards.types.ts`, `dev-cards.test.ts`
- **À modifier** : `src/lib/dev/dev-cards.ts`, `dev-cards.test.ts` (libellés, glyphes, colonnes du board), `src/lib/dev/dev-projects.ts` (adresse d'un fichier du dépôt)
- **À créer** : `src/lib/sentry-issue.ts` (adresse d'une issue) ; **à modifier** : `next.config.ts` (organisation Sentry lue de ce module)
- **À modifier** : `src/server/queries/dev-projects.ts` (projets proposés au formulaire)
- **À modifier** : `src/lib/admin/routes.ts`, `src/lib/admin/toasts.ts`

**Composants partagés**, rendu des écrans existants inchangé
- **À créer** : `src/lib/admin/board-period.ts` (valeurs et libellés de période, sortis de `src/lib/crm/action-board.ts`) ; **à modifier** : `src/lib/crm/action-board.ts`, `src/components/features/admin/prospecting-actions/ActionsBoard.tsx` (imports)
- **À créer** : `src/components/features/admin/board/PriorityGlyph.tsx`, `src/components/features/admin/board/BoardSkeleton.tsx`
- **À modifier** : `src/components/features/admin/missions/workstreams/WorkstreamsBoard.tsx`, `src/app/admin/(protected)/actions-prospection/pipeline/page.tsx` (les composent)

**Écrans**
- **À modifier** : `src/config/admin-nav-items.ts`, `src/config/admin-nav-items.test.ts`, `src/lib/admin/page-title.test.ts`
- **À créer** : `src/app/admin/(protected)/dev/kanban/page.tsx`, `loading.tsx`, `board/page.tsx`, `board/loading.tsx`
- **À créer** : `src/components/features/admin/dev/cards/DevCardsBoard.tsx`, `DevCardsBoardView.tsx`, `DevCardsTable.tsx`, `dev-card-columns.tsx`, `dev-card-table-widths.ts`, `dev-card-detail.tsx`, `use-dev-card-detail.tsx`, `DevCardFormDialog.tsx`, `NewDevCardButton.tsx`, `DeleteDevCardDialog.tsx`

**Recette et docs**
- **À créer** : `.claude/skills/verify/scripts/kanban-dev.mjs` ; **à modifier** : `.claude/skills/verify/scripts/run_all.mjs`, `.claude/skills/verify/SKILL.md`
- **À modifier** : `docs/DESIGN.md` (board de Dev, glyphes du statut et du type d'une carte, priorité colorée étendue aux cartes)

## Architecture approach

- **Routes** (`.claude/rules/shadcn-ui/admin.md`, vues d'une liste) : `/admin/dev/kanban` sert le journal, vue complète qui reçoit `?detail=<id>` ; `/admin/dev/kanban/board` sert le board, vue d'arrivée. Sous-entrées « Board » puis « Journal », comme les actions de prospection
- **Board** (`StatusBoard`, pleine hauteur comme le pipeline des actions) : cinq colonnes dans l'ordre Backlog, Prêt, En cours, En revue, Fait ; cartes dans l'ordre du 03. Au-dessus, `ListToolbar` sans « Colonnes » : recherche (titre, numéro), facettes Projet et Type
- **Découpage** : le board ne porte que ses colonnes et reçoit des cartes déjà filtrées, comme le board des chantiers. Barre d'outils, facettes, période, état vide et fiche appartiennent à la vue de la page. Les colonnes du journal se définissent à part, pour la table des cartes d'un projet
- **Carte** : le gabarit de la carte d'un chantier. Titre et `PriorityGlyph`, « type · projet » en texte, numéro au pied. Le pied droit reste vide jusqu'aux runs et aux pull requests
- **Période** : `PeriodSelect` en fin de barre d'outils, aux valeurs du pipeline des actions (7 jours, 30 jours, toute la période), 30 jours par défaut. Elle ne filtre que « Fait », sur la dernière modification ; le journal garde tout
- **Déplacement** : `setDevCardStatusAction`, toutes les transitions permises. Un échec remet la carte dans sa colonne, comme le board des chantiers
- **Journal** (`DataTable`) : Carte (`TitleCell`, numéro en sous-titre), Projet, Type, Priorité, Statut, Mise à jour, Notes, Actions (modifier, supprimer). Dernière mise à jour d'abord. Tri sur le titre, le projet, la priorité et la date ; facettes Projet, Type, Priorité, Statut
- **Fiche** (`DetailDialog`), sous-titre « C-22 · Agent de veille », badges de statut et de type. Blocs : Priorité, Origine, Mise à jour ; Liens (Spec, Plan, Issue Sentry), absent sans lien ; Notes. Pied : « Modifier »
- **Liens** : spec et plan sur GitHub, branche `develop`, où ils arrivent avant toute release. Issue Sentry : recherche de l'identifiant court dans l'organisation, sans API
- **Formulaire** (`FormDialog`), champs de la maquette. Projet en `SingleSelectCombobox`, dépôt en second texte : projets non archivés, plus celui de la carte. Issu de la fiche, il la rouvre après l'enregistrement
- **Glyphes** : priorité par la table des chantiers (mêmes valeurs, même sens). « En cours » prend celui de « En cours » d'un chantier au lieu de la clé à molette de la maquette, qui désigne déjà le type Dette
- **Accès** (`.claude/rules/nextjs/server-actions-security.md`) : `getCurrentUser()` dans chaque page et chaque action

## Acceptance criteria

### Scénario 1 : créer et déplacer une carte
**GIVEN** le projet « Agent de veille », sans carte
**WHEN** le propriétaire crée « Alerte quand une source tombe » (Feature, Haute) depuis le board, puis la glisse de « Backlog » à « Prêt »
**THEN** la carte est dans « Prêt » avec son numéro, « Feature · Agent de veille » et le glyphe de priorité
**AND** elle y reste après rechargement

### Scénario 2 : déplacement refusé par la base
**GIVEN** une carte affichée sur le board puis supprimée dans un second onglet
**WHEN** le propriétaire la glisse
**THEN** un toast dit que la carte n'existe plus et le board revient à l'état de la base

### Scénario 3 : filtrer le board
**GIVEN** des cartes de deux projets
**WHEN** le propriétaire choisit un projet dans « Filtres » ou cherche « C-22 »
**THEN** seules les cartes correspondantes restent, compteurs de colonne compris

### Scénario 4 : fiche d'une carte
**GIVEN** une carte sur le sub-project `alertes/01-schema` d'un projet au dépôt `acme/agent-veille`
**WHEN** le propriétaire l'ouvre
**THEN** « Spec » et « Plan » mènent aux deux fichiers de la branche `develop`, dans un nouvel onglet
**AND** « Modifier » ouvre le formulaire, dont l'enregistrement ramène à la fiche à jour

### Scénario 5 : sub-project déjà pris
**GIVEN** une carte C-12 sur `alertes/01-schema`
**WHEN** le propriétaire saisit cette référence sur une autre carte du projet
**THEN** le formulaire garde la saisie et affiche « Déjà sur la carte C-12 » sous le champ

### Scénario 6 : carte faite depuis longtemps
**GIVEN** une carte faite et une carte en Backlog, modifiées il y a 31 jours
**WHEN** le propriétaire ouvre le board
**THEN** seule la carte en Backlog est affichée
**AND** « Toute la période » fait apparaître la carte faite, que le journal liste déjà

### Scénario 7 : écran étroit
**GIVEN** un écran de 390 px
**WHEN** le propriétaire ouvre le board
**THEN** les colonnes défilent horizontalement dans leur cadre, la page elle-même ne déborde pas

## Tests à écrire

### Unit
- `src/lib/dev/dev-cards.test.ts` :
  - la période retire une carte faite trop ancienne, jamais une carte ouverte
  - les colonnes gardent l'ordre des statuts, vides comprises
- `src/server/actions/dev-cards.test.ts` :
  - `subproject_taken` nomme la carte sous son champ sans perdre la saisie
  - un appel sans session est refusé avant toute lecture du formulaire
- `src/config/admin-nav-items.test.ts` : « Kanban » liste Board puis Journal, l'entrée mène au board
- `src/lib/admin/page-title.test.ts` : les deux vues rendent « Kanban »

## Edge cases

- **Aucun projet** : le board montre l'état vide de la maquette ; le formulaire dit « Aucun projet. Créez-en un d'abord. »
- **Filtres sans résultat** : colonnes vides, compteurs à zéro ; le journal affiche « Aucun résultat ne correspond à ces filtres »
- **Projet sans dépôt** : pas de lien Spec ni Plan, la référence du sub-project s'affiche en texte
- **Carte d'un projet archivé** : visible, son projet reste choisi dans le formulaire sans y être proposé aux autres
- **Clavier** : une carte s'ouvre par Entrée ou Espace, son statut se change alors dans le formulaire

## Architectural decisions

### Décision : colonne « Fait »

**Options envisagées :**
- **A. Sélecteur de période, sur la seule colonne « Fait »** : le contrôle du pipeline des actions, réglé sur 30 jours
- **B. Fenêtre de 30 jours sans réglage** : rien à l'écran, mais aucun moyen de remonter plus loin depuis le board
- **C. Toutes les cartes, comme le board des chantiers** : une carte par sub-project livré, donc une colonne qui grossit sans fin

**Choix : A** (décision du propriétaire du 2026-12-22)

**Rationale :**
- Même besoin, même composant que le pipeline
- Une carte ouverte reste affichée quel que soit son âge : la période ne cache jamais du travail à faire
