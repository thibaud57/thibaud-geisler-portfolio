---
feature: "Feature 4 : Agents internes"
subproject: "jobs-ecrans"
goal: "Brancher sur leurs écrans les jobs de pré-remplissage d'entité légale, de qualification, d'ajout de lead, de revues et de sourcing, avec la vue Sourcing qui trie les candidats."
status: "implemented"
complexity: "XL"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["01-ouvertures-outils-crm-design.md", "03-bascule-toolkit-commandes-design.md", "05-jobs-fil-de-run-design.md"]
date: "2026-11-27"
---

# Écrans des jobs

## Scope

Étend le socle du `05` aux six autres jobs : bouton de job en card et en en-tête, « Pré-remplir » de l'entité légale, « Qualifier » d'un lead (card, pied du détail, colonne et ligne Run), modale « Nouveau lead » avec « Rechercher et créer », « Revue du jour », « Préparer avec l'agent », et la vue Sourcing (table, détail, sélection, « Lancer un sourcing », « Écarter », « Garder la sélection »), avec le garde-fou qui empêche un enregistrement de formulaire d'écraser l'écriture d'un agent. Exclut l'assistant et la page Conversations (`07-assistant-interne-design.md`), le focus d'un sourcing et toute saisie de critères de sourcing.

### État livré

À la fin de ce sub-project, on peut : lancer depuis son écran chacun des cinq boutons (Pré-remplir, Qualifier, Rechercher et créer, Revue du jour, Préparer avec l'agent) et suivre son run ; « Lancer un sourcing » remplit la vue Sourcing, garder deux candidats lance deux ajouts de lead suivis dans la vue jusqu'à leur fin, en écarter un le retire.

## Dependencies

- `01-ouvertures-outils-crm-design.md` (statut: draft) : modèle `SourcingCandidate` et son tri, card Qualification, refus de l'entité légale sur la société du propriétaire
- `03-bascule-toolkit-commandes-design.md` (statut: draft) : commandes des six jobs, ajout de lead depuis un candidat gardé
- `05-jobs-fil-de-run-design.md` (statut: draft) : `CrmJobRun`, actions de job, fil, `JobBadge`, `StopRunDialog`, `DetailDialog.actions`, primitives de chat

## Références de design

- **Maquette** : `compLegalAction` (card Entité légale de `isCompanyForm`), `leadQualifAction` (card Qualification de `isLeadForm`), `leadJobActions` et bloc Qualification de `leadDetail` (ligne Run), `dlgAddLead`, `addLeadSearch`, `isLeads` (colonne `run`), vue `atrier` (`CAND_COLUMNS` dont `run`, `candSel`, `candBusy`, `candRows`, `candDetail`, `keepCands`, `dropCands`, actions d'en-tête), `isActions` (« Revue du jour »), `isRevue` (« Préparer avec l'agent »), `jobButton`, `jobBadge`, `launchJob`, `JOB_LABELS`, `JOB_ICONS`, `jobThreadPanel` (corps par job), données `data.jobs` (`leads`, `legal`, `page`, `candidates`, `adds`) et `data.candidates`
- **Design system** : `Button`, `Badge`, `FormCard`, `DataTable`, `Checkbox`, `TitleCell`, `EmptyState`, `DetailDialog`, `Dialog`, `Input`, `Label`, `AlertDialog`, `Tooltip`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`

## Files touched

- **À modifier** : `prisma/schema.prisma` (`CrmJobRun.candidateId`, relation `SourcingCandidate.jobRuns`)
- **À créer** : `prisma/migrations/<horodatage>_crm_job_runs_candidate/migration.sql`
- **À modifier** : `src/server/crm/job-runs.ts`, `src/server/crm/job-runs.integration.test.ts` (cible candidat, dernier run d'une cible tous jobs confondus, lead rattaché à un ajout)
- **À modifier** : `src/server/actions/agent-jobs.ts`, `agent-jobs.types.ts`, `agent-jobs.test.ts` (lancement des six jobs, garder et écarter des candidats)
- **À modifier** : `src/testing/agent-os.ts` (fabrique `runOut` partagée), `src/testing/prisma.ts` (`personIdOf`)
- **À créer** : `src/testing/agent-jobs.ts` (fabriques des runs et candidats de la vue)
- **À modifier** : `src/server/queries/job-runs.ts`, `src/server/queries/job-runs.test.ts` (derniers runs des leads, des entreprises tous jobs confondus, des pages, des candidats gardés)
- **À modifier** : `src/server/queries/sourcing-candidates.ts` (lecture de la vue), `src/lib/crm/sourcing-candidates.ts` (libellés des candidats)
- **À créer** : `src/lib/agent-jobs/jobs.ts`, `src/lib/agent-jobs/jobs.test.ts` (libellé, icône et origine de chaque job)
- **À créer** : `src/lib/agent-jobs/sourcing-view.ts`, `src/lib/agent-jobs/sourcing-view.test.ts` (candidats montrés, case, nom et société d'une relance)
- **À créer** : `src/lib/schemas/agent-jobs.ts`, `src/lib/schemas/agent-jobs.test.ts` (texte d'un job, formulaire d'ajout de lead)
- **À créer** : `src/components/features/admin/agents/JobButton.tsx`, `PageJobButton.tsx`
- **À modifier** : `src/components/features/admin/agents/JobBadge.tsx`, `JobThread.tsx` (libellé et icône du job lancé)
- **À modifier** : `src/components/features/admin/companies/LegalEntityCard.tsx`, `CompanyForm.tsx`, `company-detail.tsx`, `CompaniesTable.tsx`, `CompaniesViewPage.tsx` (« Pré-remplir », run de l'entreprise tous jobs confondus, version de la fiche)
- **À modifier** : `src/components/features/admin/leads/QualificationCard.tsx`, `LeadForm.tsx`, `lead-detail.tsx`, `LeadsTable.tsx`, `lead-table-widths.ts`, `LeadsViewPage.tsx` (« Qualifier », colonne et ligne Run, « Arrêter le run », « Nouveau lead », version de la fiche)
- **À créer** : `src/components/features/admin/leads/AddLeadDialog.tsx`
- **À créer** : `src/components/features/admin/sourcing/SourcingViewPage.tsx`, `SourcingTable.tsx`, `SourcingActions.tsx`, `SourcingSelection.tsx`, `sourcing-detail.tsx`, `sourcing-table-widths.ts`
- **À créer** : `src/app/admin/(protected)/leads/sourcing/page.tsx`
- **À modifier** : `src/lib/admin/routes.ts` (`ADMIN_SOURCING_PATH`)
- **À modifier** : `src/lib/crm/leads.ts` (`LEAD_FIELD_LABELS.run`), `src/config/admin-nav-items.ts` (entrée Sourcing)
- **À modifier** : `src/components/features/admin/prospecting-actions/ActionsViewPage.tsx` (« Revue du jour »)
- **À modifier** : `src/components/features/admin/weekly-reviews/ReviewsViewPage.tsx` (« Préparer avec l'agent »)
- **À créer** : `src/lib/crm/record-version.ts`, `src/lib/schemas/record-version.ts` (version de la fiche)
- **À modifier** : `src/server/crm/companies.ts`, `src/server/crm/leads.ts`, `src/server/actions/companies.ts`, `companies.types.ts`, `src/server/actions/leads.ts`, `leads.types.ts` et leurs tests, `src/server/queries/companies.ts`, `src/server/queries/leads.ts`, `src/lib/admin/toasts.ts`, `src/app/admin/(protected)/entreprises/[id]/page.tsx`, `src/app/admin/(protected)/leads/[id]/page.tsx` (version lue et vérifiée, refus `stale`, faits de lancement d'une fiche)
- **À modifier** : `docs/PRODUCTION.md` (journal des lancements de job et des candidats gardés)
- **À modifier** : `.claude/skills/verify/SKILL.md` (boutons de job, vue Sourcing)

## Architecture approach

- **Un run actif par fiche** : le dernier run d'une cible, tous jobs confondus, empêche d'en lancer un autre (une entreprise : enrichissement ou entité légale ; un lead : qualification ou ajout), `agent-os` n'en vérifiant aucun ; un job de page (sourcing, revues) a son propre dernier run. La colonne et la ligne Run d'une entreprise ou d'un lead montrent son dernier run, tous jobs confondus, et le pied de sa vue détail montre « Arrêter le run » pour ce run quand il est actif, quel qu'en soit le job ; l'état d'un bouton suit le dernier run de son job : le bouton d'un autre job reste au repos et son lancement est refusé par un toast qui nomme le job en cours
- **Bouton de job** (`JobButton`, `docs/DESIGN.md` § Mapping, Bouton de job ; maquette `jobButton`) : `outline`, `sm` dans une card ; au repos il lance, pendant un run il porte le glyphe coloré de l'état et « · <état> » et ouvre le fil ; clé d'idempotence tirée à chaque clic, toast « <job> lancé » puis ouverture du fil, comme au `05`. Libellés et icônes des sept jobs dans `jobs.ts` (maquette `JOB_LABELS`, `JOB_ICONS`), repris par `JobBadge` et l'en-tête du fil
- **Lancement** (Server Actions de `agent-jobs.ts`, `.claude/rules/nextjs/server-actions-security.md`) : `getCurrentUser()` en tête, requête au contrat d'`agent-os` (`prefill_legal_entity` `company_id`, `qualify_lead` `lead_id`, `add_lead` `company` et `name` absent quand il manque, `source_leads` sans `focus`, `daily_review`, `weekly_review` `friday`), `CrmJobRun` écrit après la création du run, `revalidatePath` de l'écran ; erreurs (quota, conflit, service injoignable) rendues comme au `05`
- **Pré-remplir** (card Entité légale, `FormCard` `action`, édition seulement) : absent sur la société du propriétaire, dont les outils refusent l'entité légale ; le lancement refuse aussi cette entreprise
- **Qualifier** : bouton `sm` de la card Qualification (édition) et action « Qualifier » du pied de la vue détail ; pendant un run, « Arrêter le run » `destructive` prend la place de « Qualifier » dans le pied (`StopRunDialog`), comme pour « Enrichir » ; un lead en opposition n'a aucune action. Ligne Run dans le bloc Qualification du détail, colonne Run de 120 px entre Statut et Intérêt dans toutes les vues des leads, ni tri ni facette
- **Nouveau lead** (`AddLeadDialog`, maquette `dlgAddLead`) : remplace le lien « Nouveau lead » de toutes les vues des leads ; Nom facultatif, Société requise, chacun au format d'un texte de job (`src/lib/schemas/agent-jobs.ts` : une ligne, 200 caractères au plus, sans guillemet double, espaces de bord retirés, un nom vide devient absent) ; « Annuler », « Créer vide » (formulaire `/admin/leads/nouveau`, sans report des valeurs), « Rechercher et créer » (`default`) qui lance `add_lead` sans cible, ferme la modale et ouvre le fil : le lead n'existe qu'une fois la proposition acceptée
- **Ajout rattaché au lead** : au chargement des vues des leads et de la vue Sourcing, la page appelle une fonction du domaine qui relit les runs `ADD_LEAD` sans personne de moins de 30 jours ; un run terminé dont les entités portent un lead créé reçoit la personne de ce lead (`personId`, écrite une fois) et devient le dernier run du lead s'il est le plus récent. Un ajout lancé hors de l'admin (poste, assistant) n'a pas de `CrmJobRun` et ne s'affiche pas
- **Vue Sourcing** (`/admin/leads/sourcing`, sous-entrée de Leads avant « Tous » ; rangée selon `.claude/rules/shadcn-ui/admin.md` : une vue d'une autre entité rattachée à la section est une sous-route à part, avant la vue complète) :
  - lignes : les candidats `A_TRIER`, et les candidats `GARDE` dont le dernier ajout est actif, en échec ou interrompu (`sourcing-view.ts`, fonction pure) ; un ajout terminé ou purgé par `agent-os` sort le candidat de la vue. Seuls les ajouts de moins de 30 jours sont relus, un plus ancien comptant comme purgé ; `agent-os` injoignable, un candidat gardé à l'ajout récent reste montré, sans badge ni case
  - table (`DataTable`, maquette `CAND_COLUMNS`) : case de sélection de 48 px sans en-tête (`Checkbox`, absente tant que l'ajout du candidat tourne), Candidat (`TitleCell` société et intitulé), Run, Pertinence, Famille, Fraîcheur, Localité, Contact, Repéré le ; recherche sur la société et l'intitulé ; tri initial par pertinence puis date ; état vide de la maquette
  - sélection tenue hors de la table (`SourcingSelection`, contexte client partagé avec l'en-tête) : elle survit à la recherche, au tri et à la pagination, ne garde que les lignes présentes, se vide après une action
  - en-tête : `JobButton` « Lancer un sourcing », « Écarter » `outline`, « Garder la sélection (N) » `default`, les deux derniers désactivés sans sélection
  - détail en lecture seule (`DetailDialog`, maquette `candDetail`, ligne Run dans le bloc Candidat)
- **Garder** (`keepCandidates`) : par candidat, un `add_lead` avec sa société et son contact, lancé avant le tri vers `GARDE`, qui efface le contact (`01`), puis `CrmJobRun` à cible candidat ; un candidat déjà gardé dont l'ajout a échoué ou a été interrompu relance l'ajout avec le nom et la société lus dans la requête de ce run. Un lancement refusé (quota, service, texte que le contrat refuse) laisse le candidat tel quel et sélectionné ; le toast compte les ajouts lancés et nomme la cause des autres. Clé d'idempotence : SHA-256 hexadécimal (64 caractères, motif du contrat) de la clé du clic et de l'identifiant du candidat
- **Écarter** (`dropCandidates`) : tri vers `ECARTE` des candidats sélectionnés, sans confirmation ; un candidat gardé dont l'ajout a échoué s'écarte aussi (amendement du `01`)
- **Revue du jour** : `JobButton` à gauche de « Nouvelle action » dans l'en-tête de toutes les vues des actions de prospection. **Préparer avec l'agent** : à gauche de « Clôturer la semaine » dans toutes les vues des revues, icône `sparkles`, avec le vendredi de `defaultClosingFriday` (`src/lib/crm/weekly-reviews.ts`) pour que la règle reste dans l'app
- **Version de la fiche** : les formulaires entreprise et lead portent la version lue à l'ouverture, le plus récent des horodatages de mise à jour des parties que le formulaire écrit (entreprise, entité légale et siège ; personne et lead) ; l'enregistrement refuse une version différente de la version courante (`stale`, message « La fiche a changé depuis son ouverture : rechargez la page »), pour qu'un formulaire ouvert n'écrase pas l'écriture d'un agent. Le formulaire est clé sur cette version : le `router.refresh()` du fil le recharge sur les valeurs écrites
- **Journal** (`.claude/rules/pino/usage.md`) : `agent_job:launched` avec le job et sa cible, `agent_job:candidates_kept` et `agent_job:candidates_dropped` avec les comptes, jamais un nom ni une société
- **Rules** : `.claude/rules/prisma/data-modeling.md`, `.claude/rules/prisma/schema-migrations.md`, `.claude/rules/nextjs/server-actions.md`, `.claude/rules/nextjs/server-actions-security.md`, `.claude/rules/nextjs/data-fetching.md`, `.claude/rules/nextjs/server-client-components.md`, `.claude/rules/nextjs/rendering-caching.md`, `.claude/rules/react/components.md`, `.claude/rules/react/hooks.md`, `.claude/rules/shadcn-ui/admin.md`, `.claude/rules/shadcn-ui/admin-textes.md`, `.claude/rules/shadcn-ui/components.md`, `.claude/rules/tailwind/conventions.md`, `.claude/rules/design/claude-design.md`, `.claude/rules/zod/schemas.md`, `.claude/rules/typescript/conventions.md`, `.claude/rules/pino/usage.md`, `.claude/rules/vitest/setup.md`, `.claude/rules/vitest/mocks-assertions.md`

## Acceptance criteria

### Scénario 1 : pré-remplir
**GIVEN** le formulaire de l'entreprise cliente Acme
**WHEN** le propriétaire clique « Pré-remplir »
**THEN** un run `prefill_legal_entity` est créé, le fil s'ouvre et le bouton porte l'état du run
**AND** le formulaire de la société du propriétaire n'a pas de bouton « Pré-remplir »

### Scénario 2 : qualifier
**GIVEN** le lead Jane Doe sans run
**WHEN** le propriétaire clique « Qualifier » dans le pied de sa vue détail
**THEN** un run `qualify_lead` est créé, la colonne Run de Jane Doe montre son état
**AND** pendant le run, le pied montre « Arrêter le run » et un second lancement est refusé

### Scénario 3 : rechercher et créer
**GIVEN** la modale « Nouveau lead » avec Nom « Jane Doe » et Société « Acme »
**WHEN** le propriétaire clique « Rechercher et créer »
**THEN** un run `add_lead` part avec ce nom et cette société, la modale se ferme, le fil s'ouvre
**AND** une société vide ou un guillemet double est refusé sous son champ, sans appel à `agent-os`

### Scénario 4 : sourcing
**GIVEN** la vue Sourcing vide
**WHEN** le propriétaire clique « Lancer un sourcing » et que le run dépose trois candidats
**THEN** à la fin du run, la vue montre les trois candidats à trier

### Scénario 5 : garder deux candidats
**GIVEN** deux candidats à trier, dont un sans contact
**WHEN** le propriétaire les sélectionne puis clique « Garder la sélection (2) »
**THEN** deux runs `add_lead` partent (le premier avec le contact, le second sans nom), les candidats passent `GARDE`, sans contact
**AND** ils restent dans la vue, sans case, avec le badge de leur run, jusqu'à la fin de leur ajout

### Scénario 6 : ajout en échec relancé
**GIVEN** un candidat gardé dont l'ajout a échoué sur le quota
**WHEN** le propriétaire le sélectionne puis clique « Garder la sélection (1) »
**THEN** un nouvel ajout part avec le nom et la société du run échoué

### Scénario 7 : écarter
**GIVEN** un candidat à trier
**WHEN** le propriétaire le sélectionne puis clique « Écarter »
**THEN** il passe `ECARTE`, sans contact, et quitte la vue

### Scénario 8 : revues
**GIVEN** l'écran des revues hebdo le samedi 28 novembre 2026
**WHEN** le propriétaire clique « Préparer avec l'agent »
**THEN** un run `weekly_review` part avec le vendredi 27 novembre 2026, celui que propose « Clôturer la semaine »
**AND** « Revue du jour » de l'écran des actions lance un run `daily_review`

### Scénario 9 : formulaire dépassé
**GIVEN** le formulaire d'Acme ouvert, puis l'entité légale écrite par un agent
**WHEN** le propriétaire enregistre le formulaire sans l'avoir rechargé
**THEN** l'enregistrement est refusé avec le message de version dépassée et l'entité légale de l'agent reste

## Tests à écrire

### Unit
- `src/lib/schemas/agent-jobs.test.ts` :
  - société requise, nom facultatif (vide devenu absent), espaces de bord retirés
  - refus d'un saut de ligne, d'un guillemet double, de plus de 200 caractères
- `src/lib/agent-jobs/sourcing-view.test.ts` :
  - candidat à trier montré avec sa case ; gardé à l'ajout actif montré sans case ; gardé à l'ajout en échec ou interrompu montré avec sa case ; gardé à l'ajout terminé, purgé ou absent caché
  - nom et société d'une relance tirés de la requête du run échoué, nom absent conservé
- `src/lib/agent-jobs/jobs.test.ts` :
  - origine et cible du « Lancé depuis » de chaque job
- `src/server/actions/agent-jobs.test.ts` :
  - lancement refusé quand le dernier run de la cible, d'un autre job, est actif ; entité légale refusée sur la société du propriétaire
  - revue de la semaine lancée avec le vendredi de `defaultClosingFriday`
  - garder : lancement avant le tri, tri après le succès seulement ; quota sur le second candidat : un lancé, le second laissé à trier ; texte refusé par le contrat sans appel ; relance d'un gardé en échec avec la requête lue
  - écarter : tri `ECARTE` de chaque candidat sélectionné
- `src/server/actions/companies.test.ts`, `src/server/actions/leads.test.ts` :
  - version dépassée rendue en message

### Integration
- `src/server/crm/job-runs.integration.test.ts` :
  - dernier run d'une entreprise tous jobs confondus ; dernier run d'un candidat ; personne rattachée à un ajout, une seule fois ; suppression du candidat qui emporte ses runs
- `src/server/crm/companies.integration.test.ts`, `src/server/crm/leads.integration.test.ts` :
  - mise à jour refusée `stale` après une écriture de l'entité légale, du lead ou de la personne ; acceptée à la version courante

## Edge cases

- **Run purgé par `agent-os`** : compte comme aucun run ; un candidat gardé dont l'ajout a été purgé quitte la vue
- **Deux candidats de la même société gardés ensemble** : deux ajouts partent ; la commande prend le candidat gardé le plus récent de la société (`03`)
- **Candidat dont le contact désigne déjà un lead** : l'ajout se termine sans créer de lead, la commande le signale dans le fil (garde d'identité du `01`)
- **Lancement réussi puis tri en échec** (candidat trié entre-temps par un agent) : le run est gardé avec sa cible candidat, le toast le compte lancé
- **Revue de la semaine déjà clôturée** : la commande le dit dans le fil (garde de cadence du `03`), rien n'est écrit
- **Formulaire ouvert, agent qui écrit fil fermé** : rien ne recharge le formulaire, l'enregistrement est refusé (`stale`)
- **Siège seul écrit par l'agent** : son horodatage entre dans la version, l'enregistrement est refusé de même
- **`agent-os` injoignable** : la vue Sourcing montre ses candidats sans badge, « Garder » et « Lancer un sourcing » rendent l'erreur du service, « Écarter » reste possible

## Architectural decisions

### Décision : ajout de lead en cours

**Options envisagées :**
- **A. Suivi dans la vue Sourcing** : le candidat gardé reste, sans case et avec son badge Run, jusqu'à la fin de son ajout ; « Rechercher et créer » ouvre le fil
- **B. Fil au lancement et Telegram seulement** : les candidats gardés quittent la vue tout de suite
- **C. Bandeau des ajouts en cours** en tête des leads

**Choix : A** (décision du propriétaire du 2026-11-27, maquette version 15)

**Rationale :**
- Le lead n'existe qu'une fois la proposition acceptée : la ligne du lead ne peut pas porter le run pendant les questions et la proposition
- Le propriétaire retrouve chaque ajout là où il l'a lancé, en échec compris, sans composant nouveau

### Décision : formulaire ouvert pendant l'écriture d'un agent

**Options envisagées :**
- **A. Version de la fiche vérifiée à l'enregistrement**, formulaire rechargé par le fil
- **B. Formulaire rechargé par le fil seulement**
- **C. Aucune garde**

**Choix : A**

**Rationale :**
- Les champs non contrôlés renverraient les valeurs d'avant l'écriture de l'agent et l'effaceraient sans bruit
- Le fil fermé ne recharge rien : seule la vérification à l'enregistrement couvre ce cas
