# Type des outils de relevé et captures dans le corps du CRA : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** typer chaque outil de relevé (Présence, Temps, Autre) et placer les captures de présence et de temps dans le corps du PDF du CRA, les relevés PDF et « Autre » restant en annexe.

**Architecture:**
- **Modèle** : enum `CompanyToolKind` et champ `CompanyTool.kind` (défaut `AUTRE`), écrits par le formulaire de l'entreprise.
- **Règles pures** dans `src/lib/missions/activity-report-pdf-blocks.ts` : coupe des blocs à la fin de « Présence », répartition des relevés entre corps et annexe.
- **Rendu** : `ReportDocument` (`@react-pdf/renderer`) insère les captures ; `renderActivityReportPdf` (`@cantoo/pdf-lib`) n'ajoute plus en annexe que les relevés PDF, « Autre » et illisibles (ADR-028).

**Tech Stack:** Next.js 16, React 19, Prisma 7, Zod 4, `@react-pdf/renderer`, `@cantoo/pdf-lib`, `sharp`, Vitest.

**Spec:** `docs/superpowers/specs/domaine-freelance-missions/11-type-outil-releves-design.md`. Il s'appuie sur les plans `01` (outils, relevés, `expectedToolsFor`) et `05` (écrans du CRA, export PDF) du même dossier.

## Global Constraints

- **Valeurs** : enum `CompanyToolKind` = `PRESENCE`, `TEMPS`, `AUTRE`, schéma `freelance`, défaut `AUTRE` ; libellés « Présence », « Temps », « Autre » ; titre de section PDF « Temps passé ».
- **Gabarit du CRA inchangé** : aucun titre du contenu markdown ni section lue par les jobs et `reportSection` ne bouge.
- **Données fictives** dans tout fichier du dépôt (Acme, Globex, Jane Doe, `example.com`) : dépôt public.
- **Aucun commit en cours de plan** (`.claude/CLAUDE.md` § Discipline commit) : le code se committe à la clôture de `/implement-subproject`.
- **Tests ciblés seulement** : `just vitest <fichier>` sur les fichiers touchés ; gate de clôture par `/implement-subproject`.
- **Rules** : `prisma/schema-migrations.md`, `zod/schemas.md`, `shadcn-ui/admin.md` (`EnumSelectItems`), `shadcn-ui/components.md` (`useFormActionSubmit`), `typescript/conventions.md` (enum importé de `@/generated/prisma/browser` côté client).

## Review Focus

- **Capture très haute** (calendrier portrait) : réduite à la hauteur de page, jamais coupée entre deux pages → assertion dans le test d'intégration du PDF (Task 4).
- **Deux outils du même type** : captures dans l'ordre des outils de l'entreprise → cas du test de `placeAttachments` (Task 4).
- **Capture `webp` ou illisible** : `webp` convertie par `sharp`, illisible renvoyée en annexe en page d'avertissement, jamais une erreur 500 → test d'intégration (Task 4).
- **Outil retiré après dépôt** (relevé sans outil courant) : type inconnu, traité comme « Autre », donc en annexe → cas de `placeAttachments` (Task 4).
- **Envoi du formulaire** : un type perdu au reset d'un `Select` Radix → le formulaire passe par `useFormActionSubmit`, test de `CompanyToolsField` (Task 2).

---

### Task 1 : modèle et schéma du type d'outil

**Files:**
- Modify: `prisma/schema.prisma` (enum `CompanyToolKind`, champ `kind CompanyToolKind @default(AUTRE)` de `CompanyTool`)
- Create: `prisma/migrations/<horodatage>_company_tool_kind/migration.sql`
- Modify: `src/lib/schemas/company-tool.ts`, `src/lib/schemas/company-tool.test.ts`
- Modify: `src/lib/missions/activity-reports.ts` (libellés et glyphes)
- Modify: `src/testing/prisma.ts` (fabrique d'outil)

**Interfaces:**
- Produces : `CompanyToolKind` (Prisma) ; `companyToolsInputSchema` dont chaque outil porte `kind: CompanyToolKind` ; `COMPANY_TOOL_KIND_LABELS: Record<CompanyToolKind, string>` et `COMPANY_TOOL_KIND_ICONS: Record<CompanyToolKind, IconComponent>` (CalendarCheck, Clock, FileText de `lucide-react`) dans `src/lib/missions/activity-reports.ts` ; fabrique `createCompanyTool({ companyId, name, position, kind? })`, `kind` par défaut `AUTRE`.

- [ ] **Step 1 : tests du schéma** dans `company-tool.test.ts` : `it("rejects a tool without a kind")` et `it("rejects an unknown tool kind")` (`"PLANNING"`), chacun `expect(companyToolsInputSchema.safeParse({ tools: [{ name: "Timesheet", … }] }).success).toBe(false)` ; un cas valide `{ name: "Timesheet", kind: "TEMPS" }` passe.
- [ ] **Step 2 : constater l'échec** — Run: `just vitest src/lib/schemas/company-tool.test.ts` — Expected: FAIL (le type est ignoré).
- [ ] **Step 3 : enum, champ et migration** — `pnpm prisma migrate dev --create-only --name company_tool_kind`, relire le SQL (création du type, colonne `NOT NULL DEFAULT 'AUTRE'`), puis `just db-migrate company_tool_kind` ; `kind: z.enum(CompanyToolKind)` (import de `@/generated/prisma/browser`) dans le schéma ; libellés et glyphes ; paramètre `kind` de la fabrique.
- [ ] **Step 4 : constater le succès** — Run: `just vitest src/lib/schemas/company-tool.test.ts` — Expected: PASS ; `just typecheck` signale les appelants à mettre à jour aux Tasks 2 et 3.

### Task 2 : écriture et formulaire de l'entreprise

**Files:**
- Modify: `src/server/missions/company-tools.ts`, `src/server/missions/company-tools.integration.test.ts`
- Modify: `src/server/actions/companies.ts` (`collectTools`)
- Modify: `src/server/queries/companies.ts` (`tools: { select: { id, name, kind } }`)
- Modify: `src/components/features/admin/companies/CompanyToolsField.tsx`, `CompanyToolsField.test.tsx`
- Modify: `src/components/features/admin/companies/company-detail.tsx`

**Interfaces:**
- Consumes : `companyToolsInputSchema`, `COMPANY_TOOL_KIND_LABELS`, `COMPANY_TOOL_KIND_ICONS` (Task 1).
- Produces : `setCompanyTools(companyId, { tools: { id?, name, kind }[] })` écrit `kind` ; champ répété `toolKinds` du formulaire, dans l'ordre de `toolNames` et `toolIds` ; `defaults.tools: { id, name, kind }[]`.

- [ ] **Step 1 : tests** — `company-tools.integration.test.ts` : `it("writes the kind of a created and an updated tool")` (Acme, « Calendrier d'équipe » `PRESENCE` créé puis passé en `TEMPS` : relu `kind`, `name` et `position` inchangés) ; `CompanyToolsField.test.tsx` : `it("sends the chosen kind with each tool, in name order")` (deux outils, le second passé en Temps : `formData.getAll("toolKinds")` vaut `["PRESENCE", "TEMPS"]` après envoi).
- [ ] **Step 2 : constater l'échec** — Run: `just vitest src/server/missions/company-tools.integration.test.ts src/components/features/admin/companies/CompanyToolsField.test.tsx` — Expected: FAIL.
- [ ] **Step 3 : implémenter** — `setCompanyTools` écrit `kind` à la création et à la mise à jour ; `collectTools` lit `stringValues(formData, "toolKinds")` à l'index du nom ; `CompanyToolsField` ajoute à chaque ligne un `Select` (`EnumSelectItems` avec libellés et glyphes, valeur par défaut `AUTRE` pour un nouvel outil) et un `<input type="hidden" name="toolKinds">` ; vérifier que le formulaire parent passe par `useFormActionSubmit` ; `company-detail.tsx` ajoute un bloc « Outils des relevés » (nom, badge glyphe + libellé), omis sans outil.
- [ ] **Step 4 : constater le succès** — même commande — Expected: PASS.

### Task 3 : type dans les écrans du CRA

**Files:**
- Modify: `src/server/queries/missions.ts` (`ExpectedTool.kind`, `kind` des relevés déposés)
- Modify: `src/lib/missions/activity-report-content.ts` (`ExpectedToolInput.kind`, `ReportToolRow.toolKind`)
- Modify: `src/components/features/admin/missions/cra/ActivityReportDocumentsBlock.tsx`, `ActivityReportsCard.tsx`
- Modify: `docs/DESIGN.md` (§ Icônes)

**Interfaces:**
- Consumes : `COMPANY_TOOL_KIND_ICONS`, `COMPANY_TOOL_KIND_LABELS` (Task 1).
- Produces : `ReportToolRow` porte `toolKind: CompanyToolKind | null` (`null` pour un outil retiré) ; `ExpectedTool` et `ExpectedToolInput` portent `kind: CompanyToolKind`.

- [ ] **Step 1 : propager le type** — select `kind` des outils dans `readMissions` et `loadActivityReportPdfData` ; `depositedToolRows` et les lignes « manquant » recopient le type de l'outil attendu.
- [ ] **Step 2 : rendu** — modale (`ActivityReportDocumentsBlock`) : ligne = coche, puis glyphe du type devant le nom de l'outil, fichier dessous, libellé du type au survol du glyphe (`aria-label` et `title`) ; liste (`ActivityReportsCard`, colonne Relevés) : le glyphe du type remplace l'icône de lien devant le nom, lien et état « manquant » inchangés ; outil retiré : pas de glyphe.
- [ ] **Step 3 : DESIGN.md** — § Icônes : glyphes du type d'outil, au format des types de chantier.
- [ ] **Step 4 : vérifier** — Run: `just vitest src/lib/missions/activity-report-content.test.ts src/server/queries/missions.integration.test.ts` puis `just typecheck` — Expected: PASS, aucune erreur.

### Task 4 : captures dans le corps du PDF

**Files:**
- Modify: `src/lib/missions/activity-report-pdf-blocks.ts`, `activity-report-pdf-blocks.test.ts`
- Modify: `src/server/missions/activity-report-pdf.tsx`
- Modify: `src/app/admin/(protected)/api/activity-reports/[id]/pdf/route.integration.test.ts`

**Interfaces:**
- Consumes : `ReportToolRow.toolKind` (Task 3).
- Produces :
  - `splitAtPresenceEnd(blocks: readonly PdfBlock[]): { readonly before: PdfBlock[]; readonly after: PdfBlock[]; readonly hasPresence: boolean }` : `before` va jusqu'à la fin de la section dont le titre de niveau 1 est « Présence » (emoji retiré), `after` commence au titre de niveau 1 suivant ; sans titre « Présence », `before` est vide et `hasPresence` faux ;
  - `placeAttachments<A extends { kind: CompanyToolKind | null; format: "image" | "pdf" }>(attachments: readonly A[]): { readonly presence: A[]; readonly temps: A[]; readonly annex: A[] }` : images `PRESENCE` et `TEMPS` dans leur liste, tout le reste (PDF, `AUTRE`, `null`) en annexe, ordre d'entrée conservé ;
  - `PdfAttachment` lisible porte `kind: CompanyToolKind | null`.

- [ ] **Step 1 : tests unitaires** — `it("splits blocks at the end of the Présence section")` (gabarit à deux titres de niveau 1 et une ligne Récap : `before` = titre Présence + Récap, `after` commence à « Prestations réalisées ») ; `it("starts the body when no Présence section exists")` ; `it("places presence and time images in the body and the rest in the annex, in tool order")` (deux images `PRESENCE`, une image `TEMPS`, un PDF `TEMPS`, une image `AUTRE`, une image `null` : presence = les deux premières dans l'ordre, temps = 1, annex = PDF, `AUTRE`, `null`).
- [ ] **Step 2 : tests d'intégration** du route handler (fixtures fictives Acme et Globex) : `it("renders presence and time captures without annex pages")` (PNG `PRESENCE` + JPEG `TEMPS` : nombre de pages égal à celui du corps seul, texte « Temps passé » extrait du PDF) ; `it("appends a 2-page PDF report and an Autre capture after the body")` (3 pages de plus que le corps) ; `it("sends an unreadable capture to the annex as a warning page")` (octets PNG corrompus déclarés `PRESENCE` : statut 200, page d'avertissement en annexe) ; `it("fits a portrait capture on one page")` (image 800×3000 `PRESENCE` : aucune page ajoutée hors du corps, le corps ne s'allonge que d'une page au plus).
- [ ] **Step 3 : constater l'échec** — Run: `just vitest src/lib/missions/activity-report-pdf-blocks.test.ts "src/app/admin/(protected)/api/activity-reports/[id]/pdf/route.integration.test.ts"` — Expected: FAIL.
- [ ] **Step 4 : règles pures** — `splitAtPresenceEnd` et `placeAttachments` dans `activity-report-pdf-blocks.ts`.
- [ ] **Step 5 : rendu** — `loadActivityReportPdfData` porte `kind` ; avant le rendu, chaque image du corps se prépare par `sharp` (`webp` en PNG, échec de décodage → annexe, page d'avertissement) ; `ReportDocument` rend `before`, les captures `presence` (légende = nom de l'outil, `Image` pleine largeur, `wrap={false}`, hauteur bornée à la page), puis, si `temps` n'est pas vide, un titre de niveau 1 « Temps passé » et ses captures, puis `after` ; sans « Présence » dans le contenu, un titre « Présence » ouvre le corps avant les captures de présence ; `renderActivityReportPdf` n'ajoute en annexe que `annex` et les illisibles, pieds de page inchangés.
- [ ] **Step 6 : constater le succès** — même commande — Expected: PASS.
- [ ] **Step 7 : contrôle visuel** — exporter en dev le PDF d'un CRA fictif à deux captures et relire la page 1 (Récap, capture de présence, « Temps passé », capture de temps, prestations).

### Task 5 : types des outils en production (propriétaire, après déploiement)

**Files:** aucun

- [ ] **Step 1** : dans la fiche entreprise de production, choisir le type de chaque outil de relevé existant (passés `AUTRE` par la migration).
- [ ] **Step 2** : exporter le PDF d'un CRA par client et vérifier la place des captures.
