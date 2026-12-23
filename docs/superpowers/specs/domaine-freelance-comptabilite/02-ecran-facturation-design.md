---
feature: "Feature 6 : Domaine freelance Comptabilité"
subproject: "ecran-facturation"
goal: "Livrer l'écran Facturation de l'espace admin, où une facture Indy s'enregistre depuis le CRA du mois avec son PDF et se suit jusqu'au paiement, avec les taux de la société sur sa fiche et les factures visibles depuis la mission."
status: "implemented"
complexity: "L"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["01-factures-donnees-design.md"]
date: "2026-12-22"
---

# Écran Facturation

## Scope

Couvre l'entrée Facturation du menu et ses quatre vues (clients actifs, bilan par année, en attente, journal), les indicateurs, le tableau avec ses totaux, ses filtres et ses colonnes, les CRA à facturer en lignes du tableau, le formulaire d'une facture ouvert depuis Facturation ou depuis le CRA d'une mission, le détail, la suppression, la card des taux de la société sur la fiche de la société de l'éditeur, la colonne Factures de la card Phases, le total « facturés » de la carte TJM de la page Mission et l'action Facturer de l'onglet CRA. Exclut les déclarations (04), l'affichage des documents comptables dans la Bibliothèque (Feature 12), la palette de commandes et ses raccourcis (absente du code), les outils MCP (05).

### État livré

À la fin de ce sub-project, on peut : depuis Facturation (vue Clients actifs), voir la ligne « À établir » d'un CRA envoyé, enregistrer sa facture Indy avec son PDF, la retrouver dans les vues, les indicateurs et le pied de totaux, la passer payée, voir son numéro dans la card Phases de la mission et saisir les taux sur la fiche de sa société.

## Dependencies

- `01-factures-donnees-design.md` (statut: implemented) : modèle, services, Server Actions et lectures des factures et des taux.

Hors de cette feature : le mécanisme des glyphes d'état teintés (`tintedIcons` de `src/lib/tinted-icon.ts`, `Tone` de `src/lib/tone.ts`, DESIGN.md § Icônes), les colonnes nommées des phases (`phaseColumns()` de `phase-columns.tsx`) et le total « facturés » de la carte TJM (`billedAmount`, `MissionFacts`), livrés depuis 2.17.0.

## Références de design

- **Maquette** : `isFacturation`, `dlgFactForm`, confirmation `delete-facture`, confirmation `delete-cra`, `isMissions` (tableau des phases, `facturesList`), `isCompanyForm` (bloc « TVA de l'éditeur » de la card Entité légale), groupe `comptabilite` du menu
- **Design system** : `AdminPageShell`, `DataTable`, `TitleCell`, `StackedCell`, `TruncateTooltip`, `EmptyValue`, `RowActionButton`, `Badge`, `BadgeList`, `SearchInput`, `FacetFilter`, `OptionsPopover`, `PaginationFooter`, `Card`, `Dialog`, `DetailDialog`, `ConfirmDeleteDialog`, `Select`, `RadioGroup`, `DateField`, `PatternsAdmin`, `PatternsAdminModals`, `PatternsAdminCells`, `PatternsAdminToolbar`, `PatternsAdminFields`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`

## Files touched

- **À modifier** : `src/config/admin-nav-items.ts` (Facturation active, icône `ReceiptEuro`, sous-entrées des quatre vues)
- **À modifier** : `src/lib/admin/routes.ts` (chemins des vues sous `ADMIN_BILLING_PATH`)
- **À créer** : `src/app/admin/(protected)/facturation/page.tsx` (Journal), `src/app/admin/(protected)/facturation/clients-actifs/page.tsx`, `src/app/admin/(protected)/facturation/annee/page.tsx`, `src/app/admin/(protected)/facturation/en-attente/page.tsx`, chacune avec son `loading.tsx` (`.claude/rules/nextjs/auth.md`)
- **À modifier** : `src/components/features/admin/display/FactCard.tsx` (glyphe facultatif devant le libellé), `src/components/features/admin/form/DateField.tsx` (aide persistante), `src/components/features/admin/table/clickable-row.ts` (libellé de l'arrêt clavier fourni par la ligne)
- **À créer** : `src/components/features/admin/comptabilite/ContributionsAmount.tsx` (montant de cotisations, taux en infobulle focusable, « Taux manquant »)
- **À modifier** : `src/server/queries/legal.ts` (`findPublisherCompanyId`, pour le lien vers la fiche de l'entreprise de l'éditeur)
- **À créer** : `src/lib/comptabilite/invoice-views.ts` (filtre, tri, groupement, titres et sous-titres des vues)
- **À modifier** : `src/lib/comptabilite/invoices.ts` (`INVOICE_STATUS_ICONS`, statut d'affichage `A_ETABLIR` d'une ligne de CRA, CRA à facturer, indicateurs de l'année)
- **À modifier** : `src/lib/currency.ts` (`formatEuroCents`, montant au centime ; `formatBasisPoints`, taux en pourcentage)
- **À modifier** : `src/server/queries/comptabilite.ts` (CRA à facturer, options du champ CRA du formulaire, taux pré-rempli)
- **À modifier** : `src/server/queries/missions.ts` (numéros des factures de chaque phase, facture de chaque CRA, total HT facturé de la mission)
- **À modifier** : `src/components/features/admin/table/DataTable.tsx` (pied de totaux et méta d'en-tête de groupe, optionnels)
- **À créer** : `src/components/features/admin/comptabilite/facturation/InvoicesViewPage.tsx`, `InvoicesTable.tsx`, `invoice-columns.tsx`, `invoice-table-widths.ts`, `InvoiceIndicators.tsx`, `invoice-detail.tsx`, `InvoiceFormDialog.tsx`, `InvoiceFields.tsx`, `DeleteInvoiceDialog.tsx`, `NewInvoiceHeaderButton.tsx`
- **À modifier** : `src/components/layout/admin/AdminListPage.tsx` (repli du `<Suspense>` fourni par la page, pour le squelette des indicateurs)
- **À créer** : `src/components/features/admin/companies/AccountingRatesCard.tsx`, `AccountingRateFormDialog.tsx`, `DeleteAccountingRateDialog.tsx`
- **À modifier** : `src/components/features/admin/companies/CompanyForm.tsx` (card des taux dans la colonne latérale, sous `LegalEntityCard`, pour la société de l'éditeur) et la page qui lui passe ses données
- **À modifier** : `src/components/features/admin/missions/PhasesCard.tsx` (colonne Factures, ajoutée à sa liste de colonnes)
- **À modifier** : `src/lib/missions/phases.ts` et son test (retrait de `billedAmount`), `src/app/admin/(protected)/missions/[companyId]/page.tsx` (total « facturés » lu sur les factures)
- **À modifier** : `src/components/features/admin/missions/cra/activity-report-columns.tsx`, `ActivityReportsCard.tsx` (colonne Facture : numéro ou action Facturer), `src/app/admin/(protected)/missions/[companyId]/cra/page.tsx` (contexte du formulaire de facture)
- **À modifier** : `src/components/features/admin/missions/cra/DeleteActivityReportDialog.tsx` (texte : la facture du mois reste)
- **À créer** : les fichiers de test listés en § Tests à écrire
- **À modifier** : `src/config/admin-nav-items.test.ts` (entrées de Facturation)
- **À modifier** : `docs/DESIGN.md` (Mapping Composants : indicateurs d'un écran de liste, pied de totaux de `DataTable` ; § Icônes : table des statuts comptables ; Conventions : montants au centime ; sous-rubrique Arbitrages)

## Architecture approach

- **Vues en sous-routes**, sur le modèle des Opportunités (`OpportunitiesViewPage`, `src/lib/crm/opportunity-views.ts`, `.claude/rules/shadcn-ui/admin.md` « Vues d'une liste ») : la vue complète, Journal de facturation, sur la route racine `/admin/facturation`, seule à recevoir les liens `?detail=<id>` ; les vues de travail en sous-routes, `/admin/facturation/clients-actifs` (vue d'arrivée), `/admin/facturation/annee` (Bilan par année), `/admin/facturation/en-attente` (En attente de paiement). Le menu les range dans cet ordre, Journal en dernier ; `entryHref` mène à Clients actifs. Une vue de travail ne masque que les colonnes que son filtre rend constantes ou vides (Paiement dans En attente). Chaque page est un Server Component qui lit `findInvoicesForAdmin(now)` et les CRA à facturer sous `<Suspense>` (`.claude/rules/nextjs/server-client-components.md`, `.claude/rules/nextjs/data-fetching.md`, `.claude/rules/nextjs/rendering-caching.md`).
  - Clients actifs : factures des missions en cours (`isMissionOngoing`) et tout CRA à facturer, mission en cours ou terminée (décision du propriétaire, 2026-12-22 : le dernier CRA d'une mission finie reste à facturer), groupés par client de la mission (`missionClientIdOf`, client final, comme la maquette : groupe « Acme », lignes facturées à Globex), groupes par nom (`localeCompare` en `fr`), lignes par rang décroissant, les lignes « À établir » épinglées en tête de leur groupe ; un client qui n'a que des lignes « À établir » forme un groupe.
  - Bilan par année : factures groupées par année de prestation (`month`), années décroissantes, lignes par rang décroissant.
  - En attente : factures `EN_ATTENTE` et `EN_RETARD`, sans groupe, mois de prestation croissant puis rang.
  - Journal : toutes les factures, groupées par client de la mission comme Clients actifs, rang décroissant ; un `Alert` `warning` nomme les factures manquantes (`missingRanks`, « Facture n° 3 manquante ») au-dessus du tableau et dit quoi faire.
  - Titre de chaque page = nom de sa vue (« Clients actifs », « Bilan par année », « En attente de paiement », « Journal de facturation »), sous-titre de l'écran `isFacturation` de la maquette : arbitrage du propriétaire sur capture le 2026-12-22, par exception à la règle des textes qui veut l'entité dans le titre d'une vue.
- **CRA à facturer en lignes du tableau** (arbitrage 1A) : un CRA d'au moins un jour, sans facture, envoyé (`sentAt`) ou dont le mois est écoulé. Sa ligne a le statut d'affichage `A_ETABLIR`, sa quantité, son TJM et un HT estimé (jours × TJM de la phase) en `text-muted-foreground`, comme la maquette, son mois sous un tiret dans la colonne Facture, ses autres cellules en `EmptyValue`. Elle n'a pas de vue détail : le clic sur la ligne, Entrée et le bouton de sa colonne Actions (`RowActionButton`, glyphe `FilePlus`, nom accessible « Enregistrer la facture de <mois> ») ouvrent le formulaire sur ce CRA et l'arrêt clavier de la ligne annonce « Enregistrer la facture : <mois>, <client> » (`clickableRowProps` reçoit le libellé entier de la ligne au lieu de préfixer « Voir le détail »). Les lignes du tableau sont une union discriminée `{ kind: "invoice" } | { kind: "to_issue" }`. Une ligne « À établir » suit la recherche (cocontractant, client final) et les facettes (« À établir » est une option de la facette Statut dans la seule vue Clients actifs) ; elle n'entre ni dans les totaux, ni dans les indicateurs, ni dans le compte du groupe ; le pied de pagination, qui la compte, prend le nom « ligne ». Son statut d'affichage n'est jamais stocké : `type InvoiceRowStatus = InvoiceStatus | "A_ETABLIR"` (`src/lib/comptabilite/invoices.ts`), sur lequel se règlent libellés et glyphes.
- **Statut** (arbitrage 2B) : `EnumBadge` `secondary`, glyphe Lucide coloré par le token de son état, jamais le texte ni le fond (DESIGN.md § Icônes, règle des énumérations d'état) : `PAYEE` `CircleCheck` `--success`, `EN_ATTENTE` `Clock` `--warning` (« En attente », là où la maquette écrit « En attente de paiement », pour une colonne au plus juste : arbitrage du propriétaire, 2026-12-23), `EN_RETARD` `CircleAlert` `--destructive`, `A_ETABLIR` `CircleDashed` `--muted-foreground`. Mécanisme des autres énumérations d'état de l'admin, sans rien y ajouter : `INVOICE_STATUS_ICONS`, table unique de glyphes et de teintes passée à `tintedIcons` (`{ PAYEE: [CircleCheck, "success"], … }`), à côté de `INVOICE_STATUS_LABELS` (libellé « À établir » ajouté) ; `EnumBadge`, `headerBadge` et les options lisent cette table telle quelle. Le panneau des filtres reste en libellé seul (DESIGN.md § Icônes).
- **Indicateurs** (arbitrage 3B) : `FactGrid` de trois `FactCard` (libellé au registre Label de la maquette), valeur neutre, glyphe coloré devant le libellé (`FactCard` gagne une prop `icon` facultative, qui reçoit un glyphe déjà teinté par `tintedIcon`) ; libellés de la maquette et glyphes : Total HT (`ReceiptEuro`, `--muted-foreground` : HT des factures émises dans l'année civile en cours, jour de Paris), Encaissé (`CircleCheck`, `--success` : HT des factures payées dans l'année), En attente (`Clock`, `--warning` : HT de toutes les factures impayées). Mêmes valeurs dans les quatre vues, indépendantes des filtres. Le repli du `<Suspense>` montre le squelette des trois cards au-dessus de celui de la table.
- **Totaux et groupes** (arbitrage 4A) : `DataTable` gagne trois props optionnelles (`sections`, `footer`, `rowAriaLabel`), sans changer les écrans existants. Le `groupBy` actuel reste celui des vues ordonnées (colonne `#`, glisser-déposer, groupes masqués dès un tri, une recherche ou une facette).
  - `sections` : groupement d'affichage, distinct de `groupBy`, qui reste visible sous recherche, facettes et tri. L'appelant fournit la clé et le libellé d'un groupe, l'ordre des groupes, une méta calculée sur les lignes filtrées du groupe (`(rows) => string`, un élément ou plusieurs séparés par « · ») et les lignes épinglées en tête de leur groupe quel que soit le tri. Le tri s'applique à l'intérieur de chaque groupe ; celui de la colonne que les groupes reprennent (Client, Année) range les groupes. La ligne de groupe est le composant commun `GroupRow` (`src/components/features/admin/table/GroupRow.tsx`, livré hors de cette feature, déjà employé par `DataTable` et `TableCard`) : il porte le cadre (fond `bg-muted/50`, collage à gauche) et rend « TITRE - contenu 1 · contenu 2 · … », le tout au registre Label, comme la ligne de groupe des Tags, quel que soit le nombre d'éléments après le tiret : le compte pour `groupBy` (« Expertises - 4 »), la méta pour `sections` (« Acme - 2 factures · 23 700,00 € HT »). Le rendu des vues ordonnées ne change pas ; la maquette rend la même ligne sur `isFacturation` et `isDeclarations`.
  - `footer` : `(filteredRows) => cellules`, calculé par l'appelant sur toute la liste filtrée (pas la page), rendu dans `TableFooter`, dont le fond `bg-muted/50` et la graisse `font-medium` sont ceux de la ligne de groupe. La première cellule porte « Total » comme la maquette, une colonne sans somme reste vide, les cellules collées à gauche gardent un fond opaque.

  Le pied somme les factures de la liste filtrée, hors lignes « À établir » : Total HT, TVA, TTC, Cotisations, Net après cotisations, Provision, Net réel (une facture en `rate_missing` n'entre pas dans les quatre derniers). La quantité n'est pas sommée, jours et heures se mêlant. Méta d'un groupe : « N facture(s) · X HT », sur ses factures seules ; un groupe qui n'a que des lignes « À établir » dit « À établir ».
- **Barre d'outils** : recherche sur le numéro, le cocontractant et le client final ; facettes Année, Statut, Facturé à (`OptionsPopover`, `FacetFilter`) ; popover des colonnes. Colonnes de `FACT_COLS` de la maquette, sauf ACRE et TVA oui ou non (le taux de TVA vide dit la franchise) :
  - affichées par défaut, dans cet ordre : Facture (le numéro, son mois et son année dessous ; `EmptyValue` au-dessus du mois tant que la facture n'existe pas), Client, Statut, Quantité, TJM, Total HT, TVA, TTC, Cotisations, Net réel, Échéance, Paiement. Le mois passe sous le numéro, là où la maquette lui garde une colonne sans année (arbitrage du propriétaire sur rendu, 2026-12-22) ; Statut suit Client, pour se lire sans défiler à 1280px ; TVA et TTC ne sont affichées par défaut que si la société est assujettie au jour (`isVatLiable`), une liste en franchise n'y montrant que des tirets ;
  - dans « Colonnes » : Mois, Année, Unité, Taux de TVA, Taux de cotisations, Net après cotisations, Provision, Émission, PDF, Notes ;
  - un libellé par donnée, lu dans `INVOICE_FIELD_LABELS` par la colonne, le détail, le formulaire et le pied (`.claude/rules/shadcn-ui/admin-textes.md`), ceux des en-têtes validés sur capture le 2026-12-22 : « Facture » (première colonne, « N° de facture » restant celui du champ), « Total HT », « TVA », « TTC », « Cotisations », « Provision », « Net réel », « Émission », « Échéance », « Paiement » ;
  - Cotisations par le composant partagé `ContributionsAmount`, repris par les Déclarations (04) : le montant et en infobulle focusable (`FocusableTooltip`), son taux appliqué, « 25,8 % » ou « 12,9 %, réduit par l'ACRE » ; sans taux, « Taux manquant » précédé de `TriangleAlert` en `text-warning` (motif de `MissingDocument` des CRA), lié à la fiche de l'entreprise de l'éditeur ;
  - PDF : lien « PDF » à glyphe `FileDown` vers la route gardée, comme la colonne PDF des CRA (`activity-report-columns.tsx`) ;
  - toute valeur absente en `EmptyValue`, jamais une cellule blanche.

  Facture toujours affichée, en `TitleCell`. Client en `ClientCell`, le composant de l'Historique : logo de 28px et nom du client de la mission, « via <cocontractant> » dessous quand il diffère, là où la maquette titre la colonne « Facturé à » et met le cocontractant d'abord (arbitrage du propriétaire sur rendu, 2026-12-22) ; les liens vers les fiches se lisent dans le détail et la facette Facturé à reste. Montants, taux et quantités à droite en `tabular-nums` (DESIGN.md « Valeurs numériques »), sans police mono ; dates en `formatDateOnly`.
- **Montants** : `formatEuroCents` (`Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2 })` sur des centimes), `formatBasisPoints` (« 25,8 % »). `formatEuros` reste pour les TJM et montants de phase.
- **Formulaire** (arbitrage 5B) : `FormDialog` et `FormDialogForm` (DESIGN.md « Formulaire en modale »), dépôt du PDF sur le modèle de `ContractDocumentFormDialog.tsx` (`useActionState`, `useSaveFeedback`, `useFormActionSubmit`, `FileDropZone`, `RecordVersionField`). Champs, dans l'ordre :
  - CRA à facturer : `SingleSelectCombobox` des CRA d'au moins un jour sans facture, avec recherche comme la pièce contractuelle d'une phase (« client via ESN · mois · n j »), aide « Facturé à <cocontractant>, phase <libellé> » ; absent quand le CRA est déjà choisi (ligne « À établir », onglet CRA, modification) : il se lit dans la description, comme les autres modales de l'admin (arbitrage du propriétaire sur rendu, 2026-12-23) ;
  - N° de facture, aide « Tel qu'imprimé sur la facture Indy » ;
  - Unité (`RadioGroup` Jour, Heure) ; Quantité (pré-remplie depuis le CRA à l'unité Jour, vide à l'unité Heure) ; TJM (pré-rempli depuis la phase) ;
  - Taux de TVA (pré-rempli à 20 % quand la société est assujettie au jour de l'ouverture, `isVatLiable`, évalué une fois à l'ouverture et pas recalculé quand « Émission » change), aide « Vide : franchise en base. 0 : autoliquidation » ; Base HT soumise à TVA, aide « Seulement pour une facture mixte » ;
  - Émission (`DateField`, qui gagne une prop `help` relayée à `FormField`), aide « Échéance le <date> » ; Paiement (`OptionalDateField`) ;
  - Notes (`NotesField`) ; PDF de la facture par `FileDropZone` comme les pièces contractuelles (`ContractDocumentFields`) : « Fichier actuel : <nom> » dans son rappel, un nouveau dépôt remplace le fichier, qui ne part qu'à l'enregistrement, aucune phrase d'aide de plus (`pdf`, `MAX_FILE_BYTES`).

  Titre « Nouvelle facture » ou « Modifier <numéro> », description « Enregistrer la facture Indy d'un CRA. », « Facturer le CRA de <mois> (<n> j) pour <client> via <ESN>. » ou « Modifier la facture de <mois> pour <client> via <ESN>. ». Erreurs du domaine rendues sur leur champ selon la correspondance de `InvoiceFormState` (plan du 01, Task 10) ; `stale` en erreur de formulaire.
- **Détail** : `DetailDialog` ouvert au clic de ligne (`?detail=`, `useRowDetail`) sur le modèle de la maquette : titre « <Mois Année> - <client> (<ESN>) », sous-titre « <numéro> · <phase> », badge du statut en en-tête (DESIGN.md, en-tête par données), puis une grille de deux colonnes aux libellés de `INVOICE_FIELD_LABELS` : Facturé à, Client final, Quantité, TJM, Total HT, TTC (« Sans TVA (franchise en base) » en franchise), Cotisations (`ContributionsAmount`), Net après cotisations, Provision (montant et taux), Net réel, Émission, Échéance, Paiement, dans l'ordre des colonnes ; Notes dans sa propre section de texte (`textSection`, `.claude/rules/shadcn-ui/admin.md`) ; PDF en `linkActions`. Pied Fermer et Modifier. Valeurs absentes en `EmptyValue`.
- **Suppression** : corbeille après le crayon dans la colonne Actions de la ligne, comme la maquette et les autres listes ; `ConfirmDeleteDialog`, nom = numéro, texte de la maquette `delete-facture` sur la numérotation continue, rappel que la facture reste dans Indy (`.claude/rules/shadcn-ui/admin-textes.md`).
- **Taux de la société** (arbitrage 6A) : card « Taux de cotisations et de provision » dans la colonne latérale de la fiche entreprise, sous `LegalEntityCard`, rendue à la même condition que le bloc « TVA de l'éditeur » (`legalEntity.publisher`, déjà lu par la fiche) ; la page de la fiche ne lit `findAccountingRatesForAdmin()` que dans ce cas et la card n'existe pas à la création d'une entreprise. Elle se rend par `TableCard` (DESIGN.md « Card à tableau ») : colonnes À partir du, Taux de cotisations (`StackedCell`, « Réduit par l'ACRE » dessous quand il l'est), Taux de provision, Actions ; bouton d'ajout dans l'en-tête ; état vide par `EmptyState` (« Aucun taux », « Les cotisations et la provision ne se calculent pas sans taux. »). `AccountingRateFormDialog` : À partir du, Taux de cotisations, `RadioGroup` « Taux plein » ou « Réduit par l'ACRE » (un choix soumis par un formulaire, là où la maquette pose un `Switch`, réservé à un réglage appliqué à l'instant), Taux de provision ; libellés de `ACCOUNTING_RATE_FIELD_LABELS` ; suppression en `ConfirmDeleteDialog`.
- **Mission** (arbitrage 7A) : colonne Factures de la card Phases, insérée avant Statut dans la liste que `PhasesCard` compose depuis `phaseColumns()` (la fiche d'une expérience compose la sienne sans elle), `BadgeList` des numéros sur une rangée (`max={1}` : le premier numéro, lié à son détail dans le Journal, puis « +N », l'infobulle nommant les autres), alignée à gauche comme toute colonne de badges ; sa largeur se mesure sur le rendu à la taille minimale de la fenêtre (un badge de numéro et « +N »), la card ne devant pas déborder : la période passe sous le nom de la phase (`StackedCell`), le TJM sous le montant, sans unité, l'infobulle du montant disant le calcul (« 60 j à 600 € / jour »), et leurs deux colonnes disparaissent de cette card, là où la maquette les garde (arbitrage du propriétaire sur rendu, 2026-12-22) ; colonne Facture de l'onglet CRA : numéro (lien vers le détail dans le Journal, `/admin/facturation?detail=<id>`) ou bouton « Facturer » en `outline` `sm` quand le CRA est à facturer (un bouton d'ajout dans une card reste `outline`, le vert allant à l'action principale d'un en-tête de liste ou d'un pied de fenêtre), qui ouvre le formulaire de facture sur ce CRA dans la page mission. Le total « facturés » de la carte TJM (`MissionFacts`), estimé jusque-là par les jours des CRA envoyés au TJM de leur phase (`billedAmount`), devient la somme HT des factures de la mission, arrondie à l'euro, vide sans facture : la carte ne change pas, seul son calcul (décision du propriétaire, 2026-12-22). `DeleteActivityReportDialog` ajoute « La facture de ce mois reste enregistrée. » quand le CRA en a une (le texte `delete-cra` de la maquette parle de la Bibliothèque, hors périmètre).
- **Menu** : Facturation reçoit `href`, ses quatre `subItems` dans l'ordre des vues, aux libellés de la maquette (« Clients actifs », « Année », « En attente », « Journal »), et l'icône `ReceiptEuro` de la maquette ; les vues sont des liens, une remise des filtres à zéro au changement de vue venant du remontage de la page.
- **Composants** : un composant par rôle, cadre partagé et contenu de l'écran séparés (`.claude/rules/react/components.md`, `.claude/rules/shadcn-ui/components.md`, `.claude/rules/tailwind/conventions.md`) ; aucune valeur visuelle en dur, tokens du DESIGN.md.
- **Tests** : règles pures en unit (vues, CRA à facturer, indicateurs, formats), composants partagés modifiés en `dom` (`.claude/rules/vitest/components.md`) ; l'écran se vérifie au `/verify`.

## Acceptance criteria

### Scénario 1 : CRA à facturer
**GIVEN** une mission en cours chez Acme via Globex, phase de TJM 600 et son CRA de mars 2027 à 19 jours envoyé le 2027-03-31, sans facture
**WHEN** l'admin ouvre Facturation (vue d'arrivée Clients actifs) le 2027-04-02
**THEN** une ligne « À établir » de mars 2027 apparaît dans le groupe Acme, facturée à Globex, avec un HT estimé de 11 400,00 €
**AND** elle n'entre ni dans le pied de totaux, ni dans les indicateurs, ni dans le compte du groupe

### Scénario 2 : enregistrer la facture d'un CRA
**GIVEN** la ligne « À établir » du scénario 1
**WHEN** l'admin clique « Enregistrer la facture », saisit `F202703-3` émise le 2027-03-31 et dépose son PDF
**THEN** le formulaire nomme le CRA de mars dans sa description, 19 jours et un TJM de 600 pré-remplis
**AND** la ligne devient la facture `F202703-3` « En attente », son numéro apparaît dans la colonne Factures de la phase et dans la colonne Facture du CRA

### Scénario 3 : vues
**GIVEN** deux factures payées, une impayée échue et une impayée non échue, sur deux années de prestation
**WHEN** l'admin passe d'une vue à l'autre
**THEN** Bilan par année les groupe par année, En attente ne montre que les deux impayées sans groupe, Journal montre les quatre groupées par client de la mission

### Scénario 4 : totaux et indicateurs
**GIVEN** une mission en cours chez Acme via Globex, avec en 2027 une facture payée de 11 700,00 € HT et une impayée de 12 000,00 € HT
**WHEN** l'admin ouvre la vue Clients actifs en 2027
**THEN** les indicateurs valent Total HT 23 700,00 €, Encaissé 11 700,00 €, En attente 12 000,00 €
**AND** le pied de totaux somme 23 700,00 € HT et l'en-tête du groupe Acme dit « 2 factures · 23 700,00 € HT »

### Scénario 5 : statut en retard
**GIVEN** une facture émise le 2027-01-31, impayée
**WHEN** l'admin ouvre la vue En attente le 2027-03-03
**THEN** son badge dit « En retard » avec le glyphe `CircleAlert` au token `--destructive`

### Scénario 6 : taux de la société
**GIVEN** la fiche de la société de l'éditeur sans taux
**WHEN** l'admin ajoute un taux à partir du 2027-01-01 : cotisations 25,8 %, provision 10 %
**THEN** la card des taux le liste et les factures encaissées à partir de cette date affichent leurs cotisations et leur net réel
**AND** la card n'apparaît sur la fiche d'aucune autre entreprise

### Scénario 7 : rang manquant
**GIVEN** des factures de rangs 1, 2 et 4
**WHEN** l'admin ouvre le Journal
**THEN** un avis signale la facture n° 3 manquante

## Tests à écrire

### Unit
- `src/lib/comptabilite/invoice-views.test.ts` :
  - filtre, tri et groupement de chaque vue ; lignes « À établir » seulement dans Clients actifs, mission terminée comprise, en tête de leur groupe
- `src/lib/comptabilite/invoices.test.ts` (ajouts) :
  - CRA à facturer : envoyé, mois écoulé, mois en cours non envoyé exclu, 0 jour exclu, déjà facturé exclu
  - indicateurs : émises dans l'année, payées dans l'année, impayées toutes années
- `src/lib/currency.test.ts` :
  - montant au centime, taux en points de base rendu « 25,8 % »
- `src/config/admin-nav-items.test.ts` :
  - Facturation active, quatre sous-entrées dans l'ordre des vues

### Integration
- `src/server/queries/comptabilite.integration.test.ts` (ajouts) :
  - CRA à facturer avec HT estimé, options du champ CRA (sans facture), taux de TVA pré-rempli selon l'assujettissement
- `src/server/queries/missions.integration.test.ts` (ajouts) :
  - numéros des factures d'une phase, facture d'un CRA, total HT facturé d'une mission (vide sans facture)

### Unit (composants, projet `dom`)
- `src/components/features/admin/table/DataTable.test.tsx` :
  - pied de totaux calculé sur la liste filtrée entière, pas la page, absent sans la prop
  - `sections` : groupes gardés sous recherche et facettes, méta après le libellé, lignes épinglées en tête malgré un tri
  - écrans à `groupBy` ordonné inchangés (colonne `#`, groupes masqués sous filtre) ; libellé de l'arrêt clavier fourni par la ligne
- `src/components/features/admin/display/FactCard.test.tsx` :
  - glyphe devant le libellé, libellé seul sans lui
- `src/components/features/admin/comptabilite/ContributionsAmount.test.tsx` :
  - taux appliqué en infobulle focusable, « Taux manquant » lié à la fiche de l'entreprise de l'éditeur
- `src/components/features/admin/companies/AccountingRatesCard.test.tsx` :
  - taux listés, taux réduit marqué, état vide sans taux

## Edge cases

- **Facture à l'heure** : la ligne « À établir » estime le HT en jours ; le formulaire vide la quantité quand l'unité passe à Heure.
- **CRA envoyé pas encore facturé** : il ne compte plus dans le total « facturés » de la page Mission, qui suit les seules factures enregistrées ; il apparaît en ligne « À établir » dans Facturation.
- **Mission terminée avec une facture impayée** : la facture sort de Clients actifs et reste dans En attente et Journal.
- **Mission terminée avec un CRA à facturer** : sa ligne « À établir » reste dans Clients actifs jusqu'à sa facture.
- **CRA antérieurs à la reprise Notion (06)** : ils s'affichent « À établir » et le total « facturés » de leur mission est vide jusqu'au chargement de leurs factures, état transitoire accepté par le propriétaire (2026-12-22).
- **CRA supprimé après facture** : la facture reste dans toutes les vues ; la colonne Facture de l'onglet CRA disparaît avec lui.
- **Taux manquant** : cotisations en « Taux manquant » (`ContributionsAmount`), net et provision en `EmptyValue`, facture hors des totaux de ces colonnes.
- **Société sans assujettissement** : le taux de TVA du formulaire reste vide (franchise en base).
- **Aucun CRA à facturer** : le champ CRA du formulaire ouvert depuis l'en-tête liste les CRA sans facture ; vide, le formulaire l'annonce et ne s'enregistre pas.

## Architectural decisions

### Décision : facture « à établir »

**Options envisagées :**
- **A. Lignes du tableau** : un CRA à facturer devient une ligne « À établir » avec l'action qui ouvre le formulaire.
- **B. Bandeau** : un bandeau compte les CRA à facturer au-dessus d'un tableau de factures seules.
- **C. Depuis la mission seule** : action Facturer sur le CRA, rien dans Facturation.

**Choix : A**

**Rationale :**
- Fidèle à la maquette, qui montre « À établir » dans le tableau ; une seule liste à suivre.
- Le modèle du 01 ne crée une fiche qu'à l'émission : la ligne vient du CRA, pas d'une facture vide.
- Arbitrage du propriétaire le 2026-12-22.

### Décision : écarts à la maquette tranchés pour cet écran

**Options envisagées :**
- **A. Maquette telle quelle** : valeurs des indicateurs colorées, statut en libellé seul, tableau composé à la main, `dlgFactForm` actuel, colonne Factures absente.
- **B. Arbitrages 2B, 3B, 4A, 5B, 6A, 7A**, décrits en § Architecture approach.

**Choix : B**

**Rationale :**
- Les règles du DESIGN.md priment sur la maquette (couleur des états par le glyphe, `DataTable` pour toute liste).
- Le formulaire suit le modèle du 01 : mission, mois, cocontractant et statut se déduisent, plus de switch ACRE ni TVA.
- Arbitrage du propriétaire le 2026-12-22 ; les arbitrages qui valent pour d'autres écrans rejoignent DESIGN.md.
