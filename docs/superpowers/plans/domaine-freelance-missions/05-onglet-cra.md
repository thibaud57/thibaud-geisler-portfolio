# Onglet CRA d'une mission : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** livrer l'onglet CRA de la page mission, avec ses relevés par outil du client, son contenu pré-rempli depuis les chantiers et son export PDF, ainsi que les outils du client sur la fiche entreprise.

**Architecture:**
- **Règles** : pures, dans `src/lib/missions/activity-report-content.ts` (gabarit, semaines, pré-remplissage, relevés) et dans `activity-report-pdf-blocks.ts` (markdown vers blocs, nom du fichier).
- **Export PDF** : un Route Handler, rendu par `@react-pdf/renderer` puis assemblé par `@cantoo/pdf-lib` (ADR-028).
- **Page CRA** : elle consomme `loadMissionPage` et `MissionHeader` du `03` et porte une card client (table, détail interactif, formulaire) sur les actions du `01`.

**Tech Stack:** Next.js 16 (App Router, Route Handlers, Server Actions), React 19, `@react-pdf/renderer` 4.9.2, `@cantoo/pdf-lib` 2.11.1, `marked`, `sharp`, Vitest.

**Spec:** `docs/superpowers/specs/domaine-freelance-missions/05-onglet-cra-design.md`. Il s'appuie sur les interfaces des plans `01`, `02` et `03` du même dossier :
- `ClientMission` et ses `activityReports` (Task 10 du `01`) ;
- actions de CRA (destinataires compris) et de documents (Task 12 du `01`), `setCompanyTools`, `proposedPhaseForMonth`, `findRecipientCandidatesForAdmin` ;
- `findWorkstreamItemsInPeriod`, avec ses `openPoints` (Task 8 du `02`) ;
- `loadMissionPage`, `missionHeaderProps`, `MissionHeader`, `CardTable`, `missionPagePath`, `missionNavItems`, `NumberField` décimal (`03`).

## Global Constraints

- **Maquette et design system** : la maquette (`.design-sync/maquette/Espace admin.dc.html`) fait foi sur l'apparence, le design system sur les composants. Lecture selon `.claude/rules/design/claude-design.md`.
  - Écrans : onglet CRA de `isMissions`, `dlgCraForm`, détail des `craRows`, `delete-cra`, card Relation de `isCompanyForm`.
  - Arbitrage DESIGN « CRA » (« Envoyé à »).
- **Écarts tranchés** :
  - pas de « Facture liée » (Feature 6) ;
  - pas de cases « Pièces déposées » (remplacées par les relevés déposés) ;
  - « Document CRA » devient le PDF exporté ;
  - ajout de Phase, Envoyé à et Contenu.
- **Gabarit** (`ACTIVITY_REPORT_TEMPLATE`) : `# 🗓️ Présence\n\nRécap : \n\n# 📅 Prestations réalisées\n\n# 📈 Avancement\n\n# 🙋 Points & besoins\n`.
- **Semaine** : titre `## Semaine <n° ISO> : <JJ> au <JJ/MM>`, jours ouvrés du lundi au vendredi tombant dans le mois.
- **Puces du pré-remplissage** : « `<chantier>` : `<note>` », « `<chantier>` : `<livrable>` (livré) » pour `FAIT`, « (en cours) » pour `EN_COURS`.
- **Fichier exporté** : `<AAAA-MM>_<Client>_CRA.pdf`, client sans accent, espaces en tirets.
- **Pied de page du PDF** : « CRA `<mois année>` · `<client>` », précédé de « Relevé : `<outil>` · » sur une page de relevé, puis « `<n>` / `<total>` ».
- **Libellés** :
  - « Comptes-rendus d'activité », « Nouveau CRA », « Brouillon », « PDF », « manquant », « Exporter le PDF » ;
  - « Pré-remplir depuis les chantiers », « Outils du client », « Chaque CRA attend un relevé par outil (capture ou PDF). » ;
  - « Relevés attendus par ce client : `<outils>`. Ils se déclarent dans sa fiche entreprise. »
- **Dialogs** : aucun dialog par-dessus le détail (03, 04).
- **Logs** : `activity_report_pdf:*`, ids et nombre de pages, jamais le contenu.
- **Tests** : AAA, noms en anglais au présent, données fictives (Acme, Globex), helpers dans `src/testing/`.
- **Commit** : aucun `git commit` pendant l'exécution.

## Review Focus

- **Client à accent ou espace dans le nom du fichier** (« Société Générique ») : nom sûr pour tous les navigateurs. Test en Task 2.
- **Relevé PDF chiffré ou corrompu** : l'export rend une page d'avertissement à sa place, jamais une erreur 500. Test en Task 3.
- **Point résolu pendant le mois** : il figure dans le CRA du mois, pas dans celui du mois suivant. Test en Task 1.
- **Pré-remplissage relancé deux fois le même jour** : aucun doublon de semaine ni de point. Test en Task 1.
- **Outil retiré puis retapé sous le même nom sur la fiche** : il garde son id et ses relevés. Contrôle en Task 9.

---

### Task 1 : règles du contenu et des relevés

**Files:**
- Create: `src/lib/missions/activity-report-content.ts`
- Test: `src/lib/missions/activity-report-content.test.ts`

**Interfaces:**
- Consumes : `DeliverableStatus` (`@/generated/prisma/browser`), `formatMonthYear` (`src/lib/date-time.ts`)
- Produces :
  - `ACTIVITY_REPORT_TEMPLATE: string` (Global Constraints)
  - `interface WorkWeek { isoWeek: number; start: Date; end: Date }`
  - `monthWorkWeeks(month: Date): WorkWeek[]`
  - `weekHeading(week: WorkWeek): string`
  - `interface WorkstreamPeriodItems { title: string; notes: readonly { date: Date; text: string }[]; deliverables: readonly { label: string; status: DeliverableStatus; statusChangedOn: Date }[]; openPoints: readonly { text: string; openedOn: Date; resolvedOn: Date | null }[] }`
  - `insertWeekSection(content: string, week: WorkWeek, body: string): string` : insère la section `## <weekHeading(week)>` suivie de `body` à sa place chronologique sous « # 📅 Prestations réalisées », ou la remplace quand une section de même numéro de semaine existe (les autres sections restent intactes) ; le titre `#` manquant est ajouté en fin de contenu
  - `prefillActivityReportContent(content: string | null, input: { month: Date; today: Date; workstreams: readonly WorkstreamPeriodItems[] }): string` : s'appuie sur `insertWeekSection` pour les semaines absentes
  - `type ReportToolRow = { kind: "deposited"; label: string; documentId: string; fileKey: string; fileName: string; size: number } | { kind: "missing"; label: string; toolId: string }`
  - `reportToolRows(input: { expectedTools: readonly { id: string; name: string; companyName: string }[]; documents: readonly { id: string; toolId: string | null; toolName: string; fileKey: string; fileName: string; size: number }[]; sent: boolean }): ReportToolRow[]`

- [ ] **Step 1 : écrire les tests** (project `unit`)
  - `it("lists the work weeks of March 2027")` : semaines 9 à 13, `weekHeading` de la première « Semaine 9 : 01 au 05/03 », de la dernière « Semaine 13 : 29 au 31/03 »
  - `it("keeps only the days of the month in a week across two months")` : avril 2027 commence par « Semaine 13 : 01 au 02/04 »
  - `it("skips a week without work day in the month")` : mai 2027 (1er un samedi) commence par la semaine 18, « 03 au 07/05 »
  - `it("inserts a week section in chronological order")` : `insertWeekSection` entre les semaines 9 et 11, après la 11, avant la 9, le reste du contenu intact
  - `it("replaces the section of the same week")` : la section de la semaine 10 est remplacée, celles des semaines 9 et 11 restent identiques
  - `it("adds the performed section when it is missing")`
  - `it("starts from the template and adds the past weeks in order")` : contenu `null`, jour 2027-03-17 ; les semaines 9, 10 et 11 sont présentes dans l'ordre sous « # 📅 Prestations réalisées », la semaine 12 absente
  - `it("leaves a written week untouched and inserts the missing ones in place")` : semaines 9 (texte manuel) et 11 écrites, jour 2027-03-24 ; la 10 s'insère entre la 9 et la 11, la 12 après la 11, le texte de la 9 est identique
  - `it("prefixes notes and deliverables with their workstream")` : « - Refonte du moteur de recherche : Index déployé en préproduction », « - Refonte du moteur de recherche : Rapport de charge (livré) », un livrable `EN_COURS` finit par « (en cours) »
  - `it("adds an open point once even when run twice")` (Review Focus)
  - `it("keeps the points open at the end of the month")` : point ouvert le 2027-06-02 absent du CRA de mars ; point ouvert le 2027-02-10 et résolu le 2027-05-04 présent dans le CRA de mars ; point résolu le 2027-03-20 présent dans mars et absent d'avril (Review Focus)
  - `it("flags missing tools on an unsent report only")`
  - `it("suffixes homonymous tools with their company")` : « Timesheet · Acme » et « Timesheet · Globex »
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project unit src/lib/missions/activity-report-content.test.ts`, FAIL
- [ ] **Step 3 : implémenter**
  - Semaines ISO calculées en UTC (dates `@db.Date`).
  - Une semaine compte dès que son lundi (ou le 1er du mois) est au plus tard à `today`.
  - Les sections se repèrent par leurs titres `#` et `##` ; une sous-section de semaine se repère par son numéro.
  - `prefillActivityReportContent` n'appelle `insertWeekSection` que pour une semaine sans sous-section.
  - Un point se reconnaît à son texte exact sous « Points & besoins ».
- [ ] **Step 4 : lancer, constater le succès** : même commande, PASS

---

### Task 2 : librairies PDF et blocs du contenu

**Files:**
- Modify: `package.json`, `pnpm-lock.yaml`
- Modify: `docs/VERSIONS.md`
- Create: `src/lib/missions/activity-report-pdf-blocks.ts`
- Test: `src/lib/missions/activity-report-pdf-blocks.test.ts`

**Interfaces:**
- Consumes : `marked` (déjà installé)
- Produces :
  - `type PdfInline = { text: string; bold?: true; italic?: true; href?: string }`
  - `type PdfBlock = { kind: "heading"; level: 1 | 2 | 3; text: string } | { kind: "paragraph"; inlines: PdfInline[] } | { kind: "list"; items: PdfInline[][] }`
  - `markdownToPdfBlocks(markdown: string): PdfBlock[]` (lexer de `marked`, emoji retirés des titres)
  - `activityReportPdfFileName(month: Date, clientName: string): string`

- [ ] **Step 1 : installer** : `pnpm add @react-pdf/renderer@4.9.2 @cantoo/pdf-lib@2.11.1` (`minimumReleaseAge` de 7 jours respecté) ; puis `docs/VERSIONS.md` par le skill `versions-doc` (versions, compatibilité React 19 et Next 16, rendu côté serveur seulement)
- [ ] **Step 2 : écrire les tests** (project `unit`)
  - `it("strips emoji from headings")` : `# 🗓️ Présence` donne `{ kind: "heading", level: 1, text: "Présence" }`
  - `it("converts paragraphs with bold and links")` : `Index **déployé** sur [la préproduction](https://example.com)` donne trois inlines, le gras et le lien
  - `it("converts list items")`
  - `it("names the exported file")` : mars 2027 et « Acme » donnent `2027-03_Acme_CRA.pdf` ; « Société Générique » donne `2027-03_Societe-Generique_CRA.pdf` (Review Focus)
- [ ] **Step 3 : lancer, constater l'échec** : `pnpm vitest run --project unit src/lib/missions/activity-report-pdf-blocks.test.ts`, FAIL
- [ ] **Step 4 : implémenter**
- [ ] **Step 5 : lancer, constater le succès** : même commande, PASS ; `just typecheck` vert

---

### Task 3 : rendu et route d'export du PDF

**Files:**
- Create: `src/server/missions/activity-report-pdf.tsx`
- Create: `src/app/admin/(protected)/api/activity-reports/[id]/pdf/route.ts`
- Create: `src/testing/pdf.ts`
- Create: `src/lib/seo/fonts/Geist-SemiBold.ttf`
- Modify: `docs/PRODUCTION.md`
- Test: `src/app/admin/(protected)/api/activity-reports/[id]/pdf/route.integration.test.ts`

**Interfaces:**
- Consumes : Task 2 ; `adminR2` (`src/lib/r2.ts`) ; la session vérifiée comme dans `src/app/admin/(protected)/api/assets/[...path]/route.ts` ; `seedAcceptedOpportunity`, `seedMissionPhase`, `seedActivityReport` (`01`)
- Produces :
  - `interface PdfAttachment { label: string; contentType: string; bytes: Uint8Array }`
  - `interface ActivityReportPdfData { month: Date; clientName: string; missionTitle: string; consultantName: string; documentReference: string | null; workedDays: number; content: string | null; attachments: readonly PdfAttachment[] }`
  - `loadActivityReportPdfData(id: ActivityReportId): Promise<ActivityReportPdfData | null>`. Il lit le CRA, sa mission, sa phase, sa pièce et ses documents dans l'ordre de `reportToolRows`. Le consultant est l'entité légale de l'entreprise `MA_SOCIETE`, à défaut son nom. Les objets viennent d'`adminR2`.
  - `renderActivityReportPdf(data: ActivityReportPdfData): Promise<Uint8Array>`
  - `GET` : 200 `application/pdf`, avec `Content-Disposition: attachment; filename="<activityReportPdfFileName>"` et `Cache-Control: no-store` ; 404 pour un CRA inconnu
  - `src/testing/pdf.ts` : `fixturePng(): Promise<Uint8Array>`, `fixtureWebp(): Promise<Uint8Array>` (`sharp`), `fixturePdf(pages: number): Promise<Uint8Array>` (`@cantoo/pdf-lib`), `pdfPageCount(bytes: Uint8Array): Promise<number>`

- [ ] **Step 1 : écrire les tests** (base réelle, `vi.mock("@/lib/r2")` qui rend les fichiers de `src/testing/pdf.ts`)
  - `it("answers 404 for an unknown report")`
  - `it("renders the content then one page per image and the pages of a joined PDF")` : un PNG et un PDF de deux pages joints ; `application/pdf`, nom `2027-03_Acme_CRA.pdf`, nombre de pages = pages du contenu + 1 + 2
  - `it("converts a WebP capture before assembling it")`
  - `it("renders without the page of a missing tool")`
  - `it("replaces an unreadable PDF attachment with a warning page")` : octets corrompus ; 200, une page à la place du relevé, un log `warn` (Review Focus)
- [ ] **Step 2 : lancer, constater l'échec** : `pnpm vitest run --project integration "src/app/admin/(protected)/api/activity-reports"`, FAIL
- [ ] **Step 3 : ajouter la police** : `Geist-SemiBold.ttf` vient de la release officielle de Geist (dépôt `vercel/geist-font`, licence OFL 1.1), son URL est relevée sur la page de release, puis le fichier est posé à côté de `Geist-Regular.ttf`.
- [ ] **Step 4 : implémenter le rendu** :
  - **Contenu** (`@react-pdf/renderer`, A4) : page de garde (titre « Compte-rendu d'activité » et mois, puis Client, Mission, Consultant, Référence, Jours travaillés), blocs de `markdownToPdfBlocks`, Geist Regular et SemiBold.
  - **Assemblage** (`@cantoo/pdf-lib`) : une image PNG ou JPEG centrée sur sa page A4 sans déformation, un WebP converti en PNG par `sharp`, les pages d'un PDF copiées ; un PDF illisible devient une page « Relevé `<outil>` illisible : à joindre à part ».
  - **Pied de page** sur toutes les pages, selon les Global Constraints.
- [ ] **Step 5 : écrire la route** (`runtime = "nodejs"`) et `docs/PRODUCTION.md` par le skill `production-doc` : route d'export, rendu en mémoire à chaque appel, aucun stockage, polices embarquées
- [ ] **Step 6 : lancer, constater le succès** : même commande, PASS

---

### Task 4 : outils du client sur la fiche entreprise

**Files:**
- Create: `src/components/features/admin/companies/CompanyToolsField.tsx`
- Modify: `src/components/features/admin/companies/CompanyRelationCard.tsx`
- Modify: `src/server/actions/companies.ts`
- Modify: `src/server/queries/companies.ts`

**Interfaces:**
- Consumes : `setCompanyTools`, `companyToolsInputSchema` (`01`)
- Produces : `CompanyToolsField(props: { id: string; defaults: readonly { id: string; name: string }[]; errors?: readonly string[] })`. Les outils sont envoyés en champs répétés `toolIds[]` (vide pour un nouveau) et `toolNames[]`, lus par `formData.getAll`.

- [ ] **Step 1 : écrire le champ** :
  - badges dans l'ordre de position, croix nommée « Retirer `<outil>` » ;
  - saisie libre en fin de champ, Entrée pour ajouter, doublon sans tenir compte de la casse refusé avec un message ;
  - un outil retiré puis retapé sous le même nom reprend son id (Review Focus) ;
  - aide « Chaque CRA attend un relevé par outil (capture ou PDF). ».
- [ ] **Step 2 : brancher** le champ dans la card Relation, la lecture d'édition (`tools` triés par position) puis l'action de la fiche entreprise (`src/server/actions/companies.ts`) : écriture de la fiche, puis appel direct de `setCompanyTools` (aucune action d'outils n'existe au `01`), une erreur des outils rendue sur le champ
- [ ] **Step 3 : vérifier** : `just typecheck` vert ; sur `just dev`, scénario 1 du spec (outils enregistrés, rechargés dans l'ordre)

---

### Task 5 : page CRA et menu

**Files:**
- Create: `src/app/admin/(protected)/missions/[companyId]/cra/page.tsx`
- Modify: `src/config/admin-nav-items.ts`
- Modify: `src/lib/admin/routes.ts`
- Modify: `src/config/admin-nav-items.test.ts`

**Interfaces:**
- Consumes : `loadMissionPage`, `missionHeaderProps`, `MissionHeader` (Task 5 du `03`), `AdminFormPage`
- Produces :
  - `missionReportsPath(companyId: CompanyId, opportunityId?: OpportunityId): Route` : `/admin/missions/<companyId>/cra`, suivi de `?mission=<opportunityId>` si l'id est fourni ;
  - la sous-entrée « CRA » de `missionNavItems` reçoit `href: missionReportsPath(id)` ;
  - **Page** : `ActivityReportsPage({ params, searchParams }: PageProps<"/admin/missions/[companyId]/cra">)`. Elle appelle `getCurrentUser()`, rend `AdminFormPage` (squelette `StackedSkeleton`) autour d'une section async qui appelle `loadMissionPage`, puis `MissionHeader` avec `missionHeaderProps(page, (id) => missionReportsPath(page.client.id, id), today)`. Le nom du client est l'unique `h1`, comme sur la page Mission. La card arrive à la Task 7.

- [ ] **Step 1 : mettre à jour le test du menu** : la sous-entrée « CRA » porte `/admin/missions/<id>/cra` ; lancer `pnpm vitest run --project unit src/config/admin-nav-items.test.ts`, FAIL
- [ ] **Step 2 : implémenter** `missionReportsPath`, l'`href` de la sous-entrée « CRA » et la page, qui ne rend que l'en-tête
- [ ] **Step 3 : lancer, constater le succès** : même commande, PASS ; `just typecheck` vert ; sur `just dev`, la sous-entrée « CRA » ouvre la page ; le sélecteur d'un client à deux missions reste sur l'onglet CRA

---

### Task 6 : formulaire d'un CRA

**Files:**
- Create: `src/components/features/admin/missions/cra/ActivityReportFormDialog.tsx`

**Interfaces:**
- Consumes :
  - `createActivityReportAction`, `updateActivityReportAction` (`01`) : elles lisent `recipientIds` (`formData.getAll`) et enregistrent les destinataires ;
  - `proposedPhaseForMonth`, `coversMonth` (`01`), `ACTIVITY_REPORT_TEMPLATE`, `prefillActivityReportContent` (Task 1) ;
  - `MonthField`, `SelectField`, `NumberField` (`decimal`), `OptionalDateField`, `MultiSelectCombobox`, `MarkdownEditorField`, `FormDialog`, `FormDialogForm`, `RecordVersionField`.
- Produces :
  - `ActivityReportFormDialog(props: { opportunityId: OpportunityId; clientName: string; report: ClientMission["activityReports"][number] | null; phases: ClientMission["phases"]; candidates: readonly { id: PersonId; name: string; companyName: string }[]; previousRecipientIds: readonly PersonId[]; periodItems: readonly WorkstreamPeriodItems[]; open: boolean; onOpenChange: (open: boolean) => void; onSaved?: (id: ActivityReportId) => void })`.

- [ ] **Step 1 : écrire le formulaire** d'après `dlgCraForm` :
  - Mois ; Phase (phases qui couvrent le mois, préremplie par `proposedPhaseForMonth`, recalculée au changement de mois, message « Aucune phase ne couvre ce mois » sans candidate) ;
  - Jours travaillés ; Date d'envoi ;
  - Envoyé à (`MultiSelectCombobox` de nom `recipientIds`, prérempli à la création par `previousRecipientIds`) ;
  - Contenu, prérempli de `ACTIVITY_REPORT_TEMPLATE` à la création, avec le bouton « Pré-remplir depuis les chantiers » : il calcule `prefillActivityReportContent(valeur, { month, today, workstreams: periodItems })`, le met dans l'état et incrémente l'`editorKey` de `MarkdownEditorField` (l'éditeur ne relit pas `value` après son montage, une nouvelle clé le remonte sur le texte remplacé) ;
  - titres « Nouveau CRA » et « Modifier le CRA de `<mois>` ».
- [ ] **Step 2 : rendre les erreurs des actions du `01`** sur leurs champs : `month_taken` sur `month`, `phase_outside_month` et `phase_not_in_mission` sur `phaseId`, `recipient_not_candidate` sur `recipientIds` ; `stale` par `STALE_RECORD_TOAST`
- [ ] **Step 3 : vérifier** : `just typecheck` et `just lint` verts (le formulaire est ouvert par la card de la Task 7)

---

### Task 7 : card des CRA, table, suppression et formulaire

**Files:**
- Create: `src/components/features/admin/missions/cra/ActivityReportsCard.tsx`
- Create: `src/components/features/admin/missions/cra/activity-report-columns.tsx`
- Create: `src/components/features/admin/missions/cra/DeleteActivityReportDialog.tsx`
- Modify: `src/app/admin/(protected)/missions/[companyId]/cra/page.tsx`

**Interfaces:**
- Consumes : `CardTable` (`03`), `reportToolRows` (Task 1), `ActivityReportFormDialog` (Task 6), `findRecipientCandidatesForAdmin`, `phasesSpan` (`01`), `findWorkstreamItemsInPeriod` (`02`), `deleteActivityReportAction` (`01`), `buildGuardedAssetUrl`, `formatMonthYear`, `formatDays`, `EditRowButton`, `ConfirmDeleteDialog`
- Produces : `ActivityReportsCard(props: { clientName: string; mission: ClientMission; candidates: readonly { id: PersonId; name: string; companyName: string }[]; periodItems: readonly WorkstreamPeriodItems[] })`. « Nouveau CRA » et Modifier ouvrent `ActivityReportFormDialog`, avec `previousRecipientIds` pris au CRA le plus récent de la mission.

- [ ] **Step 1 : écrire la card** d'après l'onglet CRA de `isMissions` :
  - titre, description avec les relevés attendus quand il y en a, bouton « Nouveau CRA » ;
  - colonnes : Mois, Date d'envoi (ou « Brouillon »), Jours, CRA (lien « PDF » `FileDown` vers la route de la Task 3), Relevés (`reportToolRows`), Actions (`EditRowButton`, `DeleteActivityReportDialog`) ;
  - tri par mois décroissant, état vide.
- [ ] **Step 2 : écrire la suppression** : description « Ses relevés déposés sont supprimés avec lui. »
- [ ] **Step 3 : brancher la page** : elle lit les candidats destinataires et `findWorkstreamItemsInPeriod` sur `phasesSpan` de la mission (à défaut sa période d'opportunité), puis rend la card sous l'en-tête
- [ ] **Step 4 : vérifier** : `just typecheck` et `just lint` verts ; sur `just dev`, scénarios 2, 3, 6 et 7 du spec (création, pré-remplissage relancé, mois pris, « Brouillon » puis date)

---

### Task 8 : détail d'un CRA et relevés

**Files:**
- Create: `src/components/features/admin/missions/cra/activity-report-detail.tsx`
- Create: `src/components/features/admin/missions/cra/ActivityReportDocumentsBlock.tsx`
- Modify: `src/components/features/admin/detail/DetailDialog.tsx`
- Modify: `src/components/features/admin/missions/cra/ActivityReportsCard.tsx`

**Interfaces:**
- Consumes : `useRowDetail` (mode adresse), `markdownSection`, `reportToolRows`, `ActivityReportFormDialog` (Task 6), `depositActivityReportDocumentAction`, `removeActivityReportDocumentAction` (`01`), `DetailSection.meta` (`04`), popover de confirmation de la suppression d'un livrable (`04`)
- Produces :
  - `DetailContent` gagne `linkActions?: readonly DetailLinkAction[]`, avec `interface DetailLinkAction { key: string; label: string; icon: IconComponent; href: string; download?: true }` : rendus en `Button` `outline` `asChild` sur un lien `<a>`, après `actions` et avant « Modifier », sans fermer le détail. `DetailAction` et ses appelants (`runDetailAction`) ne changent pas ;
  - `buildActivityReportDetail(report, context): DetailContent`, dont `onEdit` ferme le détail, ouvre `ActivityReportFormDialog` et rouvre le détail à l'enregistrement (`onSaved`).

- [ ] **Step 1 : écrire le détail** :
  - en-tête « `<client>` · CRA `<mois>` », sous-titre « Brouillon » ou « Envoyé le `<date>` », puis « · `<jours>` jours travaillés » ;
  - blocs CRA (« Envoyé à » en pleine largeur), Relevés (méta « déposés sur attendus »), Contenu ;
  - pied « Fermer », « Exporter le PDF » (`linkActions`, `FileDown`, `download`), « Modifier ».
- [ ] **Step 2 : écrire `ActivityReportDocumentsBlock`** :
  - lignes de `reportToolRows` ;
  - ligne déposée : `Check` `text-success`, puce du fichier, « Remplacer » (sélecteur natif, `accept` image et PDF) et « Retirer » (popover de confirmation) ;
  - ligne manquante : `CircleAlert` `text-warning` et « Déposer » ;
  - `depositActivityReportDocumentAction` avec le seul fichier ; erreurs `file_too_large`, `file_type_not_allowed` et `tool_not_expected` en toast.
- [ ] **Step 3 : brancher le détail dans la card** (`?detail=` à côté de `?mission=`)
- [ ] **Step 4 : vérifier** : `just typecheck` vert ; sur `just dev`, scénarios 4 et 5 du spec (dépôt, 9 Mo refusé, export avec ses pages) ; les vues détail existantes (entreprise, lead) rendent leurs actions à l'identique

---

### Task 9 : gate qualité et état livré

- [ ] **Step 1 : quality gate** : `just lint`, `just typecheck`, `just test`, tout vert
- [ ] **Step 2 : `/verify` de l'état livré**, selon la recette `.claude/skills/verify/SKILL.md` :
  1. Déclarer deux outils sur la fiche d'Acme, en retirer puis retaper un : il garde son id (Review Focus).
  2. Créer le CRA de mars avec ses destinataires, puis pré-remplir son contenu depuis les chantiers.
  3. Déposer une capture et un PDF pour les deux outils.
  4. Exporter le PDF et y retrouver le contenu puis les relevés, avec le pied de page.
  5. Capturer la table, le détail et le formulaire à 1280px et à la largeur minimale, en clair et en sombre.
