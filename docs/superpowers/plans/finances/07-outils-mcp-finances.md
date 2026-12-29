# Outils MCP des finances et playbook : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** exposer le domaine `finances` aux agents par les sept outils génériques, l'ouvrir à l'assistant d'agent-os sans l'ouvrir aux jobs et écrire le playbook `finances-doc` du freelance-toolkit.

**Architecture:** un domaine MCP de plus sur le socle existant (`defineEntity`, `entityTable`, `domainToolsOf`), neuf entités qui appellent les fonctions de domaine des sub-projects 02 à 06 sans les changer. Une modification lit la fiche et sa version, fusionne le patch, écrit avec cette version. Les fiches enfants se lient par une page de redirection.

**Tech Stack:** `@modelcontextprotocol/server`, Zod 4, Prisma 7, Next.js 16, Vitest 5 ; Python (agent-os) ; markdown (toolkit).

**Spec:** `docs/superpowers/specs/finances/07-outils-mcp-finances-design.md`

## Global Constraints

- Prérequis sur la branche avant la première tâche : `finances/02` à `06` implémentés ; Feature 9 fusionnée (`labelOf`, `record-labels.ts`, `record-types.ts`, `record-href.ts`) ; entité `purchase` de la Feature 6 présente ; son `labelOf`, son libellé et son glyphe se posent en Step 0 de la Task 1 s'ils manquent encore, la branche de la Feature 9 partant d'avant les achats. Autres absents : s'arrêter et le dire
- Domaine `finances`, libellé « Finances », route `/api/mcp/finances`, outils `finances_search`, `_fetch`, `_query`, `_create`, `_update`, `_delete`, `_upload`
- Entités : `expense`, `loan`, `loan-phase`, `loan-balance`, `loan-document`, `placement`, `placement-statement`, `bank-account`, `forecast-scenario`
- Aucune fonction de domaine de 02 à 06 ne change, sauf la version facultative de `deleteLoan`, `deletePlacement` et `deleteStatement`. Un outil n'écrit jamais Prisma
- Modification : lire la fiche et sa version, fusionner le patch, valider la fiche fusionnée par le schéma complet de l'entité (celui de la création), écrire avec cette version ; `stale` → `toolError` qui demande de relire la fiche
- Unités à la frontière : montants en euros (deux décimales au plus), sauf le TJM d'un scénario, en euros entiers comme en base, taux d'un prêt en pourcentage annuel (0 à 100), part cible en pourcentage entier (1 à 100), jours `AAAA-MM-JJ` ; conversion en centimes et points de base avant la fonction de domaine
- Bornes redéclarées par `fields.ts` : date dans le futur refusée (restant dû, relevé, solde), montant strictement positif (dépense, capital), fin avant le début, jour de prélèvement de 1 à 31, `daysPerWeek` de 0,5 à 5 par demi-journées, `leaveDays <= workingDays`, contrepartie d'un prêt selon son type (`companyId` hors proches, `counterpartyName` entre proches, jamais les deux)
- Libellés : nom pour `expense`, `loan`, `placement`, `bank-account`, `forecast-scenario` ; `<prêt> · <Nature> du <AAAA-MM-JJ>` (phase), `<prêt> · <AAAA-MM-JJ>` (restant dû), `<prêt> · <nom de fichier>` (document), `<placement> · <AAAA-MM-JJ>` (relevé). Chaque ligne de `query` d'un enfant porte `label`
- Un agent ne retire aucun fichier : `loan-document` sans `delete` ; refusés à l'agent un prêt qui porte un document, un relevé qui porte un rapport, un placement dont un relevé en porte un
- Gain inconnu rendu `null` ; `paidIn` jamais calculé par l'outil
- Aucune lecture ne rend une clé d'objet ni une version. La lecture d'un achat (`comptabilite`) rend `expenseId`, jamais le nom de la dépense
- Dépôts : extensions `[...IMAGE_UPLOAD_EXTENSIONS, "pdf"]` ; `{ entity: "loan", id, slot: "document", name }` (name obligatoire) ; `{ entity: "placement-statement", id, slot: "report" }` (name refusé)
- Jour de lecture : `zonedToday(new Date())` ; les tests figent l'horloge au 2027-03-15 (`vi.setSystemTime`)
- agent-os : `ASSISTANT_MCP_DOMAINS` gagne `"finances"`, `JOB_MCP_DOMAINS` inchangé
- Skill : aucun champ, valeur ni gabarit recopié ; écritures selon `.claude/CLAUDE.md` § Écritures dans l'app
- Recette `/verify` modifiée en suivant `Skill[verify-creator]` ; docs en suivant leur skill (`production-doc`, `architecture-doc`)
- Tests : vrai handler par `StreamableHTTPClientTransport` (`setupMcpSession`), AAA, noms en anglais, données fictives (Acme, Globex Banque, Jane Doe) ; `just vitest <fichier>` et `just typecheck` (portfolio), `just pytest <fichier>` (agent-os). Depuis un worktree, jamais `just db` ni `docker compose`
- Aucun `git commit` pendant l'exécution

## Review Focus

- **Montant saisi en centimes par un agent** (`125050` pour 1 250,50 €) : aucun plafond ne le détecte, la description de chaque champ donne l'unité et un exemple ; un taux de prêt en points de base (`345`) est refusé par le plafond 100. Test en Task 3
- **Deux écritures croisées** (l'admin enregistre pendant que l'agent modifie) : `stale` rendu en erreur lisible, rien d'écrasé. Test en Task 2
- **Patch d'un seul champ** : les autres champs de la fiche ne bougent pas, la situation du jour d'un prêt non plus. Tests en Tasks 2 et 3
- **Suppression qui emporterait un fichier** : refusée à l'agent avant toute écriture. Tests en Tasks 3 et 4
- **Identifiant mal formé ou d'une autre entité** : `labelOf` et la page de redirection rendent introuvable, sans erreur serveur. Tests en Tasks 1 et 6

---

### Task 1 : socle du domaine et lectures par fiche

**Files:**
- Modify: `src/lib/mcp-domains.ts`, `src/lib/mcp-domains.test.ts`, `src/server/mcp/server.ts`, `src/app/api/mcp/[domain]/route.ts`, `src/lib/agent-jobs/tool-labels.ts`, `src/components/features/admin/agents/tool-icons.ts`, `src/testing/prisma.ts`
- Create: `src/server/mcp/finances/domain.ts`, `registry.ts`, `fields.ts`, `src/server/queries/finance-records.ts`
- Test: `src/app/api/mcp/[domain]/route.integration.test.ts` (ajouts), `src/server/queries/finance-records.integration.test.ts`

**Interfaces:**
- Produces :
  - `MCP_DOMAINS` gagne `"finances"` ; `MCP_DOMAIN_LABELS.finances = "Finances"` ; dans la même tâche, les `Record<McpDomain, …>` qui cassent le typage : `handlers.finances` de la route, `MCP_DOMAIN_PLACES.finances = "les finances"`, `DOMAIN_TOOL_ICONS.finances` = `TreasuryIcon` (`src/lib/icons.tsx`), glyphe de l'entrée Trésorerie du menu
  - `financesDomain: McpDomainConfig` ; `FINANCES_ENTITY_BY_NAME`, `FINANCES_ENTITIES`, `FINANCES_ENTITY_NAMES` (registre rempli par les Tasks 2 à 4)
  - `fields.ts` : `eurosField(description)`, `signedEurosField(description)`, `loanRateField` (0 à 100, deux décimales), `shareField` (1 à 100, entier), `pastDayField(description)` (refuse un jour après `zonedToday`), `chargeDayField` (1 à 31), `dailyRateField` (euros entiers, sans conversion), `centsOf(euros): number`, `eurosOf(cents): number`
  - `finance-records.ts` : `findBankAccountRecord(id)`, `findForecastScenarioRecord(id)`, `findLoanPhaseRecord(id)`, `findLoanBalanceRecord(id)`, `findLoanDocumentRecord(id)`, `findStatementRecord(id)` ; chacune rend la fiche, la version du parent verrouillable (`recordVersion`), et pour un enfant `{ parentId, parentName }` ; `null` si absente ; deux lectures de liste, `listBankAccountRecords(filter: { kind?: BankAccountKind; text?: string })` et `listForecastScenarioRecords(filter: { text?: string })`, pour la recherche et `query` de ces deux entités
  - `seedLoanDocument(loanId, data?)` (défauts : `offre.pdf`, clé sous `freelance/finances/dettes/`), `seedPlacement({ statements })` accepte un rapport facultatif sur chaque relevé (`fileKey`, `fileName`, `size`)

- [ ] **Step 0 : `purchase` au contrat de la Feature 9, s'il y manque.** `labelOf` par `findPurchaseState` (`src/server/queries/comptabilite.ts`), libellé et genre dans `src/lib/admin/record-types.ts`, glyphe `PurchaseIcon` dans `RECORD_ICONS`, cas ajouté à `src/server/mcp/record-labels.integration.test.ts`.

- [ ] **Step 1 : écrire les tests**
- `route.integration.test.ts` : `it("guards the finances domain")` → 401 sans clé, 403 avec une clé sans `finances`, liste d'outils avec
- `finance-records.integration.test.ts` : `it("reads a child with the name of its parent")` (phase → « Prêt auto ») ; `it("returns nothing for an unknown id")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest "src/app/api/mcp/[domain]/route.integration.test.ts" src/server/queries/finance-records.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** sur le modèle de `src/server/mcp/comptabilite/domain.ts`, `registry.ts` et `fields.ts`. Phrase d'instructions de `DOMAINS.finances` : finances personnelles et professionnelles du propriétaire, entités, écritures sur proposition seulement, jamais d'identifiant, de code ni de numéro de compte entier.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS. Puis `just typecheck`.

---

### Task 2 : entités à fiche simple (dépense, compte, scénario)

**Files:**
- Create: `src/server/mcp/finances/views.ts`, `src/server/mcp/finances/write.ts`, `src/server/mcp/finances/entities/expense.ts`, `bank-account.ts`, `forecast-scenario.ts`
- Modify: `src/server/mcp/finances/registry.ts`
- Test: `src/server/mcp/finances/tools.integration.test.ts`

**Interfaces:**
- Consumes : `createExpense`, `updateExpense(id, input, expectedVersion?: string)`, `deleteExpense` (`02`) ; `createBankAccount`, `updateBankAccount`, `deleteBankAccount` (`05`) ; `createForecastScenario`, `updateForecastScenario`, `deleteForecastScenario` (`06`) ; fonctions pures de `src/lib/finances/expenses.ts` et `scenarios.ts` ; `writeRecord`, `deleteRecord` (`src/server/mcp/results.ts`)
- Produces :
  - `write.ts` : `mergedUpdate<Current, Input, E>(args: { read: () => Promise<{ current: Current; version: string } | null>; merge: (current: Current) => Input; check: (input: Input) => string | null; write: (input: Input, version: string) => Promise<DomainResult<unknown, E>> }): Promise<DomainResult<unknown, E | { code: "not_found" }>>` ; `check` valide la fiche fusionnée par le schéma complet de l'entité et rend le message d'un refus, traduit en `toolError` sans écriture ; `STALE_MESSAGE` (« The record changed since it was read: fetch it again, then retry. »)
  - `views.ts` : `expenseView`, `expenseSummaryView` (coût par mois et par an, prochain prélèvement, entreprise `{ id, name }`), `bankAccountView`, `scenarioView` (jours, chiffre d'affaires, cotisations, impôt, net de l'année suivante)
  - trois entités par `defineEntity`, chacune avec `labelOf`, `search`, `fetch`, `query`, `create`, `update`, `delete`

- [ ] **Step 1 : écrire les tests** (un `describe` par entité)
- `expense` : `it("finds an expense by its name or its company")` ; `it("returns the monthly and yearly cost")` (240,00 € trimestriel → 80,00 et 960,00) ; `it("filters by usage")` ; `it("creates an expense in euros")` (`amount: 240` → `amountCents` 24000) ; `it("changes one field and keeps the others")` ; `it("turns a stale version into a readable error")` (fiche modifiée entre la lecture et l'écriture, par un `updateExpense` intercalé dans `merge`) ; `it("refuses a zero amount")` ; `it("refuses an end before the first charge given alone")` (`endsOn` seul, antérieur au premier prélèvement enregistré) ; `it("deletes with the exact name")` et `it("refuses another label")`
- `bank-account` : `it("creates an account")` ; `it("replaces the balance and its date")` ; `it("refuses a balance dated in the future")` (2027-03-16) ; `it("accepts an overdraft")` ; `it("deletes an account")`
- `forecast-scenario` : `it("returns the computed amounts of next year")` ; `it("refuses more leave than working days")` ; création, modification, suppression
- `it("returns no label for a malformed id")` sur les trois

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/mcp/finances/tools.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** sur le modèle de `src/server/mcp/comptabilite/entities/invoice.ts` : `fieldShape` local décliné en création et en modification (`.partial()`), refus de domaine traduits un par un sous `assertNever`.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS. Puis `just typecheck`.

---

### Task 3 : prêt et ses enfants

**Files:**
- Create: `src/server/mcp/finances/entities/loan.ts`, `loan-phase.ts`, `loan-balance.ts`, `loan-document.ts`, `src/server/mcp/finances/delete-refusals.ts`
- Modify: `src/server/mcp/finances/views.ts`, `registry.ts`
- Test: `src/server/mcp/finances/tools.integration.test.ts` (ajouts)

**Interfaces:**
- Consumes : `createLoan`, `updateLoan(id, input, expectedVersion?: string)`, `deleteLoan`, `saveLoanPhase(loanId, phaseId | null, input, expectedVersion?: string)`, `deleteLoanPhase`, `saveLoanBalance(loanId, balanceId | null, input, expectedVersion?: string)`, `deleteLoanBalance` (`03`) ; `phaseOn`, projection de `src/lib/finances/loan-projection.ts` ; `mergedUpdate`, lectures de `finance-records.ts`
- Produces :
  - `loanView` (champs propres, contrepartie `{ id, name }` ou nom libre, phases, restants dus, documents `{ id, name, size }`, `currentPayment`, `projectedEndOn`), `loanSummaryView`, `loanPhaseView`, `loanBalanceView`, `loanDocumentView`, chacune des trois dernières avec `label` et `loanId`
  - `loan` : création avec `balance`, `balanceOn`, `payment`, `insurance`, `rate` ; modification sur `name`, `kind`, `direction`, `companyId`, `counterpartyName`, `capital`, `startedOn`, `chargeDay`, `notes`, la situation du jour relue et renvoyée inchangée à `updateLoan`
  - `loan-phase`, `loan-balance` : `create` avec `loanId`, `update`, `delete` ; `search` rend `[]`
  - `loan-document` : `create` et `update` rendent `toolError` (« A loan document is added with finances_upload: entity loan, slot document, name. ») ; ni `deleteSchema` ni `delete`
  - `delete-refusals.ts` : `LOAN_WITH_DOCUMENTS_REFUSAL`, `loanDeleteRefusal(loan: { documents: readonly unknown[] }): string | null` ; `cascade` de `loan` = ids des phases et des restants dus lus dans `current()`

- [ ] **Step 1 : écrire les tests**
- `loan` : `it("creates a loan with its first balance and its phase")` (200 000 €, début 2024-06-05, le 5, taux 3,45, 980 €, restant dû 187 500 € au 2026-12-05 → `rateBp` 345, une phase, un restant dû) ; `it("refuses a rate given in basis points")` (`345`) ; `it("creates a loan between relatives without a company")` ; `it("refuses a company and a relative together")` ; `it("renames a loan without touching its phase or its balance")` ; `it("returns the current payment and the projected end")` ; `it("refuses an agent a loan that carries a document")` (prêt et document toujours là) ; `it("deletes a loan and names its phases and balances")`
- `loan-phase` : `it("splits the amortisation around a suspension")` (suspension du 2027-04-05 au 2027-10-04 → trois phases, la troisième au 2027-10-05 aux conditions de la première) ; `it("pushes the projected end back")` ; `it("refuses an overlap")` ; `it("deletes a phase by its label")` (« Prêt auto · Suspension du 2027-04-05 »)
- `loan-balance` : `it("adds a balance then corrects it on the same date")` ; `it("refuses a balance in the future")` ; `it("keeps the last balance")`
- `loan-document` : `it("sends creation and update to the upload tool")` ; `it("is not an entity of finances_delete")` (enum du schéma lu dans `tools/list`)
- `it("labels a child with the name of its loan")` ; `it("returns no label for a malformed id")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/mcp/finances/tools.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** Le libellé d'une phase reprend le libellé français de sa nature (`src/lib/finances/loans.ts`). `docs.delete` d'un enfant : « label is the `label` of the row returned by finances_query ».

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS. Puis `just typecheck`.

---

### Task 4 : placement et relevé

**Files:**
- Create: `src/server/mcp/finances/entities/placement.ts`, `placement-statement.ts`
- Modify: `src/server/mcp/finances/views.ts`, `registry.ts`, `delete-refusals.ts`
- Test: `src/server/mcp/finances/tools.integration.test.ts` (ajouts)

**Interfaces:**
- Consumes : `createPlacement`, `updatePlacement(id, input, expectedVersion?: string)`, `deletePlacement`, `saveStatement(statementId | null, input, file, expectedVersion?: string)`, `deleteStatement(placementId, statementId)` (`04`) ; `statementGain`, `yearFigures` (`src/lib/finances/placements.ts`)
- Produces :
  - `placementView` (champs, établissement `{ id, name }`, relevés, `years: { year, value, paidIn, gain }[]` où `gain` vaut `null` quand `yearFigures` est `unknown`, `paidIn` étant alors son `paidInCents`, année `empty` omise), `placementSummaryView`, `statementView` (`label`, `placementId`, `on`, `value`, `paidIn`, `gain: number | null`, `hasReport: boolean`)
  - `placement-statement` : `create` avec `placementId`, `on`, `value`, `paidIn` facultatif et signé ; `update` sur `on`, `value`, `paidIn` ; `search` rend `[]` ; `query` par `placementId` et `year`
  - `statementDeleteRefusal`, `placementDeleteRefusal` (un rapport porté → refus à l'agent) ; `cascade` de `placement` = ids des relevés

- [ ] **Step 1 : écrire les tests**
- `placement` : `it("creates a placement")` ; `it("changes the monthly payment and keeps the rest")` ; `it("returns value, paid-in and gain per year")` ; `it("refuses an agent a placement whose statement carries a report")`
- `placement-statement` : `it("records a statement with its paid-in amount")` (relevé de 12 000 € au 2025-12-31, puis 19 400 € au 2026-12-31 avec 6 000 € → gain 1400) ; `it("leaves the gain unknown without a paid-in amount")` (`gain` `null`) ; `it("refuses a paid-in amount on a first statement")` ; `it("refuses a second statement on the same day")` ; `it("refuses a statement in the future")` ; `it("refuses an agent a statement that carries a report")` ; `it("keeps the last statement")` ; `it("deletes a statement by its label")` (« PEA Acme · 2026-12-31 »)

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/mcp/finances/tools.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter.** Description de `paidIn` : montant net versé depuis le relevé précédent, à omettre s'il n'est pas connu, jamais estimé.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS. Puis `just typecheck`.

---

### Task 5 : dépôts, instantané et ligne du budget d'un achat

**Files:**
- Create: `src/server/mcp/finances/uploads.ts`, `src/server/mcp/finances/uploads.integration.test.ts`, `src/server/mcp/finances/tools-list.snapshot.json`
- Modify: `src/server/mcp/upload/registry.ts`, `src/server/mcp/finances/domain.ts` (`texts.upload`), `src/server/mcp/comptabilite/entities/purchase.ts`, `src/server/mcp/comptabilite/views.ts`, `src/server/mcp/comptabilite/tools-list.snapshot.json`
- Test: `src/server/mcp/finances/tools.integration.test.ts`, `src/server/mcp/comptabilite/tools.integration.test.ts` (ajouts)

**Interfaces:**
- Consumes : `addLoanDocument(loanId, file)` et `saveStatement` qui rendent `{ fileKey, previousFileKey }` (`03`, `04`) ; `fileOf`, `stored`, `rejection` (`src/server/mcp/upload/stored-file.ts`), `resolvedOrThrow` (`upload/attach.ts`), `IMAGE_UPLOAD_EXTENSIONS`, `DomainUploads` ; `findStatementRecord`
- Produces :
  - `financesUploads: DomainUploads`, branché sous `UPLOADS.finances`
  - `purchase` : champ `expenseId` (uuid, nullable) en création et en modification ; lecture avec `expenseId` ; refus `expense_not_found` et dépense hors usage Pro en `toolError` (leurs deux `case` existent depuis `02`, leurs messages se révisent ici)

- [ ] **Step 1 : écrire les tests**
- `uploads.integration.test.ts` (outil puis `PUT` de la route, R2 simulé) : `it("adds a document to a loan under its name")` ; `it("refuses a loan document without a name")` ; `it("refuses a name on a statement report")` ; `it("sets then replaces the report of a statement")` (ancien objet retiré, valeur et versé du relevé inchangés) ; `it("refuses a ticket for a statement that does not exist")` ; `it("drops the object when the statement is gone at upload")` (`target_gone`) ; `it("refuses a file type outside images and PDF")`
- `tools.integration.test.ts` : `it("matches the tool list snapshot")` (`toMatchFileSnapshot`) ; `it("opens every entity from the thread")` et `it("publishes every entity to the assistant")` écrits ici, verts en Task 6
- `comptabilite/tools.integration.test.ts` : `it("links a purchase to a professional budget line")` ; `it("refuses a personal budget line")` ; `it("refuses an unknown budget line")` ; `it("clears the budget line")` ; `it("returns the budget line id without its name")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/mcp/finances/uploads.integration.test.ts src/server/mcp/finances/tools.integration.test.ts src/server/mcp/comptabilite/tools.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** sur le modèle de `src/server/mcp/missions/uploads.ts` (`resolveTarget`, `check`, `store`). `store` d'un rapport : relire le relevé, renvoyer `placementId`, `on`, `valueCents`, `paidInCents` et la version du placement à `saveStatement` avec le fichier.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS, sauf les deux garde-fous de la Task 6. Puis `just typecheck`.

---

### Task 6 : assistant, fil de l'admin, recette et docs

**Files:**
- Create: `src/lib/finances/record-links.ts`, `src/lib/finances/record-links.test.ts`, `src/app/admin/(protected)/finances/fiche/[entity]/[id]/page.tsx`, `loading.tsx`, `.claude/skills/verify/scripts/agents-finances.mjs`
- Modify: `src/lib/admin/routes.ts`, `src/lib/admin/record-href.ts`, `src/lib/admin/record-href.test.ts`, `src/lib/admin/record-types.ts`, `src/server/mcp/record-labels.ts`, `src/server/mcp/record-labels.integration.test.ts`, `src/lib/schemas/assistant.ts`, `src/lib/assistant/page-context.ts`, `src/lib/assistant/page-context.test.ts`, `src/components/features/admin/agents/tool-icons.ts` (`RECORD_ICONS`), `.claude/skills/verify/scripts/run_all.mjs`, `.claude/skills/verify/SKILL.md`, `docs/PRODUCTION.md`, `docs/ARCHITECTURE.md`, `docs/registre-traitements.md` (hors dépôt)

**Interfaces:**
- Consumes : `expenseDetailHref`, `loanDetailHref`, `placementDetailHref`, `bankAccountDetailHref`, `ADMIN_FORECAST_PATH` ; lectures de `finance-records.ts`
- Produces :
  - `FINANCE_ENTITIES` (les neuf noms, `as const`), `type FinanceEntity`, `isFinanceEntity(value): value is FinanceEntity`, `financeRecordHref(entity: FinanceEntity, id: string): string | null` (fiche simple → vue détail ; scénario → Prévisionnel ; enfant → `financeRecordPath(entity, id)` ; identifiant hors uuid → `null`)
  - `financeRecordPath(entity, id)` = `/admin/finances/fiche/<entity>/<id>` ; la page redirige un enfant vers la vue détail de son parent, `notFound()` sinon
  - `ASSISTANT_ENTITIES` étale `FINANCE_ENTITIES` ; `ENTITY_PATHS` : Budget → `expense`, Dettes → `loan`, Investissement → `placement`, Trésorerie → `bank-account`
  - `NAMED_ENTITIES` reçoit les neuf entités ; `record-types.ts` leur libellé et leur genre (« la dépense », « le prêt », « la phase », « le restant dû », « le document », « le placement », « le relevé », « le compte », « le scénario ») ; `RECORD_ICONS` leur glyphe (ceux de `src/lib/finances/*` et de `src/lib/icons.tsx`)

- [ ] **Step 1 : écrire les tests**
- `record-links.test.ts` : `it("links each simple record to its detail view")` ; `it("links a child to the redirect page")` ; `it("links nothing for a malformed id")`
- `record-href.test.ts` : `it("links a finances record")`
- `page-context.test.ts` : `it("names the open expense, loan, placement and bank account")` ; `it("ignores a forged detail on a finances page")`
- `record-labels.integration.test.ts` (`FINANCE_TEST_TABLES` réinitialisées) : `it("labels each finances record")` ; `it("prefixes a child with its parent")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/finances/record-links.test.ts src/lib/admin/record-href.test.ts src/lib/assistant/page-context.test.ts src/server/mcp/record-labels.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter**, page de redirection sur le modèle de `src/app/admin/(protected)/missions/fiche/[entity]/[id]/page.tsx`.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande, plus `just vitest src/server/mcp/finances/tools.integration.test.ts`. Expected : PASS, garde-fous de la Task 5 compris. Puis `just typecheck`.

- [ ] **Step 5 : recette `/verify`** (`Skill[verify-creator]`). `agents-finances.mjs` sur le modèle de `agents-comptabilite.mjs`, données sous le préfixe du passage : clés créées par l'écran (401, 403, 200) ; sept outils listés ; dépense créée, lue, supprimée ; prêt créé, suspension ajoutée, relue par l'écran Dettes ; relevé créé puis rapport déposé par la commande `curl` rendue, rejeu refusé, rapport lu par la seule route admin ; suppression du relevé à rapport refusée à l'agent ; nettoyage par SQL et retrait de l'objet par l'écran. Ligne dans `run_all.mjs`, ligne de flux et effets dans `SKILL.md` (le rapport déposé écrit dans le bucket admin de dev).

Run : `just verify agents-finances`
Expected : sortie sans échec, code 0.

- [ ] **Step 6 : docs.** `PRODUCTION.md` (`Skill[production-doc]`) : smoke test du domaine, `finances` parmi les domaines de la clé du poste et de celle d'agent-os, réservé à l'assistant par le profil. `ARCHITECTURE.md` (`Skill[architecture-doc]`) : domaine MCP `finances`. Registre : assistant et clients MCP du propriétaire en destinataires.

---

### Task 7 : PR croisée agent-os

**Files (dépôt `agent-os`, branche dédiée depuis `develop`) :**
- Modify: `src/agent_os/profiles/catalog.py` (`ASSISTANT_MCP_DOMAINS`)
- Modify, sans toucher à `JOB_MCP_DOMAINS` (à relever par `grep -rn "comptabilite"` sur les mentions de domaines) : tests, stub MCP de la recette `/verify`, ADR des profils et de l'isolation des sessions, `docs/PRODUCTION.md`, règle `mcp-tools.md`

- [ ] **Step 1 : adapter les tests** qui figent les domaines de l'assistant : il gagne `finances`, un job garde les siens.
- [ ] **Step 2 : lancer, constater l'échec**

Run : `just pytest` sur les fichiers de test relevés par le grep. Expected : FAIL.

- [ ] **Step 3 : implémenter** le tuple, le stub MCP du domaine et les docs.
- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS. La PR se fusionne après la release du portfolio et l'élargissement des clés (`docs/PRODUCTION.md` du portfolio, « Ouvrir un domaine à agent-os »).

---

### Task 8 : skill finances-doc

**Files (dépôt des skills, le freelance-toolkit) :**
- Create: `.claude/skills/finances-doc/SKILL.md` (via `Skill[skill-creator]`), `.claude/skills/finances-doc/examples/` (une proposition de relevé depuis un rapport, une proposition de prêt depuis une offre ; données fictives)
- Modify: `.claude/CLAUDE.md` (table des skills, l'app source des finances), `index.yaml` (renvoi)
- Modify : `.claude/skills/comptabilite-doc/SKILL.md`, § Réviser les taux : le plafond de la micro-entreprise se demande et se saisit avec les taux (livré côté app par `06`), sans recopier ni champ ni valeur
- Produces : branche `feat/finances-app`, créée depuis `main`, et sa PR, fusionnée après la reprise (plan `08`)

- [ ] **Step 0 : préparer le dépôt** (propriétaire, guidé) : `git status --short` sans ligne, sinon STOP ; `git switch main && git pull --ff-only` ; branche `feat/finances-app`, créée depuis `main` si le plan `06` ne l'a pas déjà fait
- [ ] **Step 1 : écrire le skill** sur la forme de `missions-doc` : Mission (renvoi aux descriptions des outils `finances_*` et à la rule), Entités (les neuf, parents et enfants), Vocabulaire (versé, gain inconnu, restant dû, phase, minimum vital), Procédures et règles du spec § Skill `finances-doc`.
- [ ] **Step 2 : vérifier** qu'aucun champ recopié ni outil Notion n'y figure

Run : `grep -rn -i "notion\|collection://\|amountCents\|paidInCents" .claude/skills/finances-doc`
Expected : aucune ligne.
- [ ] **Step 3 : point de reprise (propriétaire)** : commit, push et PR de `feat/finances-app`, non fusionnée avant la fin du plan `08`.
