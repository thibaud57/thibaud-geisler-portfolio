---
feature: "Feature 7 : Finances"
subproject: "dettes"
goal: "Suivre chaque prêt (immobilier, à la consommation, entre proches) par ses phases, ses restants dus datés et ses documents, puis en tirer la mensualité du moment, la date de fin et la part des prêts dans le budget."
status: "implemented"
complexity: "L"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["01-fichiers-prives-chiffres-design.md", "02-budget-design.md"]
date: "2026-12-24"
---

# Dettes : prêts, phases et restants dus

## Scope

Couvre l'écran Dettes (liste, indicateurs, courbe du restant dû, vue détail, formulaire d'un prêt, phases, restants dus datés, documents déposés, suppression), le calcul de la suite d'un prêt depuis son dernier restant dû, puis le groupe et la vue « Prêts » du Budget avec leur part du minimum vital. Exclut l'échéancier ligne à ligne de la banque, les simulations d'une stratégie de prêt, les outils MCP (`07-outils-mcp-finances`) et la reprise des données Notion (`08-reprise-gel-notion-finances`).

### État livré

À la fin de ce sub-project, on peut : enregistrer un prêt avec son restant dû et sa mensualité, lire sa date de fin calculée, lui ajouter d'un geste une suspension de six mois et voir la date de fin reculer d'autant, sa ligne du Budget passer à 0 € et le minimum vital baisser, puis déposer l'offre de prêt et la rouvrir depuis la vue détail.

## Dependencies

- `01-fichiers-prives-chiffres-design.md` (statut: approved) : les documents d'un prêt sont des fichiers privés chiffrés.
- `02-budget-design.md` (statut: approved) : schema `finances`, écran Budget, minimum vital, types d'entreprise.

Hors de cette feature : mêmes prérequis de code que `02` (`Purchase`, `GlyphTile`), absents de `develop` à la date du spec.

## Références de design

- **Maquette** : `isDettes`, `dlgFinForm` (`pret-form`, `phase-pret-form`, `document-pret-form`), `dlgFinDetail` (prêt), confirmation `delete-pret`, entrée « Dettes » du menu Finances ; `isBudget` (groupe « Prêts », vue `prets`). Validés par le propriétaire le 2026-12-24
- **Design system** : `AdminPageShell`, `FactCard`, `Card`, `Chart`, `DataTable`, `TitleCell`, `CompanyLogoTile`, `GlyphTile`, `Badge`, `DetailDialog`, `TitledBlock`, `Dialog`, `ItemRow`, `ConfirmDeleteDialog`, `Select`, `RadioGroup`, `Combobox`, `DateField`, `OptionalDateField`, `FileDropZone`, `PatternsAdmin`, `PatternsAdminModals`, `PatternsAdminFields`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`
- **Écarts à la maquette** : un prêt accordé (« Je prête ») reste hors des indicateurs, de la courbe, du pied de table et du Budget, là où la maquette l'additionne aux emprunts ; la dernière phase peut rester sans date de fin ; la courbe prend ses années du prêt le plus long au lieu d'une liste fixe ; une fin non calculable s'écrit « Non calculable » ; une suspension ne porte aucune mensualité, seule son assurance pouvant rester due ; le sous-titre d'une ligne suspendue se lit « Reprend en <mois année> », « Suspendu » sans reprise connue

## Files touched

- **À modifier** : `prisma/schema.prisma` (enums `LoanKind`, `LoanDirection`, `LoanPhaseNature` ; modèles `Loan`, `LoanPhase`, `LoanBalance`, `LoanDocument` ; `Company.loans`)
- **À créer** : `prisma/migrations/<horodatage>_loans/migration.sql` (tables, `CHECK`)
- **À modifier** : `src/lib/ids.ts` (`loanIdSchema`, `loanPhaseIdSchema`, `loanBalanceIdSchema`, `loanDocumentIdSchema`), `src/server/record-version.ts` (`LOCKABLE_TABLES`), `src/testing/test-tables.ts`, `src/testing/prisma.ts` (`seedLoan`), `src/testing/finances.ts`
- **À créer** : `src/lib/finances/loans.ts` (libellés, glyphes, statut, mensualité du moment, prochaine échéance, part remboursée), `src/lib/finances/loan-projection.ts` (suite du prêt, date de fin, restant dû en fin d'année), `src/lib/finances/loan-views.ts` (lignes, pied, indicateurs, points de la courbe), `src/lib/finances/loan-files.ts` (extensions)
- **À modifier** : `src/lib/finances/budget-views.ts` (vue `prets`, lignes de prêt, groupe « Prêts », `budgetVitalCents`, aide de « Par mois »)
- **À créer** : `src/lib/schemas/loan.ts` (prêt, phase, restant dû)
- **À modifier** : `src/lib/asset-keys.ts` (`loanDocumentKey`, dossier `freelance/finances/dettes`, `FOLDER_CAPTIONS`, `RecordFolder`), `src/server/queries/assets.ts` (le document d'un prêt compte comme utilisé)
- **À créer** : `src/server/finances/loans.ts` (écritures du prêt, de ses phases, de ses restants dus, de ses documents), `src/server/finances/storage.ts` (dépôt et retrait d'un document)
- **À modifier** : `src/server/queries/finances.ts` (prêts de l'écran Dettes et du Budget)
- **À créer** : `src/server/actions/loans.ts`, `src/server/actions/loans.types.ts`
- **À modifier**, pour le refus de suppression d'une entreprise liée à un prêt : `src/server/queries/companies.ts`, `src/server/crm/companies.ts`, `src/lib/crm/companies.ts`, `src/server/actions/companies.ts`, `src/server/actions/companies.types.ts`, `src/components/features/admin/companies/DeleteCompanyDialog.tsx`, `src/server/mcp/crm/delete-refusals.ts`, `src/server/mcp/crm/entities/company.ts`, `src/server/mcp/crm/tools-list.snapshot.json`, `src/lib/crm/companies.test.ts`
- **À modifier** : `src/lib/admin/routes.ts` (`ADMIN_LOANS_PATH`, `loanDetailHref`, vue `prets` de `ADMIN_BUDGET_VIEW_PATHS`), `src/config/admin-nav-items.ts` (entrée Dettes, sous-entrée Prêts de Budget), `src/lib/icons.tsx` (`LoanIcon`)
- **À créer** : `src/app/admin/(protected)/dettes/page.tsx`, `loading.tsx` ; `src/app/admin/(protected)/budget/prets/page.tsx`, `loading.tsx`
- **À créer** : `src/components/features/admin/finances/dettes/` (`LoansPage.tsx`, `LoansTable.tsx`, `loan-columns.tsx`, `loan-table-widths.ts`, `loan-detail.tsx`, `LoanIndicators.tsx`, `LoanBalanceChart.tsx`, `LoanFormDialog.tsx`, `LoanFields.tsx`, `LoanPhasesBlock.tsx`, `LoanPhaseFormDialog.tsx`, `LoanBalancesBlock.tsx`, `LoanDocumentsBlock.tsx`, `LoanDocumentDialog.tsx`, `DeleteLoanDialog.tsx`, `NewLoanHeaderButton.tsx`)
- **À modifier** : `src/components/features/admin/finances/budget/` (`BudgetViewPage.tsx`, `BudgetTable.tsx`, `budget-columns.tsx`, `budget-table-widths.ts`, `BudgetIndicators.tsx`), `src/config/admin-nav-items.test.ts`, `.claude/rules/shadcn-ui/admin.md` (exception de Budget étendue à la vue Prêts)
- **À modifier** : `prisma/seed.ts` (prêts fictifs, établissements financiers)
- **À créer** : `.claude/skills/verify/scripts/dettes.mjs` ; **à modifier** : `run_all.mjs` et `budget.mjs` du même dossier, `.claude/skills/verify/SKILL.md`
- **À modifier** : `docs/ARCHITECTURE.md` (dossier du bucket), `docs/PRODUCTION.md` (formats déposés), `docs/registre-traitements.md` (hors dépôt)
- **À créer ou à modifier** : les fichiers de test listés en § Tests à écrire

## Architecture approach

- **Modèles** (schema `finances`, `.claude/rules/prisma/data-modeling.md`, `.claude/rules/prisma/schema-migrations.md`) :
  - `Loan` : `name`, `kind`, `direction`, `companyId` facultatif (`Company`, `onDelete: Restrict`), `counterpartyName` facultatif, `capitalCents`, `startedOn`, `chargeDay` (1 à 31), `notes`
  - `LoanPhase` : `loanId` (`onDelete: Cascade`), `nature`, `startsOn`, `endsOn` facultatif, `rateBp` (taux annuel en centièmes de pour cent), `paymentCents` (hors assurance), `insuranceCents`
  - `LoanBalance` : `loanId` (`Cascade`), `on`, `balanceCents`, `@@unique([loanId, on])`
  - `LoanDocument` : `loanId` (`Cascade`), `fileKey` unique, `fileName`, `size`
  - `LoanKind` : `IMMOBILIER`, `CONSOMMATION`, `ENTRE_PROCHES` ; `LoanDirection` : `EMPRUNTE`, `PRETE` ; `LoanPhaseNature` : `AMORTISSEMENT`, `DIFFERE`, `SUSPENSION`
  - `CHECK` : une contrepartie et une seule (`companyId`, ou `counterpartyName` non vide, sur le modèle de `Signal_owner_check`), montants positifs ou nuls, capital strictement positif, `chargeDay` entre 1 et 31, `rateBp` entre 0 et 10000, `endsOn >= startsOn`, mensualité nulle pour une `SUSPENSION`, `size > 0`
- **Contrepartie** : un établissement est une entreprise du CRM (`CompanyCombobox`), un proche un simple nom sans fiche. La liste propose toutes les entreprises, un prêteur ou un emprunteur n'étant pas forcément une banque (employeur, organisme public, société, etc.), là où la maquette se limite aux établissements financiers (décidé par le propriétaire le 2026-12-25). Le type « Entre proches » impose le nom, les deux autres l'entreprise : règle du domaine, qui efface l'autre champ au changement de type.
- **Phase d'un jour** (`phaseOn(phases, jour)`, seule lecture du statut, de la mensualité, des échéances et de la suite) : la phase qui couvre le jour, à défaut la dernière commencée avant lui. Une phase datée se prolonge donc tant qu'aucune autre ne lui succède ; aucune phase ne s'applique avant la première.
- **Écriture d'une phase** : les phases ne se chevauchent pas. Une nouvelle phase contenue dans une phase existante la scinde : l'existante s'arrête la veille puis reprend le lendemain de la nouvelle, aux mêmes conditions, tant que la nouvelle a une fin. Tout autre chevauchement est refusé. Seule la dernière phase peut rester sans fin. Modifier la fin d'une phase déplace au lendemain de la nouvelle fin le début de la phase qui commençait au lendemain de l'ancienne, à condition qu'il lui reste au moins un jour ; une phase non contiguë ne bouge pas (décision du propriétaire, 2026-12-25).
- **Restant dû** : celui du relevé le plus récent. Le prêteur fait foi : un nouveau restant dû corrige toute dérive du calcul, intérêts ajoutés au capital compris. Un prêt garde toujours au moins un restant dû.
- **Règles du moment** (`src/lib/finances/loans.ts`, fonctions pures, jour de lecture en argument) :
  - statut, dans cet ordre : `SOLDE` (dernier restant dû nul), `SUSPENDU` ou `DIFFERE` (nature de la phase du jour), `EN_COURS`
  - mensualité du moment = mensualité + assurance de la phase du jour ; 0 pour un prêt soldé ou avant sa première phase
  - une phase « se paie » quand sa mensualité et son assurance ne sont pas toutes deux nulles
  - prochaine échéance : le premier `chargeDay`, jour de lecture compris, dont la phase se paie, cherché sur 480 mois ; jour ramené au dernier du mois
  - remboursé = 1 − restant dû ÷ capital, borné à 0
- **Suite du prêt** (`src/lib/finances/loan-projection.ts`) : une échéance à chaque `chargeDay` strictement postérieur au dernier relevé. À chaque échéance, selon la phase de ce jour : en amortissement, restant = restant + `Math.round(restant × rateBp ÷ 120000)` − mensualité hors assurance, borné à 0 ; en différé et en suspension, le restant ne bouge pas. Un restant de la suite sous 1 € vaut 0. Sans solde en 480 échéances, la fin est non calculable.
- **Restant dû à une date** : à la date du dernier relevé ou après, celui de la suite ; avant, celui du dernier relevé antérieur ; à défaut, le capital si le prêt a commencé, 0 sinon.
- **Remboursé dans l'année** : pour chaque emprunt, prêt soldé dans l'année compris, restant dû au 31 décembre précédent (le plus petit du dernier relevé antérieur et du restant calculé à cette date depuis les seuls relevés antérieurs ; le capital pour un prêt né dans l'année, le premier relevé de l'année pour un prêt plus ancien sans relevé antérieur) − dernier restant dû, borné à 0.
- **Prêt accordé** (`PRETE`) : il s'enregistre et se suit comme un emprunt, mais reste hors des indicateurs, de la courbe, du pied de table, du Budget et du minimum vital, qui ne comptent que ce qui est dû.
- **Écritures** (`src/server/finances/loans.ts`, `DomainResult`, `.claude/rules/prisma/locking.md`) : `createLoan`, `updateLoan`, `deleteLoan`, `saveLoanPhase`, `deleteLoanPhase`, `saveLoanBalance`, `deleteLoanBalance`, `addLoanDocument`, `deleteLoanDocument`. Chacune verrouille le prêt (`lockRow(tx, "Loan", id)`), comme un CRA pour ses documents, puis touche `Loan.updatedAt` : la version du prêt couvre ses phases, ses relevés et ses documents. Les formulaires du prêt et d'une phase et la modification d'un relevé envoient cette version (`checkRowVersion`).
  - le formulaire d'un prêt porte aussi sa situation du moment : à la création, il crée le premier restant dû et une phase d'amortissement sans fin qui commence au début du prêt ; à la modification, mensualité, assurance et taux écrivent la phase du jour quand elle est un amortissement, sinon s'affichent en lecture seule ; le restant dû s'écrit à sa date, corrigé si elle existe déjà, ajouté sinon. À la modification, un montant différent de celui du dernier relevé date le restant dû d'aujourd'hui tant que la date n'a pas été choisie à la main (décision du propriétaire, 2026-12-25)
  - refus : chevauchement de phases hors scission, phase sans fin qui n'est pas la dernière, dernier restant dû supprimé, relevé déplacé sur la date d'un autre, relevé futur ou antérieur au début du prêt, début du prêt déplacé après un relevé
- **Documents** (ADR-029, `.claude/rules/nextjs/assets.md`) : extensions de `MISSION_DOCUMENT_EXTENSIONS`, dossier `freelance/finances/dettes` du bucket admin, donc gardé par la session et chiffré par le module de `01` (`isGuardedAssetKey`). Ordre des effets de `withCheckedStoredFile`, plafond de `src/lib/file-limits.ts`. Supprimer un prêt retire ses fichiers.
- **Écran Dettes** (`.claude/rules/shadcn-ui/admin.md`, `.claude/rules/shadcn-ui/admin-textes.md`, `.claude/rules/nextjs/auth.md`) : `/admin/dettes`, une seule vue, entrée du menu entre Budget et Investissement.
  - Indicateurs : Restant dû, Par mois (assurance comprise), Prochain prêt soldé (parmi les fins calculables à venir), Remboursé dans l'année (en capital). Vides sans emprunt en cours.
  - Carte « Restant dû en fin d'année » (`Chart` en aire, comme `WorkedDaysChart`) : de l'année du jour à la dernière année de fin calculable, pas = arrondi supérieur de l'écart ÷ 6, dernière année toujours présente, deux années au moins. Un prêt à la fin non calculable y reste constant sans allonger l'axe.
  - Table triée par restant dû décroissant, première colonne en `TitleCell` (logo de l'établissement, sinon `GlyphTile` du proche), pied aux totaux des emprunts.
  - Vue détail dans l'ordre de la rule : champs courts, Notes, puis les blocs Phases, Restants dus et Documents, en `DetailBlock` et `ItemRow` comme les tâches d'un chantier. Un restant dû s'ajoute et se modifie en ligne. Une phase et un document passent par leur modale : la vue détail se ferme (`closeThen`) puis se rouvre à l'enregistrement.
  - Formulaire du prêt identique à l'ajout et à la modification.
- **Budget** : `BUDGET_VIEWS` reçoit `prets` (`/admin/budget/prets`, « Mensualités des prêts », action « Ouvrir Dettes », table sans groupe ni colonnes Usage, Catégorie, Fréquence, Fin et Notes, sans indicateur Minimum vital) ; le sous-menu devient Tout, Perso, Pro, Prêts.
  - `BudgetRow` reçoit `{ kind: "loan" }`, `BudgetGroup` reçoit `"loans"` : groupe « Prêts » des vues Tout et Perso, entre « Dépenses » et « Achats ponctuels ». Une ligne par emprunt non soldé, usage Perso, catégorie « Prêt », fréquence « Mensuel », montant = mensualité du moment, prochain prélèvement = prochaine échéance, sous-titre au prêteur, ou « Reprend en <mois année> » pour un prêt suspendu, « Suspendu » sans reprise connue. Sa ligne ouvre le prêt dans Dettes.
  - Une ligne de prêt compte dans Par mois, Par an (12 mensualités du moment), le pied, la méta de son groupe et l'indicateur Prochain prélèvement.
  - Minimum vital : `budgetVitalCents(expenses, loans, today)` (`src/lib/finances/budget-views.ts`) = `vitalMinimumCents` des dépenses + mensualités du moment des emprunts. C'est la valeur que lira la trésorerie (`05`). Son aide passe à « dépenses et prêts ».
  - Aide de « Par mois » : le détail par groupe non nul (« 218,00 € de dépenses, 254,00 € de prêts »), affiché à partir de deux groupes.
  - Sous-titres : « Tout ce qui sort chaque mois : dépenses, prêts et achats ponctuels. » et « Les dépenses personnelles et les prêts. »
- **Entreprise liée** : un prêt est une cause de refus de suppression de son établissement, au même titre qu'une dépense (`02`) : nommé à l'écran, compté seulement pour un agent.
- **Tests** : règles pures en unit, écritures en intégration, R2 simulé, données fictives (`.claude/rules/vitest/setup.md`, `.claude/rules/vitest/mocks-assertions.md`).

## Acceptance criteria

Lecture au 2027-03-15. Prêt de départ : « Prêt auto », à la consommation, emprunté à « Globex Banque » le 2025-03-10, capital 9 000,00 €, prélevé le 10, restant dû 3 000,00 € au 2027-03-10, une phase d'amortissement sans fin à 250,00 € par mois, 4,00 € d'assurance, taux 0 %.

### Scénario 1 : mensualité et date de fin
**GIVEN** le prêt de départ
**WHEN** l'admin ouvre Dettes
**THEN** sa ligne affiche 3 000,00 € de restant dû, 254,00 € de mensualité, 67 % remboursé et une fin en mars 2028
**AND** sa prochaine échéance est le 2027-04-10

### Scénario 2 : une suspension recule la fin et sort du budget
**GIVEN** le prêt de départ
**WHEN** l'admin ajoute une phase « Suspension » du 2027-04-01 au 2027-09-30, sans assurance, puis lit l'écran le 2027-04-15
**THEN** le prêt a trois phases (amortissement jusqu'au 2027-03-31, suspension, amortissement sans fin depuis le 2027-10-01), il est « Suspendu » et sa fin passe à septembre 2028
**AND** sa ligne du Budget affiche 0,00 € avec « Reprend en octobre 2027 », le minimum vital baissant de 254,00 €

### Scénario 3 : intérêts
**GIVEN** un prêt prélevé le 5, au restant dû de 10 000,00 € au 2027-03-05, à 6,00 % et 500,00 € par mois hors assurance
**WHEN** la suite est calculée
**THEN** le restant dû vaut 9 550,00 € au 2027-04-05 puis 9 097,75 € au 2027-05-05

### Scénario 4 : le prêteur fait foi
**GIVEN** le prêt de départ
**WHEN** l'admin enregistre un restant dû de 2 700,00 € au 2027-03-12
**THEN** la table affiche 2 700,00 € et une fin en février 2028
**AND** enregistrer 2 650,00 € à la même date corrige le relevé sans en créer un second

### Scénario 5 : prêt entre proches
**GIVEN** le type « Entre proches »
**WHEN** l'admin saisit « Jane Doe » comme prêteur, sans intérêt ni assurance
**THEN** le prêt s'enregistre sans fiche d'entreprise, sa vignette au glyphe d'un proche, son taux affiché « Sans intérêt »

### Scénario 6 : prêt accordé
**GIVEN** un prêt « Je prête » de 2 000,00 € à « Jane Doe »
**WHEN** l'admin lit Dettes et Budget
**THEN** le prêt figure dans la table avec « Prêt accordé »
**AND** ni les indicateurs, ni la courbe, ni le pied, ni le Budget ne le comptent

### Scénario 7 : document
**GIVEN** le prêt de départ
**WHEN** l'admin dépose « Offre de prêt.pdf » depuis la vue détail
**THEN** le bloc Documents la liste et son lien l'ouvre sous la session admin
**AND** l'objet stocké est chiffré, la route publique des assets répond 404 pour sa clé ; supprimer le prêt le retire du bucket

### Scénario 8 : remboursé dans l'année
**GIVEN** le prêt de départ, avec un relevé de 3 750,00 € au 2026-12-10
**WHEN** l'admin lit l'indicateur
**THEN** « Remboursé en 2027 » affiche 750,00 €

## Tests à écrire

### Unit
- `src/lib/finances/loans.test.ts` :
  - `phaseOn` : phase couvrante, phase datée prolongée, jour entre deux phases, jour avant la première
  - statut dans son ordre, mensualité du moment avec et sans assurance, nulle pour un prêt soldé
  - prochaine échéance : jour de lecture compris, jour passé ce mois, phase suspendue avec et sans reprise, jour 31 ramené à la fin du mois
  - part remboursée
- `src/lib/finances/loan-projection.test.ts` :
  - scénarios 1 à 4, relevé pris avant le prélèvement du mois, palier de mensualité entre deux phases, différé sans amortissement, dernière phase prolongée, restant sous 1 € soldé, mensualité sous les intérêts → non calculable
  - restant dû à une date : après le dernier relevé, entre deux relevés, avant le premier, avant le début du prêt
- `src/lib/finances/loan-views.test.ts` :
  - indicateurs et pied sans les prêts accordés ni soldés, indicateurs vides sans emprunt, prochain prêt soldé sans les fins dépassées ni non calculables
  - remboursé dans l'année : scénario 8, prêt né dans l'année, prêt soldé dans l'année, jamais négatif
  - années de la courbe : pas, dernière année présente, fin non calculable
- `src/lib/finances/budget-views.test.ts` (ajouts) :
  - groupe et vue « Prêts », ligne suspendue à 0 et ses deux sous-titres, prêt soldé et prêt accordé absents, `budgetVitalCents`, Par an d'une ligne de prêt, aide de « Par mois »
- `src/lib/schemas/loan.test.ts` :
  - contrepartie selon le type, taux à virgule converti, jour hors de 1 à 31 refusé, fin de phase avant son début refusée, mensualité d'une suspension refusée
- `src/server/actions/loans.test.ts` :
  - refus sans session avant toute lecture, dépôt refusé sans appel à R2, refus du domaine posé sur son champ

### Integration
- `src/server/finances/schema.integration.test.ts` (ajouts) :
  - `CHECK` des quatre tables, contrepartie unique et non vide, relevé unique par jour, cascade à la suppression du prêt
- `src/server/finances/loans.integration.test.ts` :
  - création avec son restant dû et sa phase, modification de la phase du jour, restant dû corrigé puis ajouté, `stale`
  - phase insérée qui scinde l'existante (scénario 2), chevauchement à cheval sur deux phases refusé, phase sans fin au milieu refusée, dernier restant dû conservé, relevé déplacé sur une date prise refusé
  - version du prêt changée par l'écriture d'une phase, d'un relevé et d'un document : formulaire du prêt refusé `stale`
  - document déposé chiffré (objet marqué `TGPF`), 404 sur la route publique, fichier retiré si l'écriture échoue, fichiers retirés à la suppression du prêt
- `src/server/queries/finances.integration.test.ts` (ajouts) :
  - scénarios 2 et 6 de bout en bout, Budget compris
- `src/server/crm/companies.integration.test.ts`, `src/server/mcp/crm/tools.integration.test.ts` (ajouts) :
  - suppression d'un établissement lié à un prêt refusée, sans nom de prêt côté outil

## Edge cases

- **Intérêts d'un différé ou d'une suspension** : le calcul laisse le restant dû inchangé. Si la banque les ajoute au capital, le prochain restant dû saisi le corrige.
- **Mensualité qui ne couvre pas les intérêts** : fin « Non calculable », le prêt reste dans les totaux.
- **Trou entre deux phases** : la phase précédente continue de s'appliquer.
- **Fin calculée dépassée sans relevé à 0** : le prêt reste « En cours » et compte dans les totaux jusqu'au relevé qui le solde ; « Prochain prêt soldé » l'ignore.
- **Restant dû au-dessus du capital** : accepté, la part remboursée s'affichant à 0 %.
- **Remboursement anticipé** : un restant dû plus bas à sa date, puis une phase à la nouvelle mensualité si elle change.
- **Prêt entre proches remboursé sans échéancier** : chaque remboursement se constate par un nouveau restant dû ; une phase à 0 € convient.
- **Prêt soldé** : il garde sa ligne et son historique, hors de tous les totaux ; sa fin est la date du relevé à 0.
- **Entre proches au-delà des seuils légaux** (écrit, déclaration) : hors de l'app.
- **Document remplacé** : il se supprime puis se redépose.

## Architectural decisions

### Décision : d'où vient le restant dû

**Options envisagées :**
- **A. Restants dus saisis** à leur date, la suite calculée depuis le dernier.
- **B. Échéancier complet** recopié de la banque, une ligne par échéance.
- **C. Tout calculé** depuis le capital, le taux et la mensualité.

**Choix : A**

**Rationale :**
- Le chiffre de la banque fait foi et tient en une saisie par an, sans recopier 300 échéances.
- Un calcul depuis l'origine dérive au premier palier, différé ou remboursement anticipé.
- Décidé avec le propriétaire à la décomposition.

### Décision : paliers, différés et suspensions

**Options envisagées :**
- **A. Phases datées** portant taux, mensualité et assurance.
- **B. Champs du prêt écrasés** à chaque changement.

**Choix : A**

**Rationale :**
- Un prêt à paliers connaît ses mensualités futures dès la signature : la date de fin en dépend.
- Une suspension passée reste lisible, la suivante se prépare d'avance.

### Décision : contrepartie d'un prêt

**Options envisagées :**
- **A. Entreprise du CRM pour un établissement, nom libre pour un proche.**
- **B. Nom libre partout.**
- **C. Fiche pour chacun**, proche compris.

**Choix : A**

**Rationale :**
- Une banque sert aussi aux comptes et aux placements : une seule fiche, son logo partout.
- Un proche n'a rien à faire dans le CRM.
- Décidé par le propriétaire le 2026-12-24.

### Décision : prêt accordé

**Options envisagées :**
- **A. Suivi dans la même liste, hors des totaux.**
- **B. Additionné aux emprunts**, comme dans la maquette.
- **C. Non géré.**

**Choix : A**

**Rationale :**
- Restant dû, mensualités et minimum vital disent ce qui est dû : une créance les fausserait.
- La table, les phases et les relevés conviennent tels quels à un prêt accordé.
