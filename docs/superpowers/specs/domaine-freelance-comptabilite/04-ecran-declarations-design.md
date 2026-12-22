---
feature: "Feature 6 : Domaine freelance Comptabilité"
subproject: "ecran-declarations"
goal: "Livrer l'écran Déclarations de l'espace admin, en vues URSSAF et TVA, où chaque période déduite des factures donne ses montants à reporter, se déclare, se règle et reçoit son justificatif."
status: "draft"
complexity: "L"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["02-ecran-facturation-design.md", "03-declarations-donnees-design.md"]
date: "2026-12-22"
---

# Écran Déclarations

## Scope

Couvre l'entrée Déclarations du menu et ses vues URSSAF et TVA (groupes par année, colonnes, filtres, pied de totaux), le formulaire d'une période URSSAF ou TVA avec son récapitulatif à reporter, l'ajout d'un acompte 3514, l'effacement d'une déclaration, le signalement d'un écart après déclaration et d'un régime incomplet. Exclut le dépôt d'une déclaration auprès de l'URSSAF ou des impôts, la Bibliothèque (Feature 12) et les outils MCP (05).

### État livré

À la fin de ce sub-project, on peut : depuis `/admin/declarations/urssaf`, ouvrir février 2027, recopier le CA et les cotisations du récapitulatif, poser la date de déclaration et déposer l'accusé, puis la date de prélèvement ; depuis `/admin/declarations/tva`, saisir la TVA déductible d'une CA3 et ajouter un acompte 3514 sur un exercice au réel simplifié.

## Dependencies

- `02-ecran-facturation-design.md` (statut: draft) : `DataTable` avec `sections` et `footer`, `ContributionsAmount`, `findPublisherCompanyId`, `formatEuroCents`, motif de formulaire avec dépôt de fichier.
- `03-declarations-donnees-design.md` (statut: draft) : périodes, montants figés, statut, lectures et Server Actions des déclarations.

## Références de design

- **Maquette** : `isDeclarations` (vues `urssaf` et `tva`, colonnes de la maquette), `dlgUrsForm`, `dlgTvadForm`, `dlgDeleteDecl`, sous-menu de Déclarations
- **Design system** : `AdminPageShell`, `DataTable`, `TitleCell`, `EmptyValue`, `RowActionButton`, `Badge`, `BadgeList`, `Tooltip`, `SearchInput`, `FacetFilter`, `OptionsPopover`, `PaginationFooter`, `Card`, `Dialog`, `AlertDialog`, `ConfirmDeleteDialog`, `Select`, `DateField`, `PatternsAdmin`, `PatternsAdminModals`, `PatternsAdminCells`, `PatternsAdminToolbar`, `PatternsAdminFields`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`

## Files touched

- **À modifier** : `src/config/admin-nav-items.ts` (Déclarations active, sous-entrées URSSAF et TVA), `src/config/admin-nav-items.test.ts`
- **À modifier** : `src/lib/admin/routes.ts` (chemins des deux vues sous `ADMIN_DECLARATIONS_PATH`)
- **À créer** : `src/app/admin/(protected)/declarations/page.tsx` (redirige vers URSSAF), `src/app/admin/(protected)/declarations/urssaf/page.tsx`, `src/app/admin/(protected)/declarations/tva/page.tsx`
- **À modifier** : `src/lib/comptabilite/declarations.ts` (`DECLARATION_STATUS_ICONS`, statut d'affichage en retard)
- **À créer** : `src/components/features/admin/comptabilite/declarations/UrssafDeclarationsTable.tsx`, `VatDeclarationsTable.tsx`, `declaration-columns.tsx`, `declaration-table-widths.ts`, `DriftAmount.tsx`, `UrssafDeclarationFormDialog.tsx`, `VatDeclarationFormDialog.tsx`, `AddVatDepositDialog.tsx`, `ClearDeclarationDialog.tsx`
- **À créer** : `src/components/features/admin/display/RecapPanel.tsx` (bloc récapitulatif des modales de la maquette)
- **À modifier** : `src/components/features/admin/form/ConfirmDeleteDialog.tsx` (props optionnelles `title`, `confirmLabel`, `pendingLabel`, `triggerLabel`)
- **À modifier** : `docs/DESIGN.md` (Mapping Composants : `RecapPanel`)
- **À créer** : les fichiers de test listés en § Tests à écrire

## Architecture approach

- **Deux vues d'entités distinctes** (`.claude/rules/shadcn-ui/admin.md` « Vues d'une liste », cas d'une autre entité rattachée à la section) : `/admin/declarations/urssaf` (vue d'arrivée) et `/admin/declarations/tva`, chacune avec sa table ; la racine `/admin/declarations` redirige vers URSSAF (`redirect` de `next/navigation`). Menu : Déclarations reçoit ses deux `subItems`, URSSAF en premier. Chaque page est un Server Component qui lit `findUrssafDeclarationsForAdmin(now)` ou `findVatDeclarationsForAdmin(now)` sous `<Suspense>` (`AdminListPage`), comme Facturation (02).
- **En-tête** : `AdminPageShell` par `AdminListPage`, là où la maquette écrit un `h1` à la main ; titres « Déclarations URSSAF » et « Déclarations de TVA », sous-titres « Une période par mois, déduite des factures encaissées. » et « Les périodes de votre régime de TVA, déduites des factures encaissées. » (ceux de la maquette ne sont plus vrais après arbitrage).
- **Statut** : `EnumBadge` à glyphe coloré par le token de son état (`DECLARATION_STATUS_ICONS`, table de glyphes et de teintes passée à `tintedIcons`, comme le statut d'une facture, DESIGN.md § Icônes) : `A_DECLARER` `CircleDashed` `text-muted-foreground`, `DECLAREE` `CircleMinus` `text-info`, `PRELEVEE` `CircleCheck` `text-success`. Une période « À déclarer » dont l'échéance est passée prend `CircleAlert` `text-destructive` et le libellé « En retard », comme une facture échue (statut d'affichage `EN_RETARD` de la seule vue, jamais stocké) : le glyphe, masqué aux lecteurs d'écran, ne suffirait pas à la distinguer et la facette Statut filtre ainsi les retards.
- **Vue URSSAF** : `DataTable` à `sections` par année (années décroissantes, méta de la maquette « N périodes · X € déclarés · Y € de cotisations »), lignes par mois décroissant. Colonnes de l'écran `isDeclarations` de la maquette, validées sur capture le 2026-12-22 : affichées par défaut Période, Factures liées, CA déclaré, Cotisations, Statut, Échéance, Prélèvement, Actions ; dans « Colonnes » Année, Taux de cotisations, Déclaration, Justificatif, Notes ; la colonne ACRE disparaît, le taux du 1er du mois (ACRE compris) passant dans l'infobulle focusable du montant des cotisations (`ContributionsAmount` du 02, arbitrage DESIGN.md « ACRE ») ; Factures liées en `BadgeList` sur une rangée (`max={1}` : le premier numéro, lié au détail de la facture dans le Journal, puis « +N » dont l'infobulle nomme les autres ; le formulaire de la période les liste tous, liés), alignée à gauche comme toute colonne de badges (la maquette la centre) ; toute valeur absente en `EmptyValue` ; Justificatif en lien à glyphe `FileDown` vers la route gardée, comme le PDF d'une facture (02) ; Échéance, Déclaration, Prélèvement en `formatDateOnly`. Un libellé par donnée, le même en colonne, dans le récapitulatif et dans le formulaire (`.claude/rules/shadcn-ui/admin-textes.md`). Montants à l'euro. Pied de totaux : CA et cotisations de la liste filtrée. Facettes Année et Statut ; recherche sur le mois et les numéros de facture.
- **Vue TVA** : `DataTable` à `sections` par année de `periodStart` (méta « N déclarations · X à reverser »), lignes par `periodStart` décroissant puis type. Colonnes de l'écran `isDeclarations` de la maquette, validées sur capture le 2026-12-22 : affichées par défaut Période (« Exercice 2027 », « Janvier 2027 », « T1 2027 », « Acompte juillet 2027 »), Type (`VAT_DECLARATION_KIND_LABELS`), Factures liées (même rendu que la vue URSSAF), Base HT, Collectée, Déductible, À reverser, Statut, Échéance ; dans « Colonnes » Année (le groupe la donne), Acomptes imputés, Déclaration, Prélèvement, Justificatif, Notes ; en-têtes courts là où la maquette écrit « Base HT encaissée », « TVA collectée », « TVA déductible », « TVA à reverser », repris tels quels par le récapitulatif et le formulaire ; toute valeur absente en `EmptyValue` (la maquette laisse l'Échéance blanche). Montants au centime ; un montant à reverser négatif s'affiche signé, le badge « Crédit » placé avant lui pour que les chiffres restent alignés à droite. Un exercice en franchise n'a pas de ligne (là où la maquette montre « Franchise en base »). Sans aucune période, `EmptyState` au titre neutre « Aucune déclaration de TVA » et à la description selon le régime : en franchise « Votre entreprise est en franchise en base de TVA. », sinon « La première période apparaîtra une fois écoulée. ». Pied de totaux : base, collectée, déductible, à reverser.
- **Régime incomplet** : `regimeIncomplete` rend un `Alert` en tête de la vue TVA, « Renseignez la périodicité des CA3 sur la fiche de votre entreprise », avec un lien vers la fiche de l'entreprise de l'éditeur.
- **Ajouter un acompte** : bouton « Ajouter un acompte » dans l'en-tête de la vue TVA, rendu seulement quand `depositMonths` n'est pas vide (hors exercice au réel simplifié il n'existe pas, plutôt qu'un bouton désactivé sans raison visible). L'en-tête se rendant hors du `<Suspense>` de la table, il suit le motif de `NewActionHeaderButton` : la page lance la lecture sans `await` et passe la promesse au bouton et à la section. `AddVatDepositDialog` (`FormDialog`) demande le mois (`SelectField` des `depositMonths`) et le montant, puis enregistre par `saveVatDeclarationAction` sur `ACOMPTE_3514`.
- **Écart après déclaration** (arbitrage A) : `DriftAmount` pose sur le montant figé concerné (CA, base ou collectée) le glyphe `TriangleAlert` `text-warning` dans une infobulle focusable (`FocusableTooltip`), « Déclaré : X. Factures actuelles : Y. » ; aucune colonne de plus.
- **Formulaires** (arbitrage B, sur la structure de `dlgUrsForm` et `dlgTvadForm`) : `FormDialog` et `FormDialogForm` (640px, la taille `lg` de la maquette), ouverts au clic de ligne et par le crayon (pas de vue détail). En tête, le récapitulatif de la maquette (`ursRecap`, `tvadRecap`) : un bloc pleine largeur au fond `bg-muted`, bordé, au rayon `rounded-lg`, dont la grille est celle de `TitledBlock` (seule à porter la disposition à deux colonnes de l'admin), paires libellé (`text-xs text-muted-foreground`) et valeur (`text-sm tabular-nums`) ; aucun composant de l'app ne le rend, il devient le composant partagé `RecapPanel` (`src/components/features/admin/display/`). Paires aux libellés des colonnes (URSSAF : Période, Factures liées, CA déclaré, Cotisations ; TVA : Période, Factures liées, Base HT, Collectée, Acomptes imputés, À reverser), factures toutes listées et liées, montants arrondis à l'euro, ce qui se reporte. Champs, sans le Statut (déduit des dates) : Déclaration et Prélèvement côte à côte (`OptionalDateField`), Échéance en pleine largeur (URSSAF pré-remplie, TVA vide par défaut) ; Déductible ou montant de l'acompte selon le type (TVA) ; Notes (`NotesField`) ; puis Justificatif par `FileDropZone` en fin de formulaire, comme la facture et les pièces contractuelles (« Fichier actuel : … », un nouveau dépôt le remplace et ne part qu'à l'enregistrement), là où la maquette prend une `Combobox` de la Bibliothèque en tête. Titres « Modifier la déclaration URSSAF : <mois> » et « Modifier la déclaration de TVA : <période> » ; description « Dates, justificatif et notes de la période. Les montants viennent des factures encaissées. », celles de la maquette n'étant plus vraies après arbitrage. Erreurs : `stale` et `period_not_found` en erreur de formulaire, `debit_without_declaration` sur Prélèvement, `deposit_required` et `deposit_not_allowed` sur le montant de l'acompte, `file_*` sur le justificatif.
- **Effacer** : motif standard de l'admin, crayon et corbeille de `actionsColumn` en colonne Actions comme la maquette, confirmation `ConfirmDeleteDialog` (comme `DeletePhaseDialog`), sur une période qui a une fiche seulement. Trois cas, selon ce que devient la ligne. Période déduite du régime : titre, texte et bouton de la maquette `dlgDeleteDecl`, « Effacer la déclaration « <période> » ? », « Dates, notes et justificatif sont effacés. La période reste : elle vient des factures encaissées et repasse simplement « à déclarer ». », bouton « Effacer ». Acompte 3514 : confirmation standard « Supprimer « Acompte juillet 2027 » ? », « L'acompte n'est plus imputé à la CA12 de son exercice. ». Fiche reprise hors des règles du régime : confirmation standard, « Cette période ne vient pas de votre régime actuel : elle disparaît de la liste. ». `ConfirmDeleteDialog` titrant toujours « Supprimer « … » ? », il gagne quatre props optionnelles, `title`, `confirmLabel`, `pendingLabel` (« Effacement... ») et `triggerLabel` (nom accessible de la corbeille, « Effacer la déclaration <période> »), sans changer ses usages actuels. `successMessage` « Déclaration effacée ».
- **Ligne d'acompte** : crayon et clic ouvrent `VatDeclarationFormDialog` (récapitulatif, montant de l'acompte modifiable, dates, justificatif, notes, sans TVA déductible) ; le mois, qui fait partie de la clé, ne se modifie pas.
- **Récapitulatif TVA** : « À reverser » se recalcule pendant la saisie de la TVA déductible (collectée − déductible − acomptes imputés, depuis `collectedCents` et `depositsImputedCents` de `AdminVatPeriod`) ; pour un acompte, il vaut le montant saisi ; une période déclarée montre ses montants figés, ce qui a été reporté, avec le glyphe d'écart s'il y a `drift`.
- **Lien de l'`Alert` de régime incomplet** : vers la fiche de l'entreprise de l'éditeur, dont la page lit l'id par `findPublisherCompanyId` (02).
- **Notes** : texte brut, tronqué avec `TruncateTooltip`, sans rendu des marqueurs.
- **Composants** : cadre partagé (table, badge, récapitulatif) et contenu de chaque vue séparés (`.claude/rules/react/components.md`, `.claude/rules/shadcn-ui/components.md`, `.claude/rules/tailwind/conventions.md`) ; textes au vouvoiement (`.claude/rules/shadcn-ui/admin-textes.md`) ; rendu serveur des lectures (`.claude/rules/nextjs/server-client-components.md`, `.claude/rules/nextjs/data-fetching.md`, `.claude/rules/nextjs/rendering-caching.md`, `.claude/rules/nextjs/routing.md`).
- **Tests** : règles d'affichage pures en unit, composants partagés en `dom` (`.claude/rules/vitest/components.md`) ; le parcours se vérifie au `/verify`.

## Acceptance criteria

### Scénario 1 : déclarer un mois URSSAF
**GIVEN** février 2027 à 23 700 € de CA et 6 115 € de cotisations, « À déclarer »
**WHEN** l'admin ouvre la ligne, pose « Déclarée le 2027-03-20 », dépose l'accusé PDF et enregistre
**THEN** le récapitulatif affichait 23 700 € et 6 115 € et les deux factures liées
**AND** la ligne passe « Déclarée » avec son lien de justificatif ; poser ensuite le prélèvement la passe « Prélevée »

### Scénario 2 : échéance dépassée
**GIVEN** mars 2027 « À déclarer », échéance le 2027-04-30
**WHEN** l'admin ouvre la vue URSSAF le 2027-05-02
**THEN** son badge dit « En retard » avec le glyphe `CircleAlert` au token `--destructive`

### Scénario 3 : écart après déclaration
**GIVEN** février 2027 déclaré à 23 700 €, puis une facture de 12 000 € dont le paiement passe en mars
**WHEN** l'admin ouvre la vue URSSAF
**THEN** le CA de février affiche 23 700 € précédé du glyphe d'alerte, l'infobulle disant « Déclaré : 23 700 €. Factures actuelles : 11 700 €. »

### Scénario 4 : CA3 avec TVA déductible
**GIVEN** la CA3 de janvier 2027 à 11 700,00 € de base et 2 340,00 € de TVA collectée
**WHEN** l'admin saisit 200,00 € de TVA déductible
**THEN** la ligne affiche 2 140,00 € à reverser et le récapitulatif 2 140 €

### Scénario 5 : ajouter un acompte
**GIVEN** un éditeur au réel simplifié sur 2027
**WHEN** l'admin clique « Ajouter un acompte », choisit juillet 2027 et saisit 1 000,00 €
**THEN** la ligne « Acompte juillet 2027 » apparaît dans le groupe 2027 et la CA12 de 2027 l'impute

### Scénario 6 : effacer
**GIVEN** février 2027 déclaré avec son justificatif
**WHEN** l'admin l'efface depuis la corbeille et confirme
**THEN** la ligne revient « À déclarer », sans justificatif ni dates, ses montants recalculés depuis les factures

### Scénario 7 : franchise et régime incomplet
**GIVEN** un éditeur en franchise en base, puis un éditeur au réel normal sans périodicité
**WHEN** l'admin ouvre la vue TVA
**THEN** la vue affiche l'état vide de la franchise, puis l'`Alert` qui renvoie vers la fiche de l'entreprise

## Tests à écrire

### Unit
- `src/lib/comptabilite/declarations.test.ts` (ajouts) :
  - statut d'affichage : « À déclarer » échue « En retard », déclarée jamais en retard
  - libellé d'une période TVA : exercice, mois, trimestre, acompte
- `src/config/admin-nav-items.test.ts` :
  - Déclarations active, URSSAF puis TVA, `entryHref` vers URSSAF

### Unit (composants, projet `dom`)
- `src/components/features/admin/comptabilite/declarations/DriftAmount.test.tsx` :
  - glyphe et infobulle avec les deux montants quand `drift`, montant seul sinon
- `src/components/features/admin/form/ConfirmDeleteDialog.test.tsx` :
  - titre, bouton, attente et nom accessible de la corbeille fournis par les quatre props, « Supprimer « … » ? » sans elles

## Edge cases

- **Mois à 0 €** : récapitulatif à 0 €, la déclaration se pose sans prélèvement et reste « Déclarée ».
- **Cotisations sans taux** : cellule et récapitulatif en « Taux manquant » (`ContributionsAmount` du 02), la déclaration reste possible.
- **Acompte sur un mois déjà doté d'une fiche** : le mois n'est plus proposé dans `AddVatDepositDialog`.
- **Fiche d'un exercice antérieur au régime en vigueur, reprise de Notion** : listée dans son groupe comme les autres.
- **Assujettissement à venir** : aucune période TVA tant que `vatLiableSince` n'est pas passé ; l'état vide de la franchise s'affiche.

## Architectural decisions

### Décision : écarts à la maquette tranchés pour cet écran

**Options envisagées :**
- **A. Maquette telle quelle** : `h1` écrit à la main, ligne « Franchise en base » par exercice, statut et justificatif choisis dans la modale, colonne ACRE.
- **B. Recommandations de la page d'arbitrages** : vue URSSAF proposée, écart par glyphe et infobulle, périodes réelles sans franchise avec ajout d'acompte, récapitulatif à reporter avec dates et PDF, effacement par le motif standard corbeille et confirmation, texte raccourci.

**Choix : B**

**Rationale :**
- Le statut se déduit des dates et le justificatif se dépose (03, BRAINSTORM § Feature 12 pour la Bibliothèque).
- Les arbitrages du DESIGN.md (statut, tableaux comptables, ACRE) s'appliquent tels quels.
- Arbitrage du propriétaire le 2026-12-22.
