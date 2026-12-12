# Suppression et dépôt de logo par les agents, domaine CRM : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** ouvrir `crm_delete` sur les entités du CRM sous les règles de rétention et d'opposition du registre, et permettre le dépôt d'un logo d'entreprise fourni par l'agent.

**Architecture :** les huit suppressions sortent des Server Actions vers `src/server/crm/` en `DomainResult`, avec deux gardes de structure nouvelles (causes nommées d'une entreprise liée, entreprise du propriétaire). Les entités MCP ouvrent `crm_delete` par le socle du sub-project 08, leurs refus propres aux agents passant par `current`. Le lead gagne le filtre `retentionOver`, l'entreprise la cible de dépôt `logo`.

**Tech Stack :** Next.js 16.4, Prisma 7, Zod 4, `@modelcontextprotocol/server` 2.4.0, `sharp` 0.35.6, Vitest 5.

**Spec :** `docs/superpowers/specs/outils-de-l-app-pour-les-agents/09-suppression-et-depot-crm-design.md`

## Global Constraints

- Prérequis du plan 08 (blocs Interfaces de `08-suppression-et-depot-portfolio.md`) : `deleteSchemaOf`, `deleteRecord` (avec `current` → `{ label, refusal } | null`), `CascadeItem`, `writeTexts(...).delete`, `DomainToolTexts.delete`, `DomainUploads`, `uploadsOf`, `StoredUpload`, `discardOrphanAssets`, `resolveBucket`, route `PUT /api/mcp/uploads/[ticket]` (`file_rejected` → `422`)
- `crm_delete` couvre `company`, `lead`, `contact`, `opportunity`, `interview`, `prospecting-action`, `signal`, `weekly-review` ; jamais `sourcing-candidate`
- Libellés : ceux de `crm_search` (nom de la personne, `OPTED_OUT_HIT_LABEL` pour une personne opposée, `company.name`, titre de l'opportunité, de l'entretien et de l'action, `SIGNAL_TYPE_LABELS[type]`, `weekLabel(closingFriday)`)
- Refus propres aux agents, tant que `isRetentionOver` est faux pour un lead : personne opposée, `PERDU`, `HORS_ICP`, actions de prospection, entretiens où la personne est correspondante, opportunités apportées ; le message donne `retentionEndOf` au format `YYYY-MM-DD`
- Autres refus d'agent : contact correspondant d'un entretien ou apporteur ; entreprise avec personnes ; opportunité `ACCEPTEE`, `REFUSEE`, `DECLINEE`, `ABANDONNEE` ou avec entretien ; entretien `FAIT` ou à correspondant opposé ; action d'une personne opposée
- Gardes de structure (admin compris) : `company_in_use` avec ses causes, `company_is_owner` (type `MA_SOCIETE`), verrou d'opposition d'un lead (`assertOptOutOver`), règles actuelles de cascade
- Contrat `portfolio_*` gelé : `git diff --exit-code src/server/mcp/portfolio/tools-list.snapshot.json` à chaque gate
- Messages des outils en anglais ; libellés de l'admin en français (ADR-021) ; aucun nom ni email dans les logs
- Données de test fictives : « Acme », « Jane Doe », `example.com`
- Commandes : `just test-unit`, `just test-integration` aux étapes ; `just lint`, `just typecheck`, `just test`, `just build` au gate final ; aucun commit intermédiaire

## Review Focus

- **Lead échu qui reste contact** : seul le rôle lead part, la personne et ses actions restent. Test en Task 2
- **Conservation qui échoit entre la liste et la suppression** : `crm_delete` recalcule au moment de l'appel. Test en Task 4 (horloge simulée)
- **Filtre `retentionOver` combiné à `status` et paginé** : la pagination s'applique après le filtre, `total` compte les échus filtrés. Test en Task 4
- **Entreprise liée seulement par un projet archivé** : refusée par la garde de structure, la cause nommée. Test en Task 1
- **Logo trop petit** : `422` avec la raison, ticket consommé, aucun objet écrit. Test en Task 5

---

### Task 1 : suppression d'une entreprise et logo dans le domaine

**Files :**
- Modify : `src/server/crm/companies.ts`, `src/server/queries/companies.ts`, `src/server/actions/companies.ts`, `src/server/actions/companies.types.ts`, `src/components/features/admin/companies/DeleteCompanyDialog.tsx`
- Test : `src/server/crm/companies.integration.test.ts`, `src/server/actions/companies.test.ts`

**Interfaces :**
- Consumes : `discardOrphanAssets` (plan 08, Task 2)
- Produces :
  - `interface CompanyDeletionFacts { label: string; isOwner: boolean; persons: { id: string; name: string }[]; opportunities: { id: string; title: string; role: "client" | "intermediary" }[]; projects: { id: string; slug: string; titleFr: string }[] }` et `findCompanyDeletionFacts(id: CompanyId): Promise<CompanyDeletionFacts | null>` dans `src/server/queries/companies.ts`, seule lecture des causes, partagée par `deleteCompany` et par le `current` de l'entité MCP (Task 4)
  - `type CompanyDeleteError = { code: "not_found" } | { code: "company_is_owner" } | { code: "company_in_use"; opportunities: { id: string; title: string; role: "client" | "intermediary" }[]; projects: { id: string; slug: string; titleFr: string }[] }`
  - `interface CompanyDeleted { id: string; name: string; legalEntityRemoved: boolean; signalIds: string[]; jobRunIds: string[]; removedFiles: string[] }`
  - `deleteCompany(id: CompanyId): Promise<DomainResult<CompanyDeleted, CompanyDeleteError>>`
  - `setCompanyLogo(id: CompanyId, key: string): Promise<DomainResult<{ id: string; slug: string; removedFiles: string[] }, { code: "not_found" }>>`
  - `CompanyDeleteState` : variante `{ ok: false; message: "company_in_use"; opportunities; projects }` et message `company_is_owner`

- [ ] **Step 1 : tests d'intégration**
  - `it("refuses a company still referenced and names each cause")` : Acme cliente d'une opportunité et d'un projet `ARCHIVED` ; `error` égale `{ code: "company_in_use", opportunities: [{ id, title, role: "client" }], projects: [{ id, slug, titleFr }] }`
  - `it("refuses the owner company")` : type `MA_SOCIETE` → `company_is_owner`
  - `it("deletes a free company with its signals, job runs and legal entity")` : rend leurs identifiants, `legalEntityRemoved: true`, adresse supprimée ; une entité légale d'éditeur reste
  - `it("deletes the orphan logo after the commit")` (`vi.mock("@/lib/r2")`) : `DeleteObjectCommand` envoyé par `adminR2` avec `Bucket: R2_ADMIN_BUCKET`
  - `it("replaces the logo and removes the previous orphan one")` pour `setCompanyLogo`, même assertion de bucket
- [ ] **Step 2 : `just test-integration`** → FAIL
- [ ] **Step 3 : implémenter** : `findCompanyDeletionFacts` lue avant la transaction (refus sans écrire, les personnes n'entrant pas dans `company_in_use`), transaction reprise de l'action (entité légale hors éditeur et sous-traitant), puis `discardOrphanAssets([logoFilename])` ; un P2003 concurrent relit les causes ; `setCompanyLogo` met `logoFilename` puis nettoie l'ancien
- [ ] **Step 4 : adapter l'action et le dialogue** : idempotence gardée ; `company_in_use` affiche les opportunités et projets ; `company_is_owner` affiche « Ta propre entreprise ne se supprime pas. » ; test unitaire de l'action, domaine simulé
- [ ] **Step 5 : `just test-unit` et `just test-integration`** → PASS

### Task 2 : suppression d'un lead et d'un contact, faits de suppression

**Files :**
- Modify : `src/server/crm/leads.ts`, `src/server/crm/contacts.ts`, `src/server/queries/leads.ts`, `src/server/queries/contacts.ts`, `src/server/actions/leads.ts`, `src/server/actions/contacts.ts`
- Test : `src/server/crm/leads.integration.test.ts`, `src/server/crm/contacts.integration.test.ts`, `src/server/actions/leads.test.ts`, `src/server/actions/contacts.test.ts`

**Interfaces :**
- Produces :
  - `interface PersonRoleDeleted { personId: PersonId; personRemoved: boolean; signalIds: string[]; actionIds: string[]; interviewIds: string[] }` (`actionIds` et `interviewIds` : actions supprimées et entretiens retirés de leurs correspondants quand la personne part)
  - `deleteLead(personId: PersonId): Promise<DomainResult<PersonRoleDeleted, { code: "not_found" } | { code: "opted_out_locked"; until: Date }>>`
  - `deleteContact(personId: PersonId): Promise<DomainResult<PersonRoleDeleted, { code: "not_found" }>>`
  - `interface LeadDeletionFacts { label: string; optedOut: boolean; status: LeadStatus; retentionEnd: Date; retentionOver: boolean; actionCount: number; interviewCount: number; referredCount: number }` et `findLeadDeletionFacts(personId: PersonId, now: Date): Promise<LeadDeletionFacts | null>` dans `src/server/queries/leads.ts` (ligne `AdminLead`, `retentionEndOf`, `isRetentionOver`, libellé `OPTED_OUT_HIT_LABEL` pour une personne opposée)
  - `findRetentionOverLeadIds(now: Date): Promise<PersonId[]>` dans `src/server/queries/leads.ts` (`findAllLeadsForAdmin` puis `isRetentionOver`)
  - `interface ContactDeletionFacts { label: string; interviewCount: number; referredCount: number }` et `findContactDeletionFacts(personId: PersonId): Promise<ContactDeletionFacts | null>` dans `src/server/queries/contacts.ts`
  - `OPTED_OUT_HIT_LABEL` exporté de `src/server/mcp/crm/person-search.ts`
- [ ] **Step 1 : tests d'intégration**
  - `deleteLead` : verrou d'une personne opposée depuis un an (`opted_out_locked` avec `until`) ; suppression d'un lead sans autre rôle rend `personRemoved: true` et les identifiants de ses signaux et actions ; un lead qui reste contact rend `personRemoved: false`, actions conservées
  - `deleteContact` : personne supprimée sans autre rôle, gardée si lead
  - `findLeadDeletionFacts` : lead dont le dernier contact date de plus de 3 ans → `retentionOver: true` ; lead opposé → `label` égal à `OPTED_OUT_HIT_LABEL`, `retentionEnd` à 3 ans de `optedOutAt`
  - `findRetentionOverLeadIds` : rend l'échu, pas le lead récent
- [ ] **Step 2 : `just test-integration`** → FAIL
- [ ] **Step 3 : implémenter** : transactions reprises des actions (`lockPerson` en premier ordre, `assertOptOutOver`, `deletePersonIfRoleless`), identifiants de la cascade lus avant la suppression ; `PersonLockedError` traduit en `opted_out_locked`
- [ ] **Step 4 : adapter les actions** (messages `lead_opted_out_locked` et idempotence gardés) et leurs tests unitaires
- [ ] **Step 5 : `just test-unit` et `just test-integration`** → PASS

### Task 3 : suppressions des opportunités, entretiens, actions, signaux et revues

**Files :**
- Modify : `src/server/crm/{opportunities,interviews,prospecting-actions,signals,weekly-reviews}.ts`, `src/server/actions/{opportunities,interviews,prospecting-actions,signals,weekly-reviews}.ts`
- Test : `src/server/crm/{opportunities,interviews,prospecting-actions,signals,weekly-reviews}.integration.test.ts`, `src/server/actions/{opportunities,interviews,prospecting-actions,signals,weekly-reviews}.test.ts`

**Interfaces :**
- Produces (chacune rend `{ code: "not_found" }` sur un identifiant inconnu) :
  - `deleteOpportunity(id: OpportunityId): Promise<DomainResult<{ id: string; title: string; interviewIds: string[] }, { code: "not_found" }>>` (entretiens emportés, règle actuelle de l'admin)
  - `deleteInterview(id: InterviewId): Promise<DomainResult<{ id: string }, { code: "not_found" }>>`
  - `deleteProspectingAction(id: ProspectingActionId): Promise<DomainResult<{ id: string }, { code: "not_found" }>>`
  - `deleteSignal(id: SignalId): Promise<DomainResult<{ id: string }, { code: "not_found" }>>`
  - `deleteWeeklyReview(id: WeeklyReviewId): Promise<DomainResult<{ id: string }, { code: "not_found" }>>`
  - chaque fonction prend en dernier paramètre l'invalidateur `(tag: string) => void` quand son cache actuel passe par un tag
- [ ] **Step 1 : tests d'intégration** : pour chaque fonction, suppression d'une ligne fictive puis `not_found` au second appel ; `deleteOpportunity` rend les identifiants des entretiens emportés
- [ ] **Step 2 : `just test-integration`** → FAIL
- [ ] **Step 3 : implémenter les cinq fonctions** à partir des `destroy` des actions, caches actuels gardés
- [ ] **Step 4 : adapter les cinq actions** et leurs tests unitaires (domaine simulé, idempotence)
- [ ] **Step 5 : `just test-unit` et `just test-integration`** → PASS

### Task 4 : `crm_delete` et filtre des leads échus

**Files :**
- Modify : `src/server/mcp/crm/domain.ts`, `src/server/mcp/crm/person-write-tool.ts`, `src/server/mcp/crm/entities/{company,lead,contact,opportunity,interview,prospecting-action,signal,weekly-review}.ts`, `src/server/mcp/crm/tools-list.snapshot.json`
- Test : `src/server/mcp/crm/tools.integration.test.ts`

**Interfaces :**
- Consumes : Tasks 1 à 3 ; `deleteSchemaOf`, `deleteRecord`, `CascadeItem` (plan 08, Task 3)
- Produces : `personWrites(role)` rend aussi `delete: WriteTexts` ; filtre `retentionOver: z.literal(true).optional()` du lead, résolu par `findRetentionOverLeadIds(now)` ajouté au `where` en `person: { id: { in } }`

- [ ] **Step 1 : tests d'intégration** (`setupMcpSession("crm")`, horloge par `vi.setSystemTime` pour la conservation)
  - `tools/list` : `crm_delete` avec l'enum des huit entités, sans `sourcing-candidate` (snapshot)
  - scénario 1 : lead `PERDU` contacté il y a un an → refus contenant la date de fin `YYYY-MM-DD`
  - scénario 2 : `crm_query` avec `retentionOver: true` rend le lead échu ; `crm_delete` réussit, `cascade` contient `{ entity: "person" }`, `{ entity: "signal" }` et `{ entity: "prospecting-action" }`
  - conservation qui échoit : refus avant l'échéance, succès une fois l'horloge avancée au-delà, sans nouvelle liste
  - filtre combiné à `status` avec `limit: 1` : `total` compte les échus du statut, la page en rend un
  - scénario 3 : personne opposée depuis un an → refus avec la fin des 3 ans ; horloge à 3 ans et un jour → suppression avec `label: OPTED_OUT_HIT_LABEL`
  - scénario 4 : lead `NOUVEAU` sans trace supprimé
  - scénario 5 : Acme avec deux personnes, une opportunité et un projet → refus qui liste les personnes (`crm_update` de leur `companyId`), l'opportunité (`crm_update` de `clientId`) et le projet (`portfolio_update` de son `companyId`)
  - scénario 6 : `MA_SOCIETE` → refus
  - scénario 7 : opportunité `REFUSEE` refusée, `PROPOSEE` supprimée, entretien `FAIT` refusé
  - scénario 8 : action d'une personne opposée refusée, message qui renvoie à l'effacement des échanges de l'admin
  - scénario 9 : signal et revue supprimés, `revalidatePath` ou `revalidateTag` de leurs listes appelés
  - libellé faux et identifiant inconnu sur `lead` et sur `signal`
- [ ] **Step 2 : `just test-integration`** → FAIL
- [ ] **Step 3 : implémenter** les huit entités : `current` à partir des faits (Task 2 pour lead et contact ; `findCompanyDeletionFacts` pour l'entreprise, dont le refus liste personnes, opportunités et projets ensemble dès qu'une cause existe, `isOwner` donnant le refus du propriétaire ; pour les cinq autres, une sélection dédiée ajoutée à la query existante de l'entité dans `src/server/queries/`), refus en anglais avec la consigne de remplacement, `run` vers la fonction de domaine, `cascade` tirée de sa valeur ; texte `delete` du domaine (appeler `crm_search` d'abord, libellé exact, une Proposition qui nomme la fiche ; un lead échu ne se purge qu'après la relance que demande le registre, restée sans réponse positive)
- [ ] **Step 4 : `just test-integration`** → PASS ; snapshot portfolio inchangé

### Task 5 : `crm_upload` du logo

**Files :**
- Create : `src/server/mcp/crm/uploads.ts`
- Modify : `src/server/mcp/crm/domain.ts`, `src/server/mcp/upload/registry.ts` (entrée `crm`), `src/server/company-logo/fetch-company-logo.ts` (export de `storeCompanyLogo` si absent), `src/server/mcp/crm/tools-list.snapshot.json`
- Test : `src/server/mcp/crm/tools.integration.test.ts`, `src/app/api/mcp/uploads/[ticket]/route.integration.test.ts`

**Interfaces :**
- Consumes : `DomainUploads`, `uploadsOf` (plan 08, Task 6), `setCompanyLogo` (Task 1), `normalizeIcon`, `storeCompanyLogo`
- Produces : `crmUploads: DomainUploads` : slot `logo` de `company` (`image/png`, `image/jpeg`, `image/webp`), aucun `files` ; `store` normalise par `normalizeIcon` (échec → `{ code: "file_rejected", reason }` avec le code de l'échec), écrit par `storeCompanyLogo(slug, png)`, puis `setCompanyLogo` ; `path: null` (la route publique ne sert le logo que d'une entreprise à projet publié)

- [ ] **Step 1 : tests**
  - outil : `crm_upload` dans `tools/list` (snapshot) ; refus sans ticket d'un slot inconnu, d'une entreprise absente et de `application/pdf`
  - route : scénario 10, PNG valide → `logo-<hash>.png` dans `freelance/crm/entreprises/acme/`, `logoFilename` posé, ancien logo supprimé, `invalidateCompanyCaches` appelé avec `revalidateTagMax` ; JPEG converti en PNG ; image de 16 px → `422` dont `reason` vaut `icon_too_small`, aucun objet écrit, second PUT `404`
- [ ] **Step 2 : `just test-integration`** → FAIL
- [ ] **Step 3 : implémenter `crmUploads`**, l'ajouter au registre `uploadsOf` et à `crmDomain` (texte `upload`)
- [ ] **Step 4 : `just test-integration`** → PASS

### Task 6 : docs, recette et gate

**Files :**
- Modify : `docs/PRODUCTION.md` (§ RGPD : fiche opposée et fin de conservation supprimables par un agent sur Proposition acceptée, après la relance que demande le registre ; filtre `retentionOver` ; refus pendant la conservation), `.claude/skills/verify/SKILL.md` (flux `crm_delete` d'un lead échu fictif et `crm_upload` d'un logo)

- [ ] **Step 1 : PRODUCTION** via `Skill[production-doc]`, aux lignes Opposition et Fin de conservation
- [ ] **Step 2 : recette** écrite directement (exception de la recette `verify`)
- [ ] **Step 3 : gate** : `just lint`, `just typecheck`, `just test`, `just build` → verts ; `git diff --exit-code src/server/mcp/portfolio/tools-list.snapshot.json`
