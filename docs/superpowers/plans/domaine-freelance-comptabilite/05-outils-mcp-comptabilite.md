# Outils MCP de la comptabilité et bascule du skill : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** exposer le domaine `comptabilite` aux agents par les outils MCP génériques (factures, taux de la société, déclarations URSSAF et TVA), l'ouvrir à l'assistant d'agent-os et rebrancher le skill `comptabilite-doc` du freelance-toolkit de Notion sur ces outils.

**Architecture:** domaine MCP calqué sur `src/server/mcp/missions/` (domaine, registre, entités `defineEntity`, dépôts, refus), branché sur les fonctions de domaine des sub-projects 01 et 03 ; déclarations désignées par une clé de période ; puis PR croisée `agent-os` (domaine de l'assistant) et réécriture du skill du toolkit en playbook.

**Tech Stack:** Next.js 16, MCP TypeScript SDK, Zod 4, Prisma 7, Vitest 5 ; agent-os en Python (pytest) ; freelance-toolkit en Markdown (skills Claude Code).

**Spec:** `docs/superpowers/specs/domaine-freelance-comptabilite/05-outils-mcp-comptabilite-design.md` (modèle : `docs/superpowers/specs/domaine-freelance-missions/07-outils-mcp-missions-design.md` et `08-bascule-commandes-missions-design.md`)

## Global Constraints

- Domaine `comptabilite`, libellé « Comptabilité », route `/api/mcp/comptabilite`, outils `comptabilite_search`, `_fetch`, `_query`, `_create`, `_update`, `_delete`, `_upload`
- Entités : `invoice`, `accounting-rate`, `urssaf-declaration`, `vat-declaration`
- Clés de période : `urssaf:AAAA-MM`, `vat:<VatDeclarationKind>:AAAA-MM-JJ`, expression fermée, aller-retour exact
- Unités à la frontière : taux en pourcentage, montants en euros (deux décimales au plus), jours `AAAA-MM-JJ` ; conversion en points de base et centimes avant la fonction de domaine
- Suppressions : facture (libellé = numéro), fiche de déclaration et acompte (libellé = libellé de période) ; jamais un taux ; effacer une fiche « Prélevée » refusé à l'agent
- Dépôts : `invoice` PDF seul ; déclarations PDF ou image ; période sans fiche refusée à l'émission du ticket
- agent-os : `ASSISTANT_MCP_DOMAINS = ("crm", "missions", "comptabilite")`, `JOB_MCP_DOMAINS` inchangé
- Skill : aucun champ, valeur ni gabarit recopié ; écritures selon `.claude/rules/ecritures-app.md`
- Tests : vrai handler par `StreamableHTTPClientTransport`, données fictives (Acme, Globex) ; `just vitest <fichier>` (portfolio), `just pytest <fichier>` (agent-os)
- Aucun `git commit` pendant l'exécution

## Review Focus

- **Taux saisi en points de base par un agent** (`2000` au lieu de `20`) : refus du schéma (plafond 100 %) avec un message qui donne l'unité. Test en Task 2
- **Clé de période d'un mois non déduit** (`urssaf:2031-01`) : `toolError` `period_not_found`, rien d'écrit. Test en Task 3
- **`?detail=` forgé avec du texte libre** : toujours refusé par la garde de l'assistant après élargissement. Test en Task 5
- **Worker agent-os démarré avec une clé sans le domaine** : échec explicite au démarrage, pas une session muette. Test en Task 6 (parité existante)
- **Skill basculé appelé sur une demande comptable** : aucun outil `notion-*` dans le skill. Vérification en Task 7

---

### Task 1 : socle du domaine et clés de période

**Files:**
- Modify: `src/lib/mcp-domains.ts`, `src/server/mcp/server.ts`, `src/app/api/mcp/[domain]/route.ts`, `src/lib/agent-jobs/tool-labels.ts`, `src/components/features/admin/agents/tool-icons.ts`
- Create: `src/server/mcp/comptabilite/domain.ts`, `registry.ts`, `src/lib/comptabilite/period-ids.ts` (hors de `src/server` : `assistant.ts` et les écrans l'importent côté client)
- Test: `src/lib/comptabilite/period-ids.test.ts`, `src/app/api/mcp/[domain]/route.integration.test.ts`

**Interfaces:**
- Produces :
  - `MCP_DOMAINS` gagne `"comptabilite"` ; `MCP_DOMAIN_LABELS.comptabilite = "Comptabilité"` ; dans la même tâche, les trois `Record<McpDomain, …>` qui cassent le typage dès cet ajout : `handlers.comptabilite` de la route, lieu « Comptabilité » (`MCP_DOMAIN_PLACES`), glyphe `ReceiptEuro` (`DOMAIN_TOOL_ICONS`)
  - `type PeriodId = { kind: "urssaf"; month: Date } | { kind: "vat"; declarationKind: VatDeclarationKind; periodStart: Date }` ; `formatPeriodId(id: PeriodId): string` ; `parsePeriodId(raw: string): PeriodId | null` ; `PERIOD_ID_PATTERN: RegExp`
  - `comptabiliteDomain: McpDomainConfig` ; `COMPTABILITE_ENTITY_BY_NAME`, `COMPTABILITE_ENTITIES`, `COMPTABILITE_ENTITY_NAMES` (registre vide rempli par les Tasks 2 et 3)

- [ ] **Step 1 : écrire les tests**
- `period-ids.test.ts` : `it("formats and parses URSSAF and VAT period ids")` (`urssaf:2027-02` ; `vat:CA3_MENSUELLE:2027-01-01` ; aller-retour) ; `it.each` des refus : `urssaf:2027-13`, `vat:FOO:2027-01-01`, `urssaf:2027-02 ; drop`, chaîne vide → `null`
- `route.integration.test.ts` : `it("guards the accounting domain")` → 401 sans clé, 403 avec une clé sans `comptabilite`, liste d'outils avec

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/comptabilite/period-ids.test.ts src/app/api/mcp/[domain]/route.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** sur le modèle de `src/server/mcp/missions/domain.ts` et `registry.ts` ; phrase d'instructions du domaine dans `DOMAINS`.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS.

---

### Task 2 : entités facture et taux

**Files:**
- Create: `src/server/mcp/comptabilite/entities/invoice.ts`, `entities/accounting-rate.ts`
- Modify: `src/server/mcp/comptabilite/registry.ts`
- Test: `src/server/mcp/comptabilite/tools.integration.test.ts`

**Interfaces:**
- Consumes (01) : `createInvoice`, `updateInvoice`, `deleteInvoice`, `InvoiceWriteError`, `findInvoicesForAdmin`, `createAccountingRate`, `updateAccountingRate`, `findAccountingRatesForAdmin` ; socle `defineEntity`, `writeRecord`, `deleteRecord`, `writeTexts`, `invalidateAccountingCaches`
- Produces : `invoiceEntity` (`create` depuis `activityReportId`, `delete` par numéro) ; `accountingRateEntity` (sans `deleteSchema`) ; messages d'erreur par `assertNever`

- [ ] **Step 1 : écrire les tests** (`setupMcpSession("comptabilite")`, `resetDatabase([...ACCOUNTING_TEST_TABLES, "McpUploadTicket"])`) :
- `it("creates an invoice from a report with its defaults")` : `vatRate: 20` → `vatRateBp 2000`, quantité et TJM repris du CRA et de la phase
- `it("returns domain refusals as tool errors")` : numéro pris → `isError` avec la correction ; CRA déjà facturé → `invoice_exists`
- `it("refuses a VAT rate given in basis points")` : `vatRate: 2000` → erreur de schéma qui dit « en pourcentage »
- `it("queries unpaid invoices of a year")` ; `it("fetches an invoice with its amounts and parties")`
- `it("deletes an invoice by its exact number only")` : mauvais libellé refusé, bon libellé → `{ deleted, cascade }` avec le fichier
- `it("reads and writes accounting rates but never deletes them")` : `accounting-rate` absente de l'enum de `comptabilite_delete`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/mcp/comptabilite/tools.integration.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter** sur le modèle de `src/server/mcp/missions/entities/phase.ts` (`docs` par outil, `.describe()` sur chaque champ, `.partial()` et `.nullable()` en modification).

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/mcp/comptabilite/tools.integration.test.ts`
Expected : PASS.

---

### Task 3 : entités des déclarations

**Files:**
- Create: `src/server/mcp/comptabilite/entities/urssaf-declaration.ts`, `entities/vat-declaration.ts`, `src/server/mcp/comptabilite/delete-refusals.ts`
- Modify: `src/server/mcp/comptabilite/registry.ts`, `tools.integration.test.ts`

**Interfaces:**
- Consumes (03) : `saveUrssafDeclaration`, `saveVatDeclaration`, `clearUrssafDeclaration`, `clearVatDeclaration`, `findUrssafDeclarationsForAdmin`, `findVatDeclarationsForAdmin` ; (04) `vatPeriodLabel` ; libellé d'une période URSSAF par `formatMonthYear` (`src/lib/date-time.ts`) ; Task 1 (`parsePeriodId`, `formatPeriodId`)
- Produces : `urssafDeclarationEntity` (`create` → `toolError` « utilisez `comptabilite_update` avec la clé de période ») ; `vatDeclarationEntity` (`create` = acompte 3514, mois et montant) ; `declarationDeleteRefusal(period: { status: DeclarationStatus }): string | null` (« Prélevée » refusée)

- [ ] **Step 1 : écrire les tests** (ajouts au fichier) :
- horloge figée au 2027-04-10 par `vi.setSystemTime` (comme `src/server/mcp/crm/tools.integration.test.ts`), les périodes dépendant du jour ; les entités passent `now: new Date()` aux écritures du 03
- `it("lists URSSAF periods with their period ids")` ; `it("creates then updates the record of a period by its id")` → déclarée, montants figés
- `it("refuses an id outside the derived periods")` → `period_not_found`
- `it("points URSSAF creation to update")`
- `it("clears a declared record by its period label and refuses a debited one")`
- `it("creates a deposit in a simplified exercise and refuses it elsewhere")` ; `it("updates the deductible VAT of a CA3")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/mcp/comptabilite/tools.integration.test.ts`
Expected : FAIL sur les nouveaux cas.

- [ ] **Step 3 : implémenter.** `fetch`, `update` et `delete` passent la clé par `parsePeriodId` (clé invalide → `toolError` qui donne le format) ; `search` et `query` rendent `label` = libellé de période, `id` = clé.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/mcp/comptabilite/tools.integration.test.ts`
Expected : PASS.

---

### Task 4 : dépôts et instantané

**Files:**
- Create: `src/server/mcp/comptabilite/uploads.ts`, `src/server/mcp/comptabilite/tools-list.snapshot.json`
- Modify: `src/server/mcp/upload/registry.ts`, `tools.integration.test.ts`

**Interfaces:**
- Consumes : dépôts du 01 (`updateInvoice` avec fichier) et du 03 (`saveUrssafDeclaration`, `saveVatDeclaration` avec fichier) ; socle `DomainUploads`, `attachOrDiscard`
- Produces : `UPLOADS.comptabilite` ; cibles `invoice` (PDF), `urssaf-declaration`, `vat-declaration` (PDF ou image)

- [ ] **Step 1 : écrire les tests** : `it("attaches an invoice PDF through a one-time ticket")` ; `it("refuses an image for an invoice")` ; `it("refuses a ticket for a period without record")` (message vers `comptabilite_update`) ; `it("reports a target gone at upload time")` ; `it("matches the tools list snapshot")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/server/mcp/comptabilite/tools.integration.test.ts`
Expected : FAIL sur les nouveaux cas.

- [ ] **Step 3 : implémenter** sur le modèle de `src/server/mcp/missions/uploads.ts` ; instantané généré au premier passage vert et relu.

- [ ] **Step 4 : lancer, constater le succès**

Run : `just vitest src/server/mcp/comptabilite/tools.integration.test.ts`
Expected : PASS.

---

### Task 5 : assistant, fil de l'admin et docs du portfolio

**Files:**
- Modify: `src/lib/schemas/assistant.ts`, `src/lib/assistant/page-context.ts`, les pages Facturation (détail) et Déclarations (formulaire) pour `publishPage`
- Modify: `src/components/features/admin/agents/ThreadContentItem.tsx`
- Create: `src/lib/comptabilite/record-links.ts`, `src/app/admin/(protected)/facturation/taux/page.tsx`
- Modify: `docs/PRODUCTION.md`, `docs/registre-traitements.md`, `docs/ARCHITECTURE.md`
- Test: `src/lib/schemas/assistant.test.ts`, `tools.integration.test.ts`

**Interfaces:**
- Produces : `ASSISTANT_ENTITIES` gagne les quatre entités ; `pageRecord.id` et `detailId` acceptent `z.uuid()` ou `PERIOD_ID_PATTERN` ; `ENTITY_PATHS` : facture → `/admin/facturation`, déclarations → leurs vues ; `accountingRecordHref(entity, id): Route` (facture → `/admin/facturation?detail=<id>` ; période URSSAF ou TVA → sa vue ; taux → `/admin/facturation/taux`, page qui redirige vers la fiche de la société de l'éditeur par `findPublisherCompanyId` du 02, comme `/admin/missions/fiche/…` pour une fiche de mission)

- [ ] **Step 1 : écrire les tests** : `assistant.test.ts` : `it("accepts a period id as the open record")`, `it("still refuses free text as the open record")` ; garde-fous croisés dans `tools.integration.test.ts` : `it("opens every accounting entity from the thread")`, `it("publishes every accounting entity to the assistant")`

- [ ] **Step 2 : lancer, constater l'échec**

Run : `just vitest src/lib/schemas/assistant.test.ts src/server/mcp/comptabilite/tools.integration.test.ts`
Expected : FAIL sur les nouveaux cas.

- [ ] **Step 3 : implémenter**, puis les docs : `PRODUCTION.md` (smoke test `comptabilite` : 401 sans clé, `comptabilite_query` et `comptabilite_fetch` ; table de rotation : domaines des clés du poste et d'`agent-os` ; ordre d'ouverture), `registre-traitements.md` (Traitement 7 : destinataires et domaines), `ARCHITECTURE.md` (domaine MCP `comptabilite`), chacun par son skill de doc.

- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS. Puis `just typecheck` et `just lint-code`.

---

### Task 6 : PR croisée agent-os

**Files (dépôt `agent-os`, branche dédiée depuis `develop`) :**
- Modify: `src/agent_os/profiles/catalog.py` (`ASSISTANT_MCP_DOMAINS`)
- Modify, sans toucher à `JOB_MCP_DOMAINS` (relevé du 2026-12-22, à confirmer par `grep -rn "missions"` sur les mentions de domaines) : `src/agent_os/settings.py`, `src/agent_os/sessions/screening.py`, `.claude/skills/verify/scripts/mcp_stub.py`, `docs/adrs/003-profils-de-run.md`, `docs/adrs/004-isolation-des-sessions.md` (qui dit aussi que les workers partagent une clé : seul le profil réserve le domaine à l'assistant), `docs/PRODUCTION.md`, règle `mcp-tools.md`

- [ ] **Step 1 : adapter les tests** qui figent les domaines de l'assistant (`tests/domain/test_profiles.py`, `tests/worker/test_startup_check.py`, `tests/worker/test_assistant_turn.py`, `tests/sessions/test_config.py`) : l'assistant a `crm`, `missions`, `comptabilite` ; un job garde `crm`, `missions`. `tests/worker/test_startup_check.py` n'a pas de cas assistant : en ajouter un, sans quoi il ne peut pas échouer.
- [ ] **Step 2 : lancer, constater l'échec**

Run : `just pytest tests/domain/test_profiles.py tests/worker/test_startup_check.py tests/worker/test_assistant_turn.py tests/sessions/test_config.py`
Expected : FAIL.

- [ ] **Step 3 : implémenter** le tuple, la recette `/verify` (stub MCP du domaine) et les docs (règle `mcp-tools.md`, `PRODUCTION.md`).
- [ ] **Step 4 : lancer, constater le succès**

Run : même commande. Expected : PASS. La PR se fusionne après la release du portfolio et l'élargissement de la clé (`PRODUCTION.md` du portfolio, ouverture d'un domaine).

---

### Task 7 : skill comptabilite-doc en playbook

**Files (dépôt des skills, le freelance-toolkit) :**
- Modify: `.claude/skills/comptabilite-doc/SKILL.md` (réécrit, via `Skill[skill-creator]`)
- Delete: `.claude/skills/comptabilite-doc/references/facturation.json`, `declarations-urssaf.json`, `declarations-tva.json`
- Create: `.claude/skills/comptabilite-doc/examples/` (une proposition d'enregistrement de facture, une déclaration URSSAF ; données fictives)
- Modify: `.claude/rules/ecritures-app.md` (`paths` : le skill), `.claude/CLAUDE.md` (l'app source de la comptabilité, table des skills)
- Produces : branche `feat/comptabilite-app` et sa PR, fusionnée seulement après le chargement de la reprise (plan 06, Task 5)

- [ ] **Step 0 : préparer le dépôt** (propriétaire, guidé) : `git status --short` sans ligne, sinon STOP, le propriétaire commite ou met de côté (relevé du 2026-12-22 : des modifications non commitées sur `main`, dont ce skill) ; `git switch main && git pull --ff-only` ; branche de travail `feat/comptabilite-app` créée depuis `main`

- [ ] **Step 1 : réécrire le skill** sur la forme de `missions-doc` : Mission (renvoi aux descriptions des outils `comptabilite_*` et à la rule), Entités (facture, taux, déclaration URSSAF, déclaration TVA, avec leurs clés de période), Vocabulaire, Procédures de la spec (enregistrer une facture depuis le PDF Indy, passer une facture payée, déclarer l'URSSAF d'un mois, déclarer une CA3 ou une CA12, ajouter un acompte, vérifier la cohérence, réviser les taux), règles métier gardées (base encaissée, double alimentation URSSAF et TVA, arrondi unique, mention 293 B).
- [ ] **Step 2 : vérifier** qu'aucun outil Notion ni champ recopié ne subsiste

Run : `grep -rn "notion\|Notion\|collection://\|__YES__" .claude/skills/comptabilite-doc`
Expected : aucune ligne, sauf l'historique explicite d'une reprise s'il est demandé (aucun ici).
- [ ] **Step 3 : point de reprise (propriétaire)** : commit, push et PR de `feat/comptabilite-app`, non fusionnée avant la Task 5 du plan 06 : jusque-là le skill de `main` reste celui de Notion, que l'assistant reçoit aussi.
