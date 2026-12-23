---
feature: "Feature 6 : Domaine freelance Comptabilité"
subproject: "ecran-declarations"
goal: "Livrer l'écran Déclarations de l'espace admin, en vues URSSAF et TVA, où chaque période déduite des factures donne ses montants à reporter, se déclare, se règle et reçoit son justificatif."
status: "implemented"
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

Couvre l'entrée Déclarations du menu et ses vues URSSAF et TVA (groupes par année, colonnes, filtres, pied de totaux), la vue détail d'une période URSSAF ou TVA avec ses montants à reporter, son formulaire, l'effacement d'une déclaration, le signalement d'un écart après déclaration et d'un régime incomplet. Exclut l'ajout d'un acompte 3514 (dispositif supprimé en 2027 avec le réel simplifié, cf. 03), le dépôt d'une déclaration auprès de l'URSSAF ou des impôts, la Bibliothèque (Feature 12) et les outils MCP (05).

### État livré

À la fin de ce sub-project, on peut : depuis `/admin/declarations/urssaf`, ouvrir février 2027, recopier le CA et les cotisations de sa vue détail, poser la date de déclaration et déposer l'accusé, puis la date de prélèvement ; depuis `/admin/declarations/tva`, saisir la TVA déductible d'une CA3 et la voir déduite de l'à reverser.

## Dependencies

- `02-ecran-facturation-design.md` (statut: implemented) : `DataTable` avec `sections` et `footer`, `ContributionsAmount`, `findPublisherCompanyId`, `formatEuroCents`, motifs de la vue détail, du formulaire avec dépôt de fichier et du bouton d'en-tête (`NewInvoiceHeaderButton`).
- `03-declarations-donnees-design.md` (statut: implemented) : périodes, montants figés, statut, lectures et Server Actions des déclarations.

## Références de design

- **Maquette** : `isDeclarations` (vues `urssaf` et `tva`, alignée sur ce spec le 2026-12-23), `dlgUrsForm`, `dlgTvadForm`, `dlgDeleteDecl`, sous-menu de Déclarations. Le bouton « Nouvel acompte » et `dlgDepositForm` y restent dessinés mais ne se construisent pas (décision du propriétaire, 2026-12-23)
- **Design system** : `AdminPageShell`, `DataTable`, `TitleCell`, `EmptyValue`, `RowActionButton`, `Badge`, `BadgeList`, `Tooltip`, `SearchInput`, `FacetFilter`, `OptionsPopover`, `PaginationFooter`, `Card`, `Dialog`, `DetailDialog`, `StackedCell`, `Alert`, `AlertDialog`, `ConfirmDeleteDialog`, `Select`, `DateField`, `PatternsAdmin`, `PatternsAdminModals`, `PatternsAdminCells`, `PatternsAdminToolbar`, `PatternsAdminFields`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`

## Files touched

- **À modifier** : `src/config/admin-nav-items.ts` (Déclarations active, sous-entrées URSSAF et TVA), `src/config/admin-nav-items.test.ts`
- **À modifier** : `src/lib/admin/routes.ts` (chemins des deux vues sous `ADMIN_DECLARATIONS_PATH`)
- **À créer** : `src/app/admin/(protected)/declarations/page.tsx` (redirige vers URSSAF), `src/app/admin/(protected)/declarations/urssaf/page.tsx`, `src/app/admin/(protected)/declarations/tva/page.tsx`, chacune avec son `loading.tsx` (`.claude/rules/nextjs/auth.md`)
- **À modifier** : `src/lib/comptabilite/declarations.ts` (`DECLARATION_FIELD_LABELS`, `DECLARATION_STATUS_ICONS`, statut d'affichage en retard)
- **À créer** : `src/lib/comptabilite/period-ids.ts` (clé d'une période, `urssaf:AAAA-MM` ou `vat:<kind>:AAAA-MM-JJ`, identifiant de ligne et valeur de `?detail=`)
- **À modifier** : `src/lib/schemas/assistant.ts` (`detailId` accepte une clé de période)
- **À créer** : `src/components/features/admin/comptabilite/declarations/UrssafDeclarationsTable.tsx`, `VatDeclarationsTable.tsx`, `declaration-columns.tsx`, `urssaf-columns.tsx`, `vat-columns.tsx`, `declaration-table-widths.ts`, `declaration-detail.tsx`, `DriftAmount.tsx`, `DeclarationForm.tsx`, `UrssafDeclarationFormDialog.tsx`, `VatDeclarationFormDialog.tsx`, `ClearDeclarationDialog.tsx`
- **À créer** : `src/lib/comptabilite/declaration-views.ts` (lignes, totaux et règles d'affichage des deux vues), `src/components/features/admin/comptabilite/LinkedInvoices.tsx` (factures liées, partagé avec la card Phases)
- **À créer** : `src/lib/sum.ts`, `src/lib/admin/year-sections.ts` ; **à modifier** pour les partager avec Facturation : `src/lib/currency.ts`, `src/lib/comptabilite/invoice-views.ts`, `src/components/features/admin/table/table-cells.tsx`, `src/components/features/admin/form/FileDropZone.tsx` et leurs appelants
- **À modifier** : `src/server/comptabilite/declarations.ts` (la clé du verrou est celle de `period-ids.ts`), `src/server/queries/comptabilite.ts` (type `VatDeclarationsData`)
- **À créer** : `.claude/skills/verify/scripts/declarations.mjs`, avec sa ligne dans la recette
- **À modifier** : `src/components/features/admin/form/ConfirmDeleteDialog.tsx` (props optionnelles `title`, `confirmLabel`, `pendingLabel`)
- **À modifier** : `docs/DESIGN.md` (Mapping Composants : libellés facultatifs de `ConfirmDeleteDialog` ; § Icônes : statuts d'une déclaration)
- **À créer** : les fichiers de test listés en § Tests à écrire

## Architecture approach

- **Deux vues d'entités distinctes** (`.claude/rules/shadcn-ui/admin.md` « Vues d'une liste », cas d'une autre entité rattachée à la section) : `/admin/declarations/urssaf` (vue d'arrivée) et `/admin/declarations/tva`, chacune avec sa table ; la racine `/admin/declarations` redirige vers URSSAF (`redirect` de `next/navigation`). Menu : Déclarations reçoit ses deux `subItems`, URSSAF en premier. Chaque page est un Server Component qui lit `findUrssafDeclarationsForAdmin(now)` ou `findVatDeclarationsForAdmin(now)` sous `<Suspense>` (`AdminListPage`), comme Facturation (02).
- **En-tête** : `AdminPageShell` par `AdminListPage`, là où la maquette écrit un `h1` à la main ; titres « Déclarations URSSAF » et « Déclarations de TVA », sous-titres « Une période par mois, déduite des factures encaissées. » et « Les périodes de votre régime de TVA, déduites des factures encaissées. » (ceux de la maquette ne sont plus vrais après arbitrage).
- **Statut** : `EnumBadge` à glyphe coloré par le token de son état (`DECLARATION_STATUS_ICONS`, table de glyphes et de teintes passée à `tintedIcons`, comme le statut d'une facture, DESIGN.md § Icônes) : `A_DECLARER` `CircleDashed` `text-muted-foreground`, `DECLAREE` `CircleMinus` `text-info`, `PRELEVEE` `CircleCheck` `text-success`. Une période « À déclarer » dont l'échéance est passée prend `CircleAlert` `text-destructive` et le libellé « En retard », comme une facture échue (statut d'affichage `EN_RETARD` de la seule vue, jamais stocké) : le glyphe, masqué aux lecteurs d'écran, ne suffirait pas à la distinguer et la facette Statut filtre ainsi les retards.
- **Vue URSSAF** : `DataTable` à `sections` par année (années décroissantes, méta « N périodes · X € de CA · Y € de cotisations », un mois à déclarer comptant aussi), lignes par mois décroissant. Colonnes affichées par défaut, dans cet ordre : Période, Statut, Factures liées, CA déclaré, Cotisations, Échéance, Prélèvement, Actions ; dans « Colonnes » Année, Taux de cotisations, Déclaration, Justificatif, Notes. Statut suit Période, comme il suit Client dans Facturation, pour se lire sans défiler à 1280px. La colonne ACRE de la maquette disparaît, le taux du 1er du mois (ACRE compris) passant dans l'infobulle focusable du montant des cotisations (`ContributionsAmount` du 02) ; Factures liées en `BadgeList` sur une rangée comme la card Phases (`max={1}`, `invoiceDetailHref`, « +N » dont l'infobulle nomme les autres ; la vue détail les liste toutes, liées), alignée à gauche ; Échéance, Déclaration, Prélèvement en `formatDateOnly`. Montants à l'euro. Pied de totaux : CA et cotisations de la liste filtrée. Facettes Année et Statut ; recherche sur le mois et les numéros de facture, portée par la colonne Période, toujours affichée. Sans aucune période, `EmptyState` « Aucune déclaration URSSAF », « La première période apparaîtra une fois écoulé le mois de votre première facture encaissée. ».
- **Vue TVA** : `DataTable` à `sections` par année de `periodStart` (méta « N déclarations · X à reverser »), lignes par `periodStart` décroissant puis type. Colonnes affichées par défaut, dans cet ordre : Période (`StackedCell` : « Exercice 2027 », « Janvier 2027 », « T1 2027 », « Acompte juillet 2027 », le type dessous, `VAT_DECLARATION_KIND_LABELS`), Statut, Factures liées (même rendu que la vue URSSAF), Base HT, Collectée, Déductible, À reverser, Échéance, Actions ; dans « Colonnes » Année, Acomptes imputés, Déclaration, Prélèvement, Justificatif, Notes. Le type passe sous la période, pas dans une colonne à lui (arbitrage du propriétaire sur rendu, 2026-12-23 : à 1280px, la colonne de plus coupait le Statut et sortait l'Échéance de l'écran) ; il reste une facette. En-têtes courts là où la maquette écrit « Base HT encaissée », « TVA collectée », « TVA déductible », « TVA à reverser ». Montants au centime ; un montant à reverser négatif s'affiche signé, « Crédit » en `text-xs text-muted-foreground` dessous, comme le TJM sous le montant d'une phase. Un exercice en franchise n'a pas de ligne. Sans aucune période, `EmptyState` au titre neutre « Aucune déclaration de TVA » et à la description selon le régime : en franchise « Votre entreprise est en franchise en base de TVA. », sinon « La première période apparaîtra une fois écoulée. ». Pied de totaux : base, collectée, déductible, à reverser. Facettes Année, Type et Statut ; recherche sur la période et les numéros de facture.
- **Colonnes des deux vues** : un libellé par donnée, lu dans `DECLARATION_FIELD_LABELS` par la colonne, la vue détail et le formulaire (`.claude/rules/shadcn-ui/admin-textes.md`) ; largeurs mesurées sur le rendu, glyphe d'écart et mention « Crédit » compris, jamais reprises de la maquette (`.claude/rules/shadcn-ui/admin.md` « Largeur d'une colonne ») : à 1280px, menu ouvert, les colonnes par défaut tiennent sans défiler. Elles donnent aussi celles du squelette. Justificatif : un lien qui ouvre le fichier dans un onglet, glyphe `ExternalLink` et libellé « Ouvrir », comme les pièces contractuelles et les relevés, qui acceptent eux aussi une image ; `PdfDownloadLink` reste aux colonnes toujours en PDF. Toute valeur absente en `EmptyValue`.
- **Régime incomplet** : `regimeIncomplete` rend un `Alert` `warning` (DESIGN.md « Avis », le ton porte son icône et sa couleur) en tête de la vue TVA, titre « Périodicité des CA3 manquante », phrase « Renseignez-la sur la fiche de votre entreprise pour voir vos déclarations. », « la fiche de votre entreprise » étant le lien.
- **Écart après déclaration** (arbitrage A) : `DriftAmount` pose sur le montant figé concerné (CA, base ou collectée) le glyphe `TriangleAlert` `text-warning` dans une infobulle focusable (`FocusableTooltip`), « Déclaré : X. Factures actuelles : Y. » ; aucune colonne de plus.
- **Vue détail** : le clic d'une ligne ouvre la vue détail de la période, comme toute liste de l'admin et comme une facture (arbitrage du propriétaire sur rendu, 2026-12-23, plutôt qu'un formulaire à bloc récapitulatif) : c'est là que se lisent les montants à reporter. `DetailDialog` par `useRowDetail`, sans composant nouveau : titre = la période, sous-titre « Déclaration URSSAF » ou le type de TVA (un acompte se nomme par son seul mois), badge du statut. L'ordre est celui des colonnes. URSSAF : Factures liées (`BadgeList` `max={Infinity}`), CA déclaré, Cotisations (`ContributionsAmount`), Échéance, Déclaration, Prélèvement. TVA : Factures liées, Base HT, Collectée, Déductible, Acomptes imputés, À reverser, Échéance, Déclaration, Prélèvement ; pour un acompte, son montant à la place des six premiers. Montants arrondis à l'euro, ce qui se reporte ; une période déclarée montre ses montants figés, avec le glyphe d'écart s'il y a `drift`. Notes en `textSection`, justificatif en `linkActions`, pied Fermer et Modifier.
- **Identifiant d'une période** : une période n'a pas toujours de fiche, donc pas d'uuid. Sa clé (`period-ids.ts`) sert d'identifiant de ligne et s'écrit dans `?detail=`. `useRowDetail` publie la fiche ouverte à l'assistant, dont le schéma n'accepte qu'un uuid (`detailId`) : sans élargissement, tout envoi depuis une déclaration ouverte serait refusé. `detailId` accepte donc « uuid ou clé de période », par l'expression fermée `PERIOD_ID_PATTERN` : aucun texte libre n'entre dans la ligne de contexte.
- **Formulaires** : `FormDialog` et `FormDialogForm`, ouverts par le crayon ou par « Modifier ». Champs, sans le Statut (déduit des dates) ni montants recopiés (la vue détail les donne) : Déductible ou montant de l'acompte selon le type (TVA), à côté d'Échéance (`OptionalDateField`, TVA vide par défaut) ; Échéance en pleine largeur et pré-remplie (URSSAF) ; Déclaration et Prélèvement côte à côte ; Notes (`NotesField`) ; puis le justificatif par `FileDropZone` en fin de formulaire, comme la facture et les pièces contractuelles (« Fichier actuel : … », un nouveau dépôt le remplace et ne part qu'à l'enregistrement). Titre « Modifier février 2027 » ; hors d'un mois, l'article s'ajoute (`vatFormTitle` : « Modifier l'exercice 2027 », « Modifier le T1 2027 », « Modifier l'acompte de juillet 2027 »). Description qui dit l'action et le type (DESIGN.md « Formulaire en modale ») : « Modifier la déclaration URSSAF de février 2027. », « Modifier la déclaration de TVA (CA3 mensuelle). », « Modifier l'acompte de TVA de juillet 2027. », le mois par `ofMonthYear` (« d'octobre 2027 »). Erreurs : `stale` et `period_not_found` en erreur de formulaire, `debit_without_declaration` sur Prélèvement, `deposit_required` et `deposit_not_allowed` sur le montant de l'acompte, `deductible_not_allowed` sur Déductible, `file_*` sur le justificatif.
- **Effacer** : motif standard de l'admin, crayon et corbeille de `actionsColumn` en colonne Actions comme la maquette, confirmation `ConfirmDeleteDialog` (comme `DeletePhaseDialog`), sur une période qui a une fiche seulement. Quatre cas, selon ce que devient la ligne. Période déduite du régime : titre, texte et bouton de la maquette `dlgDeleteDecl`, « Effacer la déclaration « <période> » ? », « Dates, notes et justificatif sont effacés. La période reste : elle vient des factures encaissées et repasse simplement « à déclarer ». », bouton « Effacer » ; une période de TVA y perd aussi sa déductible, que le texte nomme en tête. Mois URSSAF que sa seule fiche tient dans la liste (le plus ancien, sans facture) : confirmation standard, « Aucune facture n'a été encaissée ce mois-là : la période disparaît de la liste. ». Acompte 3514 : confirmation standard « Supprimer « Acompte juillet 2027 » ? », « L'acompte n'est plus imputé à la CA12 de son exercice. ». Fiche reprise hors des règles du régime : confirmation standard, « Cette période ne vient pas de votre régime actuel : elle disparaît de la liste. ». `ConfirmDeleteDialog` titrant toujours « Supprimer « … » ? », il gagne trois props optionnelles, `title`, `confirmLabel` et `pendingLabel` (« Effacement... »), sans changer ses usages actuels ; le nom accessible de la corbeille (« Effacer la déclaration <période> ») passe par sa prop `trigger`, qui existe déjà. `successMessage` « Déclaration effacée ».
- **Ligne d'acompte** : sa vue détail et `VatDeclarationFormDialog` (montant de l'acompte modifiable, dates, justificatif, notes, sans TVA déductible) ; le mois, qui fait partie de la clé, ne se modifie pas.
- **À reverser pendant la saisie** : l'aide du champ Déductible donne le montant recalculé, « À reverser : 2 140 € » (collectée − déductible − acomptes imputés, depuis `collectedCents` et `depositsImputedCents` de `AdminVatPeriod`), comme l'aide « Échéance le … » d'une facture ; sur une période déclarée aussi, depuis la collectée figée (03).
- **Lien de l'`Alert`** : vers la fiche de l'entreprise de l'éditeur, dont la page lit l'id par `findPublisherCompanyId` (02).
- **Notes** : texte brut, tronqué avec `TruncateTooltip`, sans rendu des marqueurs.
- **Composants** : ceux de l'app d'abord, un composant shadcn se modifiant à la source au lieu d'être enveloppé (`.claude/rules/shadcn-ui/setup.md`) ; seul `DriftAmount` est nouveau, sur `FocusableTooltip`. Cadre partagé (table, badge, vue détail) et contenu de chaque vue séparés (`.claude/rules/react/components.md`, `.claude/rules/shadcn-ui/components.md`, `.claude/rules/tailwind/conventions.md`) ; textes au vouvoiement (`.claude/rules/shadcn-ui/admin-textes.md`) ; rendu serveur des lectures (`.claude/rules/nextjs/server-client-components.md`, `.claude/rules/nextjs/data-fetching.md`, `.claude/rules/nextjs/rendering-caching.md`, `.claude/rules/nextjs/routing.md`).
- **Tests** : règles d'affichage pures en unit, composants partagés en `dom` (`.claude/rules/vitest/components.md`) ; le parcours se vérifie au `/verify`.

## Acceptance criteria

### Scénario 1 : déclarer un mois URSSAF
**GIVEN** février 2027 à 23 700 € de CA et 6 115 € de cotisations, « À déclarer »
**WHEN** l'admin ouvre la ligne, clique « Modifier », pose « Déclaration » au 2027-03-20, dépose l'accusé PDF et enregistre
**THEN** la vue détail affichait 23 700 €, 6 115 € et les deux factures liées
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
**THEN** l'aide du champ dit « À reverser : 2 140 € » et la ligne affiche 2 140,00 € à reverser

### Scénario 5 : corriger un acompte repris
**GIVEN** un éditeur au réel simplifié en 2026 et l'acompte de juillet 2026 repris à 1 000,00 €
**WHEN** l'admin ouvre « Modifier » sur la ligne « Acompte juillet 2026 » et saisit 1 200,00 €
**THEN** la CA12 de 2026 impute 1 200,00 €, son à reverser suivant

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

- `src/lib/comptabilite/period-ids.test.ts` :
  - clé d'une période URSSAF et TVA, aller-retour, clé mal formée refusée
- `src/lib/schemas/assistant.test.ts` (ajouts) :
  - clé de période acceptée comme fiche ouverte, texte libre toujours refusé

### Unit (composants, projet `dom`)
- `src/components/features/admin/comptabilite/declarations/DriftAmount.test.tsx` :
  - glyphe et infobulle avec les deux montants quand `drift`, montant seul sinon
- `src/components/features/admin/form/ConfirmDeleteDialog.test.tsx` :
  - titre, bouton et attente fournis par les trois props, « Supprimer « … » ? » sans elles

## Edge cases

- **Mois à 0 €** : montants à 0 €, la déclaration se pose sans prélèvement et reste « Déclarée ».
- **Cotisations sans taux** : cellule et vue détail en « Taux manquant » (`ContributionsAmount` du 02), la déclaration reste possible. Déclarée, une période montre son montant figé, sans infobulle si aucun taux n'est plus en vigueur ; déclarée avant la saisie du taux, une valeur absente.
- **Fiche d'un exercice antérieur au régime en vigueur, reprise de Notion** : listée dans son groupe comme les autres.
- **Assujettissement à venir** : aucune période TVA tant que `vatLiableSince` n'est pas passé ; l'état vide de la franchise s'affiche.

## Architectural decisions

### Décision : écarts à la maquette tranchés pour cet écran

**Options envisagées :**
- **A. Maquette telle quelle** : `h1` écrit à la main, ligne « Franchise en base » par exercice, statut et justificatif choisis dans la modale, colonne ACRE.
- **B. Recommandations de la page d'arbitrages** : écart par glyphe et infobulle, périodes réelles sans franchise, montants à reporter dans la vue détail, dates et PDF dans le formulaire, type de TVA sous la période, effacement par le motif standard corbeille et confirmation, texte raccourci.

**Choix : B**

**Rationale :**
- Le statut se déduit des dates et le justificatif se dépose (03, BRAINSTORM § Feature 12 pour la Bibliothèque).
- Les arbitrages du DESIGN.md (statut, tableaux comptables, ACRE) s'appliquent tels quels.
- Arbitrages du propriétaire le 2026-12-22, puis le 2026-12-23 sur rendu (vue détail au clic, type sous la période), pour suivre l'écran Facturation.
