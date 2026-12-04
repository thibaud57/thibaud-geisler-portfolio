# Ouvertures des outils CRM Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ouvrir les outils CRM de l'app à l'écriture de l'entité légale, aux candidats du sourcing et aux critères de qualification d'un lead, dont l'app calcule le score.

**Architecture:** La règle vit dans l'app. Trois fonctions pures portent les règles (grille de qualification, conservation et fraîcheur d'un candidat), le domaine `src/server/crm/` les applique dans ses transactions, les Server Actions et les entités MCP ne font qu'adapter. Les cinq outils génériques gagnent une entité (`sourcing-candidate`) et des champs (`legalEntity`, quatre points de pilier), sans nouvelle opération, et rendent deux faits déduits par l'app : la fraîcheur de chaque signal et le statut affiché d'un lead.

**Tech Stack:** Next.js App Router, TypeScript strict, Prisma 7 (schema `freelance`), Zod 4, `@modelcontextprotocol/server`, Vitest (projets `unit`, `server`, `integration`), shadcn/ui.

**Spec:** `docs/superpowers/specs/agents-internes/01-ouvertures-outils-crm-design.md`

## Global Constraints

- Bornes des points : `budgetPoints` 0 à 3, `needPoints` 0 à 3, `authorityPoints` 0 à 2, `fitPoints` 0 à 2 ; `null` vaut « Non renseigné », distinct du palier 0
- Score : somme des points renseignés ; jamais saisi, jamais accepté en entrée d'un outil ou du formulaire
- Score d'une écriture : calculé dès qu'un point est renseigné après l'écriture ; vidé si aucun point après et au moins un avant ; inchangé sans point ni avant ni après ; origine changée : les points que l'écriture ne fournit pas sont vidés
- Candidat : `title` 200 caractères au plus, `contactName` et `contactJobTitle` 120 au plus, statuts `A_TRIER`, `GARDE`, `ECARTE`, conservation 18 mois après `createdAt` ; un signal déjà `PERIME` à la création est refusé (`stale_signal`)
- `freshness` d'un signal et `displayStatus` d'un lead se calculent à la lecture, jamais stockés
- Entité légale : `name` et `address` entière requis à chaque écriture ; refusée par l'outil sur une entreprise de type `MA_SOCIETE` ; régime et date de TVA hors de l'outil
- Aucun montant ni seuil chiffré dans la grille : ses textes sont ceux de `QUALIF` dans `.design-sync/maquette/Espace admin.dc.html` (repérer l'identifiant par Grep, lire la plage, jamais le fichier entier)
- `docs/registre-traitements.md` et `content/legal/**` ne sont pas modifiés par ce plan
- Textes de l'admin en français, apostrophe droite, « Non renseigné », « Non calculé », « Qualification » ; descriptions et messages des outils en anglais
- Données fictives uniquement (Jane Doe, Acme, `example.com`) ; docs sans tiret cadratin
- Un outil appelle le domaine, jamais Prisma ; un refus rend `isError` avec la correction attendue
- Tests : règle métier du projet seulement, AAA séparé par une ligne vide, noms en anglais au présent, helpers de `src/testing/`
- Le snapshot `src/server/mcp/crm/tools-list.snapshot.json` se met à jour par `-u` puis se relit ligne à ligne avant le commit

## Review Focus

- **Devise sans capital** : `legalEntity.capitalCurrency` envoyé sans `capitalAmount` ; le domaine ignore la devise en silence, l'outil doit refuser en nommant `capitalAmount` (Task 7)
- **Source revue après sa purge** : un candidat échu, purgé ou pas encore, ne bloque pas la création du même `sourceUrl` ; la purge passe avant le contrôle d'unicité (Task 9)
- **Score repris et formulaire** : tout enregistrement du formulaire d'un lead sans critères poste quatre points vides ; le score repris doit rester (Tasks 3 et 4)
- **Origine et points dans le même appel** : `crm_update` qui change l'origine et fournit des points ; les points fournis s'appliquent, les autres sont vidés (Tasks 2 et 6)
- **Deux créations simultanées de la même source** : l'une réussit, l'autre rend `already_seen`, jamais une erreur interne (Task 9)

---

### Task 1: Modèle et migration

**Files:**
- Modify: `prisma/schema.prisma` (modèle `Lead`, enums et modèle nouveaux à la suite de `Signal`)
- Create: `prisma/migrations/<horodatage>_lead_qualification_sourcing_candidates/migration.sql`
- Modify: `src/testing/prisma.ts` (`resetDatabase`)
- Test: `src/server/crm/leads.integration.test.ts`

**Interfaces:**
- Produces: colonnes `Lead.budgetPoints`, `needPoints`, `authorityPoints`, `fitPoints` (`Int?`) ; enums `CandidateFamily` (`OFFRE_MISSION`, `SIGNAL_ENTREPRISE`), `CandidateRelevance` (`HAUTE`, `MOYENNE`, `FAIBLE`), `CandidateStatus` (`A_TRIER`, `GARDE`, `ECARTE`) ; modèle `SourcingCandidate` ; contrainte `Lead_qualification_points_check`

- [ ] **Step 1: Écrire le test qui échoue** dans `src/server/crm/leads.integration.test.ts`

```ts
describe("qualification points in the database", () => {
  it("refuses a point above its pillar maximum", async () => {
    const person = await seedPerson()

    const write = prisma.lead.update({ where: { personId: person.id }, data: { authorityPoints: 3 } })

    await expect(write).rejects.toThrow()
    expect((await prisma.lead.findUniqueOrThrow({ where: { personId: person.id } })).authorityPoints).toBeNull()
  })
})
```

- [ ] **Step 2: Lancer le test, il doit échouer**

Run: `pnpm vitest run --project integration src/server/crm/leads.integration.test.ts -t "pillar maximum"`
Expected: FAIL (champ `authorityPoints` inconnu au typage)

- [ ] **Step 3: Écrire le schéma**

`Lead` gagne quatre `Int?` après `score`. À la suite de `Signal`, tous en `@@schema("freelance")` :

```prisma
model SourcingCandidate {
  id              String             @id @default(uuid(7))
  companyName     String
  title           String
  family          CandidateFamily
  signalType      SignalType
  occurredOn      DateTime           @db.Date
  relevance       CandidateRelevance
  zone            Zone?
  contactName     String?
  contactJobTitle String?
  matchReason     String
  sourceUrl       String             @unique
  status          CandidateStatus    @default(A_TRIER)

  createdAt DateTime @default(now()) @db.Timestamptz
  updatedAt DateTime @updatedAt @db.Timestamptz

  @@schema("freelance")
}
```

- [ ] **Step 4: Créer la migration sans l'appliquer, y ajouter la contrainte**

Run: `pnpm prisma migrate dev --name lead_qualification_sourcing_candidates --create-only`

À la fin du `migration.sql` généré, comme `Signal_type_check` de `20261011172301_signals` :

```sql
-- Bornes des paliers, que Prisma ne sait pas écrire
ALTER TABLE "freelance"."Lead" ADD CONSTRAINT "Lead_qualification_points_check" CHECK (
  ("budgetPoints" IS NULL OR "budgetPoints" BETWEEN 0 AND 3)
  AND ("needPoints" IS NULL OR "needPoints" BETWEEN 0 AND 3)
  AND ("authorityPoints" IS NULL OR "authorityPoints" BETWEEN 0 AND 2)
  AND ("fitPoints" IS NULL OR "fitPoints" BETWEEN 0 AND 2)
);
```

Run: `just db && pnpm prisma generate`
Expected: migration appliquée, client régénéré

- [ ] **Step 5: Vider la nouvelle table** : ajouter `"freelance"."SourcingCandidate"` à la liste du `TRUNCATE` de `resetDatabase`

- [ ] **Step 6: Lancer le test, il doit passer**

Run: `pnpm vitest run --project integration src/server/crm/leads.integration.test.ts -t "pillar maximum"`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add prisma/schema.prisma prisma/migrations src/testing/prisma.ts src/server/crm/leads.integration.test.ts
git commit -m "feat(crm): add qualification points and sourcing candidates to the schema"
```

### Task 2: Grille de qualification

**Files:**
- Create: `src/lib/crm/lead-qualification.ts`
- Test: `src/lib/crm/lead-qualification.test.ts`

**Interfaces:**
- Produces:

```ts
export const QUALIFICATION_FIELDS = ["budgetPoints", "needPoints", "authorityPoints", "fitPoints"] as const
export type QualificationField = (typeof QUALIFICATION_FIELDS)[number]
export type QualificationPoints = Readonly<Record<QualificationField, number | null>>
export const QUALIFICATION_MAX: Readonly<Record<QualificationField, 2 | 3>>
export const EMPTY_QUALIFICATION: QualificationPoints // quatre null
export interface QualificationPillar { label: string; tiers: readonly string[] } // tiers[n] : libellé du palier à n points
export const LEAD_QUALIFICATION_GRID: Readonly<Record<LeadOrigin, Readonly<Record<QualificationField, QualificationPillar>>>>
export function pointsOf(row: QualificationPoints): QualificationPoints // ne garde que les quatre champs
export function qualificationScore(points: QualificationPoints): number | null
export interface QualificationState { origin: LeadOrigin; points: QualificationPoints; score: number | null }
export function resolveQualification(
  current: QualificationState,
  patch: { origin?: LeadOrigin; points: Partial<QualificationPoints> },
): { points: QualificationPoints; score: number | null }
export function tierLabel(origin: LeadOrigin, field: QualificationField, points: number): string
export function formatLeadScore(score: number | null): string | null
```

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
const points = (overrides: Partial<QualificationPoints> = {}): QualificationPoints => ({ ...EMPTY_QUALIFICATION, ...overrides })
const inbound = (state: Partial<QualificationState> = {}): QualificationState => ({ origin: "INBOUND", points: points(), score: null, ...state })

describe("qualificationScore", () => {
  it("sums the filled points and ignores an empty pillar", () => {
    expect(qualificationScore(points({ budgetPoints: 2, needPoints: 3 }))).toBe(5)
  })
  it("counts a tier of zero as a filled point", () => {
    expect(qualificationScore(points({ fitPoints: 0 }))).toBe(0)
  })
  it("has no score without any point", () => {
    expect(qualificationScore(points())).toBeNull()
  })
})

describe("resolveQualification", () => {
  it("computes the score once a point is set", () => {
    expect(resolveQualification(inbound({ score: 7 }), { points: { needPoints: 3 } }).score).toBe(3)
  })
  it("clears the score when the last point is removed", () => {
    const current = inbound({ points: points({ needPoints: 3 }), score: 3 })
    expect(resolveQualification(current, { points: { needPoints: null } })).toEqual({ points: points(), score: null })
  })
  it("keeps a carried-over score when no point exists before or after", () => {
    expect(resolveQualification(inbound({ score: 7 }), { points: points() }).score).toBe(7)
  })
  it("clears the points the write does not give when the origin changes", () => {
    const current = inbound({ points: points({ budgetPoints: 3, needPoints: 2, authorityPoints: 1, fitPoints: 2 }), score: 8 })
    expect(resolveQualification(current, { origin: "OUTBOUND", points: {} })).toEqual({ points: points(), score: null })
  })
  it("applies the points sent with a new origin and clears the others", () => {
    const current = inbound({ points: points({ budgetPoints: 3, fitPoints: 2 }), score: 5 })
    expect(resolveQualification(current, { origin: "OUTBOUND", points: { needPoints: 2 } })).toEqual({ points: points({ needPoints: 2 }), score: 2 })
  })
})

describe("grid labels", () => {
  it("names a tier by the origin of the lead", () => {
    expect(tierLabel("INBOUND", "needPoints", 3)).toBe("Brief complet · 3 pts")
    expect(tierLabel("OUTBOUND", "needPoints", 1)).toBe("Post ou présence en conf · 1 pt")
  })
  it("formats a score out of ten", () => {
    expect(formatLeadScore(8)).toBe("8 / 10")
    expect(formatLeadScore(null)).toBeNull()
  })
})
```

Chaque `it` suit AAA (Arrange, Act dans une constante, Assert) à l'écriture ; la forme compacte ci-dessus fixe les valeurs.

- [ ] **Step 2: Lancer, échec attendu**

Run: `pnpm vitest run --project unit src/lib/crm/lead-qualification.test.ts`
Expected: FAIL (module absent)

- [ ] **Step 3: Écrire `src/lib/crm/lead-qualification.ts`**

`QUALIFICATION_MAX` : 3, 3, 2, 2. `LEAD_QUALIFICATION_GRID` : noms de pilier du tableau « Qualification, modèle » du spec, libellés de palier transcrits de `QUALIF` (`paliers` y va du plus fort au plus faible, `tiers` s'indexe par points). `tierLabel` rend `<libellé> · <n> pt` au singulier jusqu'à 1, `pts` au-delà. Types Prisma par `import type` depuis `@/generated/prisma/client`.

- [ ] **Step 4: Lancer, succès attendu**

Run: `pnpm vitest run --project unit src/lib/crm/lead-qualification.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/crm/lead-qualification.ts src/lib/crm/lead-qualification.test.ts
git commit -m "feat(crm): add the lead qualification grid and score rules"
```

### Task 3: Domaine des leads, score calculé

**Files:**
- Modify: `src/lib/schemas/lead.ts` (`score` retiré, quatre points ajoutés)
- Modify: `src/server/crm/leads.ts`
- Modify: `src/server/queries/leads.ts`
- Test: `src/server/crm/leads.integration.test.ts`

**Interfaces:**
- Consumes: `qualificationScore`, `resolveQualification`, `pointsOf`, `QUALIFICATION_MAX` (Task 2)
- Produces:
  - `leadSchema` sans `score`, avec `budgetPoints`, `needPoints`, `authorityPoints`, `fitPoints` : chacun accepte `""`, `NONE_VALUE` (rendus `null`) ou un entier en chaîne de 0 à sa borne (rendu en nombre), message « Palier inconnu »
  - `export type LeadWriteData = LeadInput` ; `LeadPatch` inchangé dans sa forme (`Partial<LeadWriteData> & { detailsSection?: DetailsSection }`), sans `score`
  - `AdminLead` gagne les quatre points ; les lignes de `findLeadsPage` gagnent `score: number | null`

- [ ] **Step 1: Adapter le helper et écrire les tests qui échouent**

`leadData()` gagne les quatre points à `null`. Le test « creates a lead with its person » perd `score: 7` de son entrée et de son attendu. « leaves the score empty when none is given » devient « leaves the score empty when no point is given ». Nouveaux tests :

```ts
const FULL = { budgetPoints: 3, needPoints: 2, authorityPoints: 1, fitPoints: 2 } as const
const storedLead = (personId: string) => prisma.lead.findUniqueOrThrow({ where: { personId } })

it("computes the score from the points given at creation", async () => {
  const result = await createLead(leadData({ origin: "INBOUND", ...FULL }))

  expect(result.ok).toBe(true)
  expect(await prisma.lead.findFirstOrThrow()).toMatchObject({ ...FULL, score: 8 })
})

it("recomputes the score when a point changes and keeps the other points", async () => {
  const created = await createLead(leadData(FULL))
  const personId = personIdSchema.parse(created.ok ? created.value.personId : "")

  await updateLead(personId, { fitPoints: 0 })

  expect(await storedLead(personId)).toMatchObject({ ...FULL, fitPoints: 0, score: 6 })
})

it("keeps a carried-over score when another field changes, even with four empty points sent", async () => {
  const person = await seedPerson()
  await prisma.lead.update({ where: { personId: person.id }, data: { score: 7 } })

  await updateLead(idOf(person), { status: "DISCUSSION", budgetPoints: null, needPoints: null, authorityPoints: null, fitPoints: null })

  expect(await storedLead(person.id)).toMatchObject({ status: "DISCUSSION", score: 7 })
})

it("replaces a carried-over score once a point is set", async () => { /* score 7 puis { needPoints: 3 } : score 3 */ })
it("clears the score when every point is cleared", async () => { /* FULL puis quatre null : score null */ })
it("clears points and score when the origin changes", async () => { /* INBOUND + FULL, puis { origin: "OUTBOUND" } : quatre null, score null */ })
```

- [ ] **Step 2: Lancer, échec attendu**

Run: `pnpm vitest run --project integration src/server/crm/leads.integration.test.ts`
Expected: FAIL (typage de `leadData`, score non calculé)

- [ ] **Step 3: Écrire le schéma et le domaine**

`createLead` écrit les quatre points et `score: qualificationScore(points)`. Dans `updateLead`, le rappel `updateRole` de `updatePersonFields` (la personne y est déjà verrouillée) lit le lead courant par `tx.lead.findUniqueOrThrow` (origine, score, quatre points), passe par `resolveQualification`, puis écrit rôle, points et score en un `update`. Un lead absent lève `P2025`, que `writePersonRecord` rend déjà en `not_found`. Le commentaire « L'admin passe le score, l'outil jamais. » disparaît.

`findLeadsPage` : `score: true` dans `leadRowSelect`, `score: row.score` dans la ligne. `AdminLead` et `toAdminLead` : les quatre points.

- [ ] **Step 4: Lancer, succès attendu**

Run: `pnpm vitest run --project integration src/server/crm/leads.integration.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/schemas/lead.ts src/server/crm/leads.ts src/server/queries/leads.ts src/server/crm/leads.integration.test.ts
git commit -m "feat(crm): compute the lead score from its qualification points"
```

### Task 4: Action et formulaire du lead

**Files:**
- Modify: `src/server/actions/leads.ts` (`collectValues`)
- Modify: `src/lib/crm/leads.ts` (`LEAD_SECTION_TITLES.qualification = "Qualification"`)
- Create: `src/components/features/admin/leads/QualificationCard.tsx`
- Modify: `src/components/features/admin/leads/LeadForm.tsx`
- Test: `src/server/actions/leads.test.ts`

`src/server/actions/leads.types.ts` : `LeadFormState` dérive de `LeadInput`, aucun changement n'est attendu ; le spec le cite par précaution.

**Interfaces:**
- Consumes: `leadSchema` (Task 3), `LEAD_QUALIFICATION_GRID`, `QUALIFICATION_FIELDS`, `QUALIFICATION_MAX`, `tierLabel`, `resolveQualification`, `qualificationScore`, `formatLeadScore`, `pointsOf`, `EMPTY_QUALIFICATION` (Task 2), `AdminLead` avec ses points (Task 3)
- Produces:

```ts
interface QualificationCardProps {
  formId: string
  origin: LeadOrigin | null
  points: QualificationPoints
  onPointsChange: (field: QualificationField, points: number | null) => void
  errors: Partial<Record<QualificationField, readonly string[]>>
}
export function QualificationCard(props: QualificationCardProps): React.ReactNode
```

- [ ] **Step 1: Écrire les tests qui échouent** dans `src/server/actions/leads.test.ts`

`BASE_FIELDS` perd `score` et gagne les quatre points à `NONE_VALUE`. Le test « rejects a score outside 0 to 10 » est retiré.

```ts
it("passes the chosen points to the domain and an unset pillar as null", async () => {
  await createLead(initialLeadFormState, buildFormData({ budgetPoints: "3", needPoints: "0" }))

  expect(createLeadRecord).toHaveBeenCalledWith(
    objectMatch({ budgetPoints: 3, needPoints: 0, authorityPoints: null, fitPoints: null }),
  )
})

it("rejects a point above its pillar maximum", async () => {
  const state = await createLead(initialLeadFormState, buildFormData({ authorityPoints: "3" }))

  expect(state.errors.authorityPoints).toEqual(["Palier inconnu"])
  expect(createLeadRecord).not.toHaveBeenCalled()
})

it("does not pass a score sent by the form", async () => {
  await updateLead("p1", initialLeadFormState, buildFormData({ score: "9" }))

  expect(vi.mocked(updateLeadRecord).mock.calls[0]?.[1]).not.toHaveProperty("score")
})
```

- [ ] **Step 2: Lancer, échec attendu**

Run: `pnpm vitest run --project server src/server/actions/leads.test.ts`
Expected: FAIL

- [ ] **Step 3: Adapter l'action** : `collectValues` lit les quatre points par `stringField`, plus `score`

- [ ] **Step 4: Lancer, succès attendu**

Run: `pnpm vitest run --project server src/server/actions/leads.test.ts`
Expected: PASS

- [ ] **Step 5: Écrire `QualificationCard`**

`"use client"`. Une `FormCard` titrée `LEAD_SECTION_TITLES.qualification`, sur une colonne. Un `SelectField` contrôlé par champ de `QUALIFICATION_FIELDS`, sur la grille de `origin ?? "OUTBOUND"` (comme la maquette sans origine choisie) : `name` le nom du champ, `label` « <nom du pilier> (<borne>) », `options` les points en chaînes du plus fort au plus faible, `labels` tirés de `tierLabel`, `noneLabel={NONE_LABEL}`, `value` la chaîne du point ou `null`.

- [ ] **Step 6: Brancher `LeadForm`**

État `points` (`pointsOf(lead)` ou `EMPTY_QUALIFICATION`). `handleOriginChange` remet `points` à `EMPTY_QUALIFICATION` quand l'origine change. `QualificationCard` dans `aside`, entre la card Pipeline et `NotesCard`. Le `NumberField` du score devient un `ReadOnlyField` de même `id` et de même libellé : valeur `formatLeadScore(score) ?? "Non calculé"`, où `score` vaut `qualificationScore(points)` pour un nouveau lead, sinon `resolveQualification({ origin: lead.origin, points: pointsOf(lead), score: lead.score }, { origin: origin ?? lead.origin, points }).score`.

- [ ] **Step 7: Vérifier le typage et le lint**

Run: `just typecheck && just lint`
Expected: aucune erreur

- [ ] **Step 8: Commit**

```bash
git add src/server/actions/leads.ts src/server/actions/leads.test.ts src/lib/crm/leads.ts src/components/features/admin/leads
git commit -m "feat(admin): qualify a lead by pillar in its form"
```

### Task 5: Vue détail du lead

**Files:**
- Modify: `src/lib/crm/lead-qualification.ts`, `src/lib/crm/lead-qualification.test.ts`
- Modify: `src/components/features/admin/leads/lead-detail.tsx`

**Interfaces:**
- Consumes: grille et `tierLabel` (Task 2), `AdminLead` avec ses points (Task 3), `LEAD_SECTION_TITLES.qualification` (Task 4)
- Produces: `export function qualificationRows(origin: LeadOrigin, points: QualificationPoints): readonly { label: string; value: string | null }[]`

- [ ] **Step 1: Écrire le test qui échoue**

```ts
it("lists one row per pillar of the origin, empty for an unset pillar", () => {
  const rows = qualificationRows("OUTBOUND", points({ budgetPoints: 3 }))

  expect(rows).toEqual([
    { label: "Capacité à payer", value: "Grand compte ou boîte établie · 3 pts" },
    { label: "Force du signal", value: null },
    { label: "Accessibilité du décideur", value: null },
    { label: "Angle différenciant", value: null },
  ])
})
```

- [ ] **Step 2: Lancer, échec attendu**

Run: `pnpm vitest run --project unit src/lib/crm/lead-qualification.test.ts -t "one row per pillar"`
Expected: FAIL

- [ ] **Step 3: Écrire `qualificationRows`, puis le bloc de `buildLeadDetail`**

Dans la fiche non opposée : la ligne Score quitte le bloc Pipeline ; un bloc `LEAD_SECTION_TITLES.qualification` suit Pipeline, avec la ligne Score (`formatLeadScore(lead.score)`) puis `qualificationRows(lead.origin, pointsOf(lead))`. La fiche opposée ne change pas.

- [ ] **Step 4: Lancer, succès attendu, puis typage**

Run: `pnpm vitest run --project unit src/lib/crm/lead-qualification.test.ts && just typecheck`
Expected: PASS, aucune erreur

- [ ] **Step 5: Commit**

```bash
git add src/lib/crm/lead-qualification.ts src/lib/crm/lead-qualification.test.ts src/components/features/admin/leads/lead-detail.tsx
git commit -m "feat(admin): show the qualification of a lead in its detail view"
```

### Task 6: Critères d'un lead dans les outils

**Files:**
- Modify: `src/server/mcp/crm/entities/lead.ts`
- Modify: `src/server/mcp/crm/domain.ts` (`CREATE_DESCRIPTION`, `UPDATE_DESCRIPTION`)
- Modify: `src/server/mcp/crm/tools-list.snapshot.json`
- Test: `src/server/mcp/crm/tools.integration.test.ts`

**Interfaces:**
- Consumes: `LeadWriteData`, `LeadPatch` (Task 3), grille et `QUALIFICATION_MAX` (Task 2)
- Produces: `roleShape` gagne quatre champs `z.number().int().min(0).max(<borne>).nullable()`, défaut `null` à la création ; `leadEntity.docs.queryRow`

- [ ] **Step 1: Écrire les tests qui échouent**, dans les blocs « persons in crm_create », « persons in crm_update » et « persons in crm_query »

```ts
it("computes the lead score from the points sent to crm_create", async () => {
  await call("crm_create", createLeadArgs({ name: "Jane Doe", origin: "INBOUND", budgetPoints: 3, needPoints: 2, authorityPoints: 1, fitPoints: 2 }))

  const person = await prisma.person.findFirstOrThrow()
  const fetched = await call("crm_fetch", { entity: "lead", id: person.id })
  expect(jsonOf(fetched)).toMatchObject({ score: 8, budgetPoints: 3, needPoints: 2, authorityPoints: 1, fitPoints: 2 })
})

it("recomputes the score on crm_update and leaves the other pillars unset", async () => {
  const jane = await seedPerson({ name: "Jane Doe" })

  const result = await call("crm_update", { entity: "lead", id: jane.id, fields: { budgetPoints: 2, needPoints: 3 } })

  expect(result.isError).toBeFalsy()
  expect(await prisma.lead.findUniqueOrThrow({ where: { personId: jane.id } })).toMatchObject({ score: 5, authorityPoints: null, fitPoints: null })
})

it("keeps a carried-over score when crm_update changes another field", async () => { /* score 7 posé par Prisma, fields { status: "SUSPECT" } : 7 */ })
it("applies the points sent with a new origin", async () => { /* INBOUND complet, fields { origin: "OUTBOUND", needPoints: 2 } : score 2, trois null */ })

it("rejects a point above its pillar maximum without writing", async () => {
  const jane = await seedPerson({ name: "Jane Doe" })

  const result = await call("crm_update", { entity: "lead", id: jane.id, fields: { budgetPoints: 4 } })

  expect(result.isError).toBe(true)
  expect(textOf(result)).toContain("budgetPoints")
  expect((await prisma.lead.findUniqueOrThrow({ where: { personId: jane.id } })).budgetPoints).toBeNull()
})

it("lists the score in the lead rows of crm_query", async () => { /* lead au score 8 : rows[0].score === 8 */ })
```

Les deux tests existants qui refusent `score` en entrée restent tels quels.

- [ ] **Step 2: Lancer, échec attendu**

Run: `pnpm vitest run --project integration src/server/mcp/crm/tools.integration.test.ts -t "score"`
Expected: FAIL

- [ ] **Step 3: Écrire l'entité et les descriptions**

Chaque point porte un `.describe()` construit depuis `LEAD_QUALIFICATION_GRID` : borne, `null clears it`, puis pour `INBOUND` et pour `OUTBOUND` le nom du pilier et ses paliers (`3 = …, 2 = …`). Le commentaire de `roleShape` garde `score` hors des schémas. `docs.queryRow` : `"for a lead its score"`. `docs.create` : `"For a lead, only name and origin are required; the score is computed by the app from budgetPoints, needPoints, authorityPoints and fitPoints."`. `PERSON_DOCS.fetch` reste tel quel : les points et le score sortent avec la fiche.

`domain.ts`, dans les deux descriptions : `nor the score of a lead` sort de la phrase de l'entité légale, remplacé par la phrase `The score of a lead is computed by the app from its qualification points and cannot be written.`

- [ ] **Step 4: Mettre à jour le snapshot et le relire**

Run: `pnpm vitest run --project integration src/server/mcp/crm/tools.integration.test.ts -u`
Expected: PASS ; `git diff src/server/mcp/crm/tools-list.snapshot.json` ne montre que les quatre points, leurs descriptions et les phrases du score

- [ ] **Step 5: Commit**

```bash
git add src/server/mcp/crm
git commit -m "feat(mcp): write the qualification points of a lead through the CRM tools"
```

### Task 7: Entité légale par les outils

**Files:**
- Modify: `src/lib/schemas/legal-entity.ts`
- Modify: `src/server/crm/companies.ts`
- Modify: `src/server/mcp/crm/entities/company.ts`
- Modify: `src/server/mcp/crm/domain.ts`
- Modify: `src/server/mcp/crm/tools-list.snapshot.json`
- Test: `src/server/crm/companies.integration.test.ts`, `src/server/mcp/crm/tools.integration.test.ts`

**Interfaces:**
- Produces:

```ts
// src/lib/schemas/legal-entity.ts : bornes et motifs que le formulaire emploie déjà, désormais nommés
export const LEGAL_ENTITY_NAME_MAX_LENGTH = 160
export const SIRET_PATTERN = /^\d{14}$/
export const VAT_NUMBER_PATTERN = /^[A-Z]{2}[A-Z0-9]{8,12}$/

// src/server/crm/companies.ts
export const AGENT_WRITE = { ownerLegalEntity: "locked" } as const
export type OwnerLegalEntityError = { code: "owner_legal_entity_locked" }
export function createCompany(data: CompanyWriteData): Promise<DomainResult<CompanySummary, CompanyCreateError>>
export function createCompany(data: CompanyWriteData, options: typeof AGENT_WRITE): Promise<DomainResult<CompanySummary, CompanyCreateError | OwnerLegalEntityError>>
// updateCompany garde ses deux surcharges et en gagne une :
export function updateCompany(id: CompanyId, patch: CompanyPatch, options: typeof AGENT_WRITE): Promise<DomainResult<CompanySummary, CompanyWriteError | OwnerLegalEntityError>>
```

- [ ] **Step 1: Écrire les tests du domaine qui échouent** (`companies.integration.test.ts`)

```ts
describe("legal entity of the owner's company", () => {
  it("refuses it to an agent write on update, without writing", async () => {
    const owner = await seedCompany({ types: ["MA_SOCIETE"] })

    const result = await updateCompany(companyIdOf(owner), { kind: "fields", fields: legalEntityFields() }, AGENT_WRITE)

    expect(result).toEqual({ ok: false, error: { code: "owner_legal_entity_locked" } })
    expect(await prisma.legalEntity.count()).toBe(0)
  })

  it("refuses it when the same call adds the MA_SOCIETE type", async () => { /* seedCompany(), fields { types: ["MA_SOCIETE"], ...legalEntityFields() } */ })
  it("refuses it to an agent write on creation", async () => { /* createCompany(companyInput({ types: ["MA_SOCIETE"], ...legalEntityFields() }), AGENT_WRITE) : aucune entreprise créée */ })
  it("lets an agent write the other fields of the owner's company", async () => { /* fields { name: "Renamed" } : ok */ })
  it("still writes it from the admin, without the option", async () => { /* même patch sans option : legalEntity.name === "Acme SAS" */ })
})
```

- [ ] **Step 2: Lancer, échec attendu**

Run: `pnpm vitest run --project integration src/server/crm/companies.integration.test.ts -t "owner"`
Expected: FAIL

- [ ] **Step 3: Écrire la garde**

Dans `writeFields`, quand le patch porte une entité légale et que l'option est passée : `types` rejoint la lecture courante déjà faite dans la transaction ; refus si les types courants ou ceux du patch contiennent `MA_SOCIETE`. À la création : refus si `data.types` le contient et que `legalEntityName` est renseigné. Le patch d'une section n'a pas d'entité légale par son type : rien à garder.

- [ ] **Step 4: Lancer, succès attendu**

Run: `pnpm vitest run --project integration src/server/crm/companies.integration.test.ts`
Expected: PASS

- [ ] **Step 5: Écrire les tests de l'outil qui échouent** (`tools.integration.test.ts`, bloc `describe("legal entity in crm_create and crm_update")`)

```ts
const LEGAL = {
  name: "Acme SAS",
  legalForm: "SAS",
  siret: "12345678901234",
  address: { street: "1 rue de l'Exemple", postalCode: "75000", city: "Paris", country: "FR" },
}

it("writes the legal entity of a client company and reads it back", async () => {
  const acme = await seedCompany({ types: ["CLIENT_FINAL"] })

  const result = await call("crm_update", { entity: "company", id: acme.id, fields: { legalEntity: LEGAL } })

  const fetched = await call("crm_fetch", { entity: "company", id: acme.id })
  expect(result.isError).toBeFalsy()
  expect(jsonOf(fetched)).toMatchObject({ legalEntity: { slug: "acme", name: "Acme SAS", siret: "12345678901234", address: { city: "Paris" } } })
})

it("creates a company with its legal entity", async () => { /* createCompanyArgs({ slug: "globex", name: "Globex", legalEntity: {...LEGAL, name: "Globex SAS", siret: "98765432109876" } }) */ })

it("refuses the legal entity of the owner's company and points to the admin", async () => {
  const owner = await seedCompany({ types: ["MA_SOCIETE"] })

  const result = await call("crm_update", { entity: "company", id: owner.id, fields: { legalEntity: LEGAL } })

  expect(result.isError).toBe(true)
  expect(textOf(result)).toContain("MA_SOCIETE")
  expect(await prisma.legalEntity.count()).toBe(0)
})

it("names the missing address field and leaves the legal entity untouched", async () => {
  const acme = await seedCompanyWithLegalEntity()
  const { city: _city, ...address } = LEGAL.address

  const result = await call("crm_update", { entity: "company", id: acme.id, fields: { legalEntity: { ...LEGAL, name: "Other", address } } })

  expect(result.isError).toBe(true)
  expect(textOf(result)).toContain("city")
  expect((await prisma.legalEntity.findFirstOrThrow()).name).toBe("Acme SAS")
})

it("keeps an omitted field and clears a field set to null", async () => { /* seedCompanyWithLegalEntity({ siret: "12345678901234", phone: "+33 1 00 00 00 00" }), legalEntity { name, address, phone: null } : siret gardé, phone null */ })
it("refuses legalEntity sent with detailsSection", async () => { /* isError, message contient "detailsSection", rien d'écrit */ })
it("refuses legalEntity null", async () => { /* isError, l'entité légale reste */ })
it("refuses a capital currency sent without its amount", async () => { /* legalEntity { ...LEGAL, capitalCurrency: "CHF" } : isError, message contient "capitalAmount" */ })
```

Le test existant « rejects legalEntity fields in crm_create and crm_update » (clés `legalEntityName` à plat) reste vert tel quel.

- [ ] **Step 6: Lancer, échec attendu**

Run: `pnpm vitest run --project integration src/server/mcp/crm/tools.integration.test.ts -t "legal entity"`
Expected: FAIL

- [ ] **Step 7: Écrire l'entrée de l'entité**

`fieldShape.legalEntity` : `z.strictObject` aux champs du spec, `name` et `address` requis, `address` en `z.strictObject` de quatre chaînes non vides dont `country` dans `REGISTERED_OFFICE_COUNTRIES`, les autres champs `.nullable().optional()` (`legalForm` sur l'enum `LegalForm`, `siret` et `vatNumber` sur leurs motifs, `capitalAmount` entier positif ou nul, `capitalCurrency` dans `CAPITAL_CURRENCIES`), un `refine` qui refuse `capitalCurrency` sans `capitalAmount`. Facultatif dans `createDataSchema` comme dans le patch. Une fonction de l'entité aplatit l'objet vers les clés `legalEntity*` de `CompanyInput` (`legalForm` vers `legalEntityStatusKey`). `create` et `update` passent `AGENT_WRITE`. `update` refuse `fields.legalEntity` avec `detailsSection` avant d'appeler le domaine. `companyWriteErrorMessage` gagne :

```ts
case "owner_legal_entity_locked":
  return "The legal entity of the owner's own company (type MA_SOCIETE) is only edited in the admin. Send the update again without legalEntity."
```

`docs.create` et un `docs.update` disent `legalEntity` écrit en entier (`name` et `address` requis). `domain.ts` : `The legal entity cannot be written here` devient, dans les deux descriptions, `The legal entity of the owner's own company (type MA_SOCIETE) is only edited in the admin.`

- [ ] **Step 8: Mettre à jour le snapshot, relire, lancer**

Run: `pnpm vitest run --project integration src/server/mcp/crm/tools.integration.test.ts -u`
Expected: PASS ; le diff du snapshot ne montre que `legalEntity` et les phrases de l'entité légale

- [ ] **Step 9: Commit**

```bash
git add src/lib/schemas/legal-entity.ts src/server/crm/companies.ts src/server/crm/companies.integration.test.ts src/server/mcp/crm
git commit -m "feat(mcp): write the legal entity of a company through the CRM tools"
```

### Task 8: Règles d'un candidat du sourcing

**Files:**
- Modify: `src/lib/crm/signals.ts` (`addUtcMonths` exporté, absent des Files touched du spec)
- Create: `src/lib/crm/sourcing-candidates.ts`
- Test: `src/lib/crm/sourcing-candidates.test.ts`

**Interfaces:**
- Produces:

```ts
export const CANDIDATE_TITLE_MAX_LENGTH = 200
export const CANDIDATE_CONTACT_MAX_LENGTH = 120
export const CANDIDATE_RETENTION_MONTHS = 18
export type CompanySignalType = (typeof COMPANY_SIGNAL_TYPES)[number]
// Un candidat repéré avant cette date est échu
export function candidateRetentionCutoff(now: Date): Date
export function candidateFreshness(candidate: { signalType: SignalType; occurredOn: Date }, now: Date): SignalFreshness | null
```

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
describe("candidateRetentionCutoff", () => {
  it("falls eighteen months before the day of the read", () => {
    const cutoff = candidateRetentionCutoff(new Date("2026-11-27T10:00:00Z"))

    expect(cutoff).toEqual(new Date("2025-05-27T00:00:00Z"))
  })
})

describe("candidateFreshness", () => {
  const offer = { signalType: "OFFRE_POSTE", occurredOn: new Date("2026-10-27") } as const

  it("ages with the date of the read, without any write", () => {
    expect(candidateFreshness(offer, new Date("2026-11-27T10:00:00Z"))).toBe("RECENT")
    expect(candidateFreshness(offer, new Date("2027-02-27T10:00:00Z"))).toBe("A_CONFIRMER")
  })
  it("has no freshness for a type without a rule", () => {
    expect(candidateFreshness({ ...offer, signalType: "PIVOT" }, new Date("2026-11-27T10:00:00Z"))).toBeNull()
  })
})
```

- [ ] **Step 2: Lancer, échec attendu**

Run: `pnpm vitest run --project unit src/lib/crm/sourcing-candidates.test.ts`
Expected: FAIL (module absent)

- [ ] **Step 3: Écrire le module** : le seuil par `addUtcMonths(now, -CANDIDATE_RETENTION_MONTHS)`, la fraîcheur par `signalFreshness`

- [ ] **Step 4: Lancer, succès attendu**

Run: `pnpm vitest run --project unit src/lib/crm/sourcing-candidates.test.ts src/lib/crm/signals.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/crm/signals.ts src/lib/crm/sourcing-candidates.ts src/lib/crm/sourcing-candidates.test.ts
git commit -m "feat(crm): add the retention and freshness rules of a sourcing candidate"
```

### Task 9: Domaine et lectures des candidats

**Files:**
- Modify: `src/lib/ids.ts`
- Create: `src/server/crm/sourcing-candidates.ts`
- Create: `src/server/queries/sourcing-candidates.ts`
- Modify: `src/testing/prisma.ts`
- Test: `src/server/crm/sourcing-candidates.integration.test.ts`

**Interfaces:**
- Consumes: `candidateRetentionCutoff`, `candidateFreshness`, `CompanySignalType` (Task 8), modèle `SourcingCandidate` (Task 1)
- Produces:

```ts
// src/lib/ids.ts
export const sourcingCandidateIdSchema = nonEmptyId().brand<"SourcingCandidateId">()
export type SourcingCandidateId = z.infer<typeof sourcingCandidateIdSchema>

// src/server/crm/sourcing-candidates.ts
export interface SourcingCandidateData {
  companyName: string
  title: string
  family: CandidateFamily
  signalType: CompanySignalType
  occurredOn: Date
  relevance: CandidateRelevance
  zone: Zone | null
  contactName: string | null
  contactJobTitle: string | null
  matchReason: string
  sourceUrl: string
}
export type TriagedStatus = Exclude<CandidateStatus, "A_TRIER">
export type CandidateCreateError =
  | { code: "already_seen"; id: SourcingCandidateId; status: CandidateStatus }
  | { code: "stale_signal" }
export type CandidateTriageError = { code: "not_found" } | { code: "already_triaged"; status: TriagedStatus }
export function createSourcingCandidate(data: SourcingCandidateData, now: Date): Promise<DomainResult<{ id: SourcingCandidateId }, CandidateCreateError>>
export function triageSourcingCandidate(id: SourcingCandidateId, status: TriagedStatus, now: Date): Promise<DomainResult<{ id: SourcingCandidateId }, CandidateTriageError>>
export function revalidateCandidateLists(): void // revalidatePath(ADMIN_LEADS_PATH, "layout")

// src/server/queries/sourcing-candidates.ts : les trois lectures ignorent un candidat échu à `now`
export function findSourcingCandidateById(id: string, now: Date): Promise<SourcingCandidate | null>
export function findSourcingCandidateSearchRows(now: Date): Promise<{ id: string; companyName: string; title: string; status: CandidateStatus }[]>
export function findSourcingCandidatesPage(page: PageQuery<Prisma.SourcingCandidateWhereInput, Prisma.SourcingCandidateOrderByWithRelationInput>, now: Date): Promise<{ rows: SourcingCandidate[]; total: number }>

// src/testing/prisma.ts
export function seedSourcingCandidate(overrides?: Partial<Prisma.SourcingCandidateCreateInput>): Promise<SourcingCandidate>
export const storedCandidate: (id: string) => Promise<SourcingCandidate>
```

`seedSourcingCandidate` par défaut : société « Acme », `title` « Mission freelance : agents IA », `OFFRE_MISSION`, `OFFRE_POSTE`, `occurredOn` 2026-10-27, `HAUTE`, contact « Jane Doe » et « CTO », `matchReason` « Offre directe », `sourceUrl` `https://jobs.example.com/offres/123`.

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
const NOW = new Date("2026-11-27T10:00:00Z")
const EXPIRED = new Date("2025-05-26T12:00:00Z")
const idOfCandidate = (row: { id: string }) => sourcingCandidateIdSchema.parse(row.id)
const candidateData = (overrides: Partial<SourcingCandidateData> = {}): SourcingCandidateData => ({
  companyName: "Acme",
  title: "Mission freelance : agents IA",
  family: "OFFRE_MISSION",
  signalType: "OFFRE_POSTE",
  occurredOn: new Date("2026-10-27"),
  relevance: "HAUTE",
  zone: null,
  contactName: "Jane Doe",
  contactJobTitle: "CTO",
  matchReason: "Offre directe",
  sourceUrl: "https://jobs.example.com/offres/123",
  ...overrides,
})

describe("createSourcingCandidate", () => {
  it("creates a candidate to triage", async () => {
    const result = await createSourcingCandidate(candidateData(), NOW)

    const stored = await prisma.sourcingCandidate.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: stored.id } })
    expect(stored).toMatchObject({ status: "A_TRIER", contactName: "Jane Doe", sourceUrl: "https://jobs.example.com/offres/123" })
  })

  it("returns already_seen with the status of the candidate that holds the source", async () => {
    const seen = await seedSourcingCandidate({ status: "ECARTE" })

    const result = await createSourcingCandidate(candidateData({ companyName: "Globex" }), NOW)

    expect(result).toEqual({ ok: false, error: { code: "already_seen", id: seen.id, status: "ECARTE" } })
    expect(await prisma.sourcingCandidate.count()).toBe(1)
  })

  it("returns stale_signal for a signal already outdated at the creation", async () => {
    const result = await createSourcingCandidate(candidateData({ occurredOn: new Date("2026-04-20") }), NOW)

    expect(result).toEqual({ ok: false, error: { code: "stale_signal" } })
    expect(await prisma.sourcingCandidate.count()).toBe(0)
  })

  it("accepts an old signal of a type without a freshness rule", async () => { /* signalType "PIVOT", occurredOn 2024-11-27 : ok */ })
  it("creates the source again once its previous candidate expired", async () => { /* seed createdAt EXPIRED, même sourceUrl : ok, un seul candidat, à trier */ })
  it("deletes the expired candidates of any source", async () => { /* seed EXPIRED sur une autre source : count === 1 après création */ })

  it("answers already_seen to one of two simultaneous creations of a source", async () => {
    const results = await Promise.all([createSourcingCandidate(candidateData(), NOW), createSourcingCandidate(candidateData(), NOW)])

    expect(results.filter((result) => result.ok)).toHaveLength(1)
    expect(results.find((result) => !result.ok)).toMatchObject({ error: { code: "already_seen" } })
  })
})

describe("triageSourcingCandidate", () => {
  it.each(["GARDE", "ECARTE"] as const)("moves a candidate to %s and clears its contact", async (status) => {
    const candidate = await seedSourcingCandidate()

    const result = await triageSourcingCandidate(idOfCandidate(candidate), status, NOW)

    expect(result.ok).toBe(true)
    expect(await storedCandidate(candidate.id)).toMatchObject({ status, contactName: null, contactJobTitle: null, companyName: "Acme" })
  })

  it("discards a kept candidate", async () => { /* seed status GARDE, tri ECARTE : ok, statut ECARTE */ })
  it.each([["ECARTE", "GARDE"], ["ECARTE", "ECARTE"], ["GARDE", "GARDE"]] as const)("returns already_triaged when a %s candidate is triaged %s", async () => { /* { code: "already_triaged", status: <statut du seed> }, statut inchangé */ })
  it("returns not_found for an unknown id", async () => { /* … */ })
  it("returns not_found for an expired candidate and deletes it", async () => { /* seed EXPIRED : not_found, count === 0 */ })
  it("deletes the other expired candidates at a triage", async () => { /* un échu sur une autre source, un candidat à trier : après son tri, count === 1 */ })
})

describe("reads", () => {
  it("ignore an expired candidate", async () => {
    const expired = await seedSourcingCandidate({ createdAt: EXPIRED })

    const page = await findSourcingCandidatesPage({ where: {}, orderBy: [{ createdAt: "desc" }], take: 20, skip: 0 }, NOW)

    expect(page).toEqual({ rows: [], total: 0 })
    expect(await findSourcingCandidateById(expired.id, NOW)).toBeNull()
    expect(await findSourcingCandidateSearchRows(NOW)).toEqual([])
  })
})
```

`vi.mock("next/cache", …)` en tête, comme `leads.integration.test.ts`.

- [ ] **Step 2: Lancer, échec attendu**

Run: `pnpm vitest run --project integration src/server/crm/sourcing-candidates.integration.test.ts`
Expected: FAIL (modules absents)

- [ ] **Step 3: Écrire le domaine, les lectures et les helpers**

Création : `stale_signal` d'abord, sans lecture en base, quand `candidateFreshness(data, now)` vaut `PERIME`. Puis, dans une transaction : suppression des échus (`createdAt` avant le seuil), lecture de la source, `already_seen` si elle existe, sinon création. Une violation d'unicité concurrente (`P2002`) est attrapée hors de la transaction, où le candidat existant se relit pour rendre `already_seen` ; toute autre erreur remonte. Tri, dans une transaction : suppression des échus, lecture du candidat, `not_found`, ou `already_triaged` pour un candidat déjà trié sauf `GARDE` vers `ECARTE`, sinon statut écrit et les deux champs du contact vidés. Le domaine n'invalide aucun cache : l'adaptateur appelle `revalidateCandidateLists`.

- [ ] **Step 4: Lancer, succès attendu**

Run: `pnpm vitest run --project integration src/server/crm/sourcing-candidates.integration.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/ids.ts src/server/crm/sourcing-candidates.ts src/server/crm/sourcing-candidates.integration.test.ts src/server/queries/sourcing-candidates.ts src/testing/prisma.ts
git commit -m "feat(crm): record, triage and purge sourcing candidates"
```

### Task 10: Entité d'outil `sourcing-candidate`

**Files:**
- Create: `src/server/mcp/crm/entities/sourcing-candidate.ts`
- Modify: `src/server/mcp/crm/registry.ts`, `src/server/mcp/crm/domain.ts`
- Modify: `src/server/mcp/crm/tools-list.snapshot.json`
- Test: `src/server/mcp/crm/tools.integration.test.ts`

**Interfaces:**
- Consumes: domaine et lectures (Task 9), `candidateFreshness` et bornes (Task 8), `defineEntity`, `writeRecord`, `writeTexts`, `byId`, `updateSchemaWithoutDetailsOf`, `pageQueryShape`, `idOrderBy`, `dateColumnDay`, `withDays`
- Produces: `export const sourcingCandidateEntity` ; `CRM_ENTITY_BY_NAME["sourcing-candidate"]`, en dernier dans le registre

- [ ] **Step 1: Écrire les tests qui échouent**, dans un bloc `describe("sourcing candidates")`

```ts
const createCandidateArgs = (data: Record<string, unknown> = {}) => ({
  entity: "sourcing-candidate",
  data: {
    companyName: "Acme",
    title: "Mission freelance : agents IA",
    family: "OFFRE_MISSION",
    signalType: "OFFRE_POSTE",
    occurredOn: dateColumnIsoDay(monthsAgo(1)),
    relevance: "HAUTE",
    contactName: "Jane Doe",
    contactJobTitle: "CTO",
    matchReason: "Offre directe",
    sourceUrl: "https://jobs.example.com/offres/123",
    ...data,
  },
})

it("creates a candidate that crm_query lists with its freshness", async () => {
  const created = await call("crm_create", createCandidateArgs())

  const listed = await call("crm_query", { entity: "sourcing-candidate", filters: { status: "A_TRIER" } })
  const stored = await prisma.sourcingCandidate.findFirstOrThrow()
  expect(jsonOf(created)).toEqual({ id: stored.id })
  expect(jsonOf(listed)).toMatchObject({ total: 1, rows: [{ id: stored.id, companyName: "Acme", freshness: "RECENT" }] })
  expect(revalidatePath).toHaveBeenCalledWith("/admin/leads", "layout")
  expect(childLog.info).toHaveBeenCalledWith({ event: "sourcing_candidate:created", id: stored.id })
})

it("ages the freshness with the day of the signal and leaves it empty for a type without a rule", async () => {
  /* OFFRE_POSTE d'il y a 4 mois : A_CONFIRMER ; PIVOT : null ; lus par crm_fetch */
})

it("refuses a source already recorded and tells its status", async () => {
  await seedSourcingCandidate({ status: "ECARTE" })

  const result = await call("crm_create", createCandidateArgs({ companyName: "Globex" }))

  expect(result.isError).toBe(true)
  expect(textOf(result)).toContain("ECARTE")
  expect(await prisma.sourcingCandidate.count()).toBe(1)
})

it("triages a candidate once and clears its contact", async () => {
  const candidate = await seedSourcingCandidate()
  const triage = { entity: "sourcing-candidate", id: candidate.id, fields: { status: "ECARTE" } }

  const first = await call("crm_update", triage)
  const second = await call("crm_update", triage)

  expect(first.isError).toBeFalsy()
  expect(await storedCandidate(candidate.id)).toMatchObject({ status: "ECARTE", contactName: null, contactJobTitle: null })
  expect(second.isError).toBe(true)
})

it("refuses a candidate whose signal is already outdated", async () => { /* OFFRE_POSTE daté de monthsAgo(7) : isError, message contient "PERIME", aucun candidat */ })
it("refuses any other field than status in crm_update", async () => { /* fields { relevance: "FAIBLE" } : isError, message contient "relevance", fiche inchangée */ })
it("refuses a status back to A_TRIER", async () => { /* fields { status: "A_TRIER" } : isError */ })
it("finds a candidate by its company or its title, with title and status as hint", async () => { /* crm_search "agents ia" : label "Acme", hint contient l'intitulé et "A_TRIER" */ })
it("lists the latest spotted candidate first by default", async () => { /* deux candidats aux createdAt distincts, sans sort ni order */ })
it("never lists an expired candidate", async () => { /* seed createdAt il y a 19 mois : total 0 */ })
it("refuses a lead signal type", async () => { /* signalType "POST" : isError, message contient "OFFRE_POSTE" */ })
```

Tests transverses à compléter : une ligne `{ entity: "sourcing-candidate", id: "missing-candidate", fields: { status: "ECARTE" } }` dans « unknown id in crm_update », une entrée de `WITHOUT_DETAILS` (`seed` par `seedSourcingCandidate`, `read: storedCandidate`, `fields: { status: "ECARTE" }`), un cas `sourcing-candidate` dans `DATE_CASES` (`crm_fetch`, chemin `occurredOn`, jour ISO).

- [ ] **Step 2: Lancer, échec attendu**

Run: `pnpm vitest run --project integration src/server/mcp/crm/tools.integration.test.ts -t "candidate"`
Expected: FAIL (entité inconnue)

- [ ] **Step 3: Écrire l'entité**, sur le modèle de `entities/signal.ts`

- Schémas : `createDataSchema` strict, tous les champs du modèle sauf `status` (`signalType` sur `z.enum(COMPANY_SIGNAL_TYPES)`, `occurredOn` par `dateColumnDay`, `zone`, `contactName` et `contactJobTitle` à `null` par défaut, `sourceUrl` aux règles du lien d'un signal mais requis) ; `updateFieldsSchema` strict d'un seul champ `status: z.enum(["GARDE", "ECARTE"])` ; filtres facultatifs `status`, `family`, `relevance`, `zone`, `signalType` ; `updateSchemaWithoutDetailsOf` ; `sort` par défaut `createdAt` et `order` par défaut `desc`, surchargés comme `order` l'est dans `entities/weekly-review.ts` ; `name` trie par `companyName`
- Lectures : `new Date()` passé aux trois lectures ; chaque fiche sort par `withDays(row, ["occurredOn"])` avec `freshness: candidateFreshness(row, now)`
- Écritures : `writeRecord` avec `writeTexts({ prefix: "crm", key: "sourcing_candidate", noun: "sourcing candidate" }, "Call crm_search with the company name to check whether it was created before retrying.")`, `invalidate: revalidateCandidateLists`, `...byId`
- Messages :

```ts
case "already_seen":
  return `This source is already recorded as a sourcing candidate (id ${error.id}, status ${error.status}): do not create it again${error.status === "ECARTE" ? ", it was discarded and must not be proposed again" : ""}.`
case "stale_signal":
  return "This signal is already outdated for its type (freshness PERIME): a dead opportunity is not recorded as a sourcing candidate. Do not create it."
case "already_triaged":
  return `This sourcing candidate is already triaged (status ${error.status}): only a kept candidate can still be discarded.`
case "not_found":
  return notFoundMessage("crm", "sourcing candidate")
```

- `docs` :

```ts
search: "the title and status for a sourcing candidate (found by its company or its title)",
fetch: "For a sourcing candidate: its fields and its freshness (RECENT, A_CONFIRMER, PERIME or null), derived from signalType and occurredOn; occurredOn is a YYYY-MM-DD day, createdAt the day it was spotted.",
queryRow: "for a sourcing candidate its company name, title, family, signal type, day occurredOn, relevance, zone, contact, match reason, source link, status and freshness",
querySort: "A sourcing candidate sorts by createdAt desc by default, the latest spotted first; sort name orders by company name.",
create: "For a sourcing candidate, companyName, title, family, signalType (a company signal type), occurredOn, relevance, matchReason and sourceUrl are required; a source already recorded is refused with the status of its candidate, a signal already outdated for its type (freshness PERIME) is refused, and the status always starts at A_TRIER.",
update: "For a sourcing candidate, only status changes, to GARDE or ECARTE, once: the triage clears its contact. A candidate is kept 18 months after it was spotted.",
```

- `domain.ts` : `queryOrderDescription` devient `"Sort direction. Defaults to asc, desc for a weekly review and a sourcing candidate."` ; dans `UPDATE_DESCRIPTION`, `a signal, a prospecting action and a weekly review take fields only` gagne `a sourcing candidate`

- [ ] **Step 4: Mettre à jour le snapshot, relire, lancer tout le fichier**

Run: `pnpm vitest run --project integration src/server/mcp/crm/tools.integration.test.ts -u`
Expected: PASS ; le diff du snapshot ne montre que la branche `sourcing-candidate` de chaque outil et les phrases ci-dessus

- [ ] **Step 5: Commit**

```bash
git add src/server/mcp/crm
git commit -m "feat(mcp): expose sourcing candidates through the CRM tools"
```

### Task 11: Faits déduits rendus aux outils

**Files:**
- Modify: `src/server/mcp/crm/day-fields.ts` (`withSignalDay` remplacé par `withSignalFacts`)
- Modify: `src/server/mcp/crm/entities/signal.ts`, `src/server/mcp/crm/entities/company.ts`, `src/server/mcp/crm/entities/lead.ts`
- Modify: `src/server/mcp/crm/person-fields.ts` (`PERSON_DOCS.fetch`)
- Modify: `src/server/mcp/crm/tools-list.snapshot.json`
- Test: `src/server/mcp/crm/tools.integration.test.ts`

**Interfaces:**
- Consumes: `signalFreshness`, `SignalFreshness` (`src/lib/crm/signals.ts`), `leadDisplayStatus` (`src/lib/crm/lead-display-status.ts`), `findLeadByIdForAdmin` (charge déjà opportunités, entretiens et calls planifiés), `findCompanyWithLinks(id, now)`
- Produces:

```ts
// src/server/mcp/crm/day-fields.ts : la fiche de withDays(signal, ["occurredOn"]) augmentée de sa fraîcheur à `now`
export const withSignalFacts: (now: Date) => <T extends { type: SignalType; occurredOn: Date }>(signal: T) => /* fiche datée */ & { freshness: SignalFreshness | null }
```

- [ ] **Step 1: Écrire les tests qui échouent**, dans les blocs « persons in crm_fetch » et « signals in crm_search, crm_query and crm_fetch » (un entretien se crée comme aux tests existants des entretiens, la personne en correspondante)

```ts
it("returns RDV_PLANIFIE as the displayed status of a lead with an interview planned tomorrow", async () => {
  /* lead Jane Doe, opportunité, entretien PLANIFIE demain dont elle est correspondante */

  const fetched = await call("crm_fetch", { entity: "lead", id: jane.id })

  expect(jsonOf(fetched)).toMatchObject({ displayStatus: "RDV_PLANIFIE" })
})

it("returns DEAL as the displayed status of a lead whose referred opportunity is accepted", async () => { /* opportunité ACCEPTEE, referrerId Jane : "DEAL" */ })
it("returns the stored status as the displayed status when no fact applies", async () => { /* lead SUSPECT sans entretien ni opportunité : "SUSPECT" */ })

it("returns the freshness of each company signal in crm_fetch", async () => {
  const acme = await seedCompany({ name: "Acme" })
  await prisma.signal.create({ data: { companyId: acme.id, type: "LEVEE", occurredOn: monthsAgo(8), content: "Levée de fonds" } })

  const fetched = await call("crm_fetch", { entity: "company", id: acme.id })

  expect(jsonOf(fetched)).toMatchObject({ signals: [{ type: "LEVEE", freshness: "A_CONFIRMER" }] })
})

it("returns the freshness of signal rows in crm_query, null for a type without a rule", async () => { /* OFFRE_POSTE d'Acme il y a 7 mois : "PERIME" ; POST d'un lead outbound : null */ })
```

- [ ] **Step 2: Lancer, échec attendu**

Run: `pnpm vitest run --project integration src/server/mcp/crm/tools.integration.test.ts -t "displayed status|freshness"`
Expected: FAIL

- [ ] **Step 3: Rendre les deux faits**

`withSignalFacts(now)` remplace `withSignalDay` à ses trois appels, puis `withSignalDay` disparaît : signaux de `crm_fetch` d'une entreprise (le `now` déjà passé à `findCompanyWithLinks`), d'un lead, et `withTarget` de l'entité `signal`, qui reçoit le `now` de `fetch` et de `query`. `crm_fetch` d'un lead pose `displayStatus: leadDisplayStatus(lead, now)` avant que `plannedCalls` sorte de la fiche ; la branche d'une fiche opposée ne change pas. Descriptions :
- `PERSON_DOCS.fetch` : `"For a lead or contact: their record, company and roles, and for a lead their displayStatus (DEAL when a referred opportunity is accepted, RDV_PLANIFIE when an interview or a call is planned, else the stored status), referred opportunities, interviews, signals with their freshness and prospecting action count."`
- `companyEntity.docs.fetch` : `signals` devient `signals with their freshness`
- `signalEntity.docs.fetch` et `docs.queryRow` gagnent `freshness (RECENT, A_CONFIRMER, PERIME, or null for a type without a rule), derived from type and occurredOn at the time of the read`

- [ ] **Step 4: Lancer, succès attendu**

Run: `pnpm vitest run --project integration src/server/mcp/crm/tools.integration.test.ts`
Expected: PASS

- [ ] **Step 5: Mettre à jour le snapshot et le relire**

Run: `pnpm vitest run --project integration src/server/mcp/crm/tools.integration.test.ts -u`
Expected: PASS ; le diff du snapshot ne montre que les phrases ci-dessus

- [ ] **Step 6: Commit**

```bash
git add src/server/mcp/crm
git commit -m "feat(mcp): return the freshness of signals and the displayed status of a lead"
```

### Task 12: Opposition et critères

**Files:**
- Modify: `src/server/actions/persons.ts`
- Test: `src/server/actions/persons.test.ts`

**Interfaces:**
- Consumes: `EMPTY_QUALIFICATION` (Task 2)

- [ ] **Step 1: Écrire le test qui échoue** (le mock de `@/lib/prisma` gagne `lead: { update: vi.fn() }`)

```ts
it("clears the qualification points and keeps the score when a person opts out", async () => {
  await optOutPerson("p1")

  expect(prisma.lead.update).toHaveBeenCalledWith({
    where: { personId: "p1" },
    data: { budgetPoints: null, needPoints: null, authorityPoints: null, fitPoints: null },
  })
})
```

- [ ] **Step 2: Lancer, échec attendu**

Run: `pnpm vitest run --project server src/server/actions/persons.test.ts -t "qualification"`
Expected: FAIL

- [ ] **Step 3: Vider les points** : dans la transaction d'`optOutPerson`, après l'`update` de la personne, `tx.lead.update` avec `EMPTY_QUALIFICATION` pour seules données. La branche qui supprime la personne ne change pas.

- [ ] **Step 4: Lancer, succès attendu**

Run: `pnpm vitest run --project server src/server/actions/persons.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/server/actions/persons.ts src/server/actions/persons.test.ts
git commit -m "feat(crm): clear the qualification points of a person who opts out"
```

### Task 13: Recette `/verify`

**Files:**
- Modify: `.claude/skills/verify/SKILL.md`
- Modify: `.claude/skills/verify/scripts/prospection.mjs`, `.claude/skills/verify/scripts/agents-crm.mjs`
- Modify: `.claude/skills/verify/scripts/_common.mjs` si le nettoyage des candidats de test y vit (`purgeCrmLeftovers`)

- [ ] **Step 1: Charger `Skill[verify-creator]`** et lire son template avant de toucher la recette

- [ ] **Step 2: Étendre `prospection.mjs`** d'une étape « qualification » sur le lead du passage : ouvrir son formulaire, choisir les paliers 3, 2, 1 et 2, contrôler que le champ Score affiche « 8 / 10 » avant l'enregistrement, enregistrer, contrôler dans la vue détail le bloc Qualification (Score « 8 / 10 », quatre lignes de pilier)

- [ ] **Step 3: Étendre `agents-crm.mjs`** de trois étapes par les outils : `crm_update` avec `legalEntity` sur l'entreprise du passage, relue dans la card Entité légale de son formulaire ; `crm_update` de deux points sur le lead du passage, score relu par `crm_fetch` ; `crm_create` d'un `sourcing-candidate` (société au préfixe du passage, source `https://jobs.example.com/<préfixe>`), relu par `crm_query`, écarté par `crm_update`, puis refusé à la recréation. Les candidats du passage se retirent par SQL en fin de passage, aucun écran ne les supprimant

- [ ] **Step 4: Mettre à jour `SKILL.md`** : dans « Flux par zone », la ligne de `server/crm/` cite la qualification d'un lead, celle du MCP l'entité légale et le candidat ; la liste des scénarios qui écrivent dans la base cite les candidats de `agents-crm`

- [ ] **Step 5: Jouer les deux scénarios**

Run: `just dev` puis `just verify prospection` et `just verify agents-crm`
Expected: chaque étape en succès, aucun reste au préfixe du passage

- [ ] **Step 6: Commit**

```bash
git add .claude/skills/verify
git commit -m "test(verify): cover lead qualification, legal entity and sourcing candidates"
```

### Task 14: Docs

**Files:**
- Modify: `docs/ARCHITECTURE.md`
- Create: `docs/aipd-prospection.md`
- Modify: `.claude/CLAUDE.md`

- [ ] **Step 1: `docs/ARCHITECTURE.md`** : charger `Skill[architecture-doc]`, lire son template, puis ajouter `SourcingCandidate` (candidat du sourcing, conservé 18 mois, sans lien vers `Person`) à la puce « Domaine CRM » de la liste des modèles

- [ ] **Step 2: `docs/aipd-prospection.md`** : lire la méthode sur la page AIPD de la CNIL (`https://www.cnil.fr/fr/RGPD-analyse-impact-protection-des-donnees-aipd`) et la ligne « profilage faisant appel à des données provenant de sources externes » de sa liste, puis rédiger, dans cet ordre :
  1. Pourquoi cette analyse : le type de la liste de la CNIL et les deux critères retenus (évaluation ou notation, usage innovant)
  2. Contexte : le traitement, par renvoi au Traitement 7 de `docs/registre-traitements.md` pour les destinataires, les sources et les durées, sans les recopier
  3. Nécessité et proportionnalité : finalité, base légale par renvoi, données limitées à l'opportunité commerciale, droits des personnes
  4. Risques pour les personnes : accès illégitime, modification non désirée, disparition, plus l'évaluation erronée d'une personne par un agent ; gravité et vraisemblance de chacun
  5. Mesures : chaque écriture d'un agent validée par le propriétaire, score sans effet automatique, critères vidés à l'opposition, candidat sans contact une fois trié et purgé à 18 mois, grille limitée à l'opportunité commerciale, accès des agents par clé limitée au domaine `crm`
  6. Validation : date de rédaction, mention « à relire par le propriétaire avant la mise en production des commandes de `03-bascule-toolkit-commandes` », condition de révision (nouvelle source, nouveau canal, changement d'outil)

  Aucun détail privé (dépôt public), aucun tiret cadratin, aucune virgule avant ou après « et ».

- [ ] **Step 3: `.claude/CLAUDE.md`** : charger `Skill[claude-md-doc]`, puis ajouter la ligne de `docs/aipd-prospection.md` à la table Documentation, après celle du registre

- [ ] **Step 4: Vérifier**

Run: `grep -n "—" docs/aipd-prospection.md; grep -n "registre-traitements.md" docs/aipd-prospection.md; git status --short docs/registre-traitements.md content/legal`
Expected: aucun tiret cadratin, au moins un renvoi au registre, registre et politique non modifiés

- [ ] **Step 5: Commit**

```bash
git add docs/ARCHITECTURE.md docs/aipd-prospection.md .claude/CLAUDE.md
git commit -m "docs: add the impact assessment of prospecting and the sourcing candidate model"
```

### Task 15: Quality gate

**Files:** aucun nouveau fichier

- [ ] **Step 1: Lint et typage**

Run: `just lint && just typecheck`
Expected: aucune erreur

- [ ] **Step 2: Toute la suite, couverture comprise**

Run: `just test`
Expected: PASS, planchers de 80 % tenus

- [ ] **Step 3: Contrôler qu'aucune saisie du score ne reste**

Run: `grep -rn "name=\"score\"" src/components/features/admin/leads; grep -n "score" src/lib/schemas/lead.ts`
Expected: aucune ligne

- [ ] **Step 4: Relire le snapshot en entier**

Run: `git diff develop -- src/server/mcp/crm/tools-list.snapshot.json`
Expected: seuls changent la branche `sourcing-candidate`, `legalEntity`, les quatre points d'un lead et les descriptions réécrites aux Tasks 6, 7 et 10

- [ ] **Step 5: Commit** des corrections éventuelles

```bash
git add -A
git commit -m "chore: fix quality gate findings"
```
