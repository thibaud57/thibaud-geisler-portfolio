---
feature: "Feature 4 : Agents internes"
subproject: "jobs-fil-de-run"
goal: "Lancer un job d'enrichissement depuis une fiche entreprise, suivre son run par un badge et le piloter dans son fil."
status: "implemented"
complexity: "XL"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["03-bascule-toolkit-commandes-design.md", "04-client-agent-os-design.md"]
date: "2026-11-27"
---

# Lancement et fil d'un job

## Scope

Pose le socle des jobs dans l'admin sur le premier d'entre eux, l'enrichissement d'une entreprise : le dernier run de chaque fiche, le lancement depuis la vue détail, la colonne et la ligne Run, l'arrêt avec confirmation, et le fil du run dans la fenêtre flottante (étapes, texte au fil de l'eau, entités écrites, questions, propositions d'écriture, accords d'outils, suite d'un run terminé, états d'attente et d'échec), avec la saisie du chat et sa dictée sur l'appareil. Installe les primitives de chat. Exclut les autres jobs et la vue Sourcing (`06-jobs-ecrans-design.md`), l'assistant, le trombone et le repli de la dictée (`07-assistant-interne-design.md`).

### État livré

À la fin de ce sub-project, on peut : cliquer « Enrichir » dans la vue détail d'une entreprise, voir le badge du run passer en cours dans la colonne Run, ouvrir le fil, y répondre à une question, accepter la proposition d'écriture et retrouver la fiche complétée ; « Arrêter le run » interrompt un run actif après confirmation.

## Dependencies

- `03-bascule-toolkit-commandes-design.md` (statut: draft) : `crm-enrich-company "<id>"` et la forme de la proposition qu'elle pose
- `04-client-agent-os-design.md` (statut: draft) : client typé, relais `/admin/api/runs/[id]/events` et format d'événements du portfolio

Hors de ce dépôt : les événements `answer` et `decision` du flux d'`agent-os` (v1.1.0, sub-project `attente-longue-et-reprise/04` d'`agent-os`), sans lesquels le fil ne sait pas dire l'issue d'une question ou d'un accord passés. Ils ne portent pas de provenance (admin ou Telegram) : l'admin n'affiche que l'issue. La tâche qui les traduit vient en dernier, après le rafraîchissement de la copie du contrat.

## Références de design

- **Maquette** : `jobBadge`, `jobButton`, `launchJob`, `jobThreadPanel` (états, accord d'outil, suite d'un run terminé, arrêt dans l'en-tête), `RUN_ICONS`, `JOB_LABELS`, `chatAgent`, `chatMd`, `traceLine`, `chatPrompt` (dictée, saisie sans trombone du fil), `chatScroller`, `chatAsk`, `chatProposal`, `PROPOSAL_OUTCOMES`, `APPROVAL_VERBS`, `dlgRunStop`, `isCompanies` (colonne `run`), vue détail entreprise (`companyDetail` : ligne Run, « Enrichir », « Arrêter le run »), données `data.jobs`
- **Design system** : `FloatingPanel`, `Message`, `Bubble`, `MessageScroller`, `Marker`, `Questionnaire`, `Trace`, `Item`, `InputGroup`, `Badge`, `Button`, `AlertDialog`, `Tooltip`, `DetailDialog`, `DataTable`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`

## Files touched

- **À modifier** : `prisma/schema.prisma` (enum `CrmJob`, modèle `CrmJobRun`)
- **À créer** : `prisma/migrations/<horodatage>_crm_job_runs/migration.sql`
- **À créer** : `src/server/crm/job-runs.ts`, `src/server/crm/job-runs.integration.test.ts` (dernier run d'une fiche)
- **À créer** : `src/server/actions/agent-jobs.ts`, `src/server/actions/agent-jobs.types.ts`, `src/server/actions/agent-jobs.test.ts` (lancer, répondre, décider, arrêter, demander une suite)
- **À créer** : `src/lib/agent-jobs/run-display.ts`, `src/lib/agent-jobs/run-display.test.ts` (libellés et glyphes d'état, textes des raisons d'échec)
- **À créer** : `src/lib/agent-jobs/thread.ts`, `src/lib/agent-jobs/thread.test.ts` (événements vers le contenu du fil)
- **À créer** : `src/lib/agent-jobs/tool-labels.ts`, `src/lib/agent-jobs/tool-labels.test.ts` (nom d'un outil vers son étape lisible)
- **À modifier** : `src/server/agent-os/events.ts`, `src/lib/agent-os/run-events.ts` et leurs tests (événements `answer` et `decision`, que le relais traduit par `toRunEvent`)
- **À modifier** : `src/server/agent-os/openapi.json` (copie rafraîchie après la PR d'`agent-os`)
- **À créer** : `src/components/ui/` (primitives de chat installées par la CLI shadcn : message, bubble, message-scroller, marker, questionnaire, trace, item)
- **À créer** : `src/components/features/admin/agents/FloatingPanel.tsx`, `JobThreadProvider.tsx` (fil ouvert, partagé par la page), `JobThread.tsx`, `JobBadge.tsx`, `StopRunDialog.tsx`, `ChatPrompt.tsx`, `StreamingMarkdown.tsx`, `ThreadProposal.tsx`, `use-run-events.ts`, `use-dictation.ts`
- **À modifier** : `src/components/layout/admin/AdminPageShell.tsx` ou le layout `src/app/admin/(protected)/layout.tsx` (montage du fil)
- **À modifier** : `src/components/features/admin/detail/DetailDialog.tsx` (`actions` du pied)
- **À modifier** : `src/components/features/admin/companies/CompaniesTable.tsx`, `CompaniesViewPage.tsx`, `company-detail.tsx`, `company-table-widths.ts`, `src/lib/crm/companies.ts` (colonne et ligne Run, libellé, « Enrichir », « Arrêter le run »)
- **À créer** : `src/server/queries/job-runs.ts` (état en direct des derniers runs, `AdminCompany` restant une donnée de la base)
- **À modifier** : `package.json` (`@shadcn/react`, `remend`)
- **À modifier** : `docs/DESIGN.md` (entrées Post-MVP installées rangées dans leur famille), `docs/VERSIONS.md`, `docs/PRODUCTION.md` (journal des événements de job)
- **À modifier** : `.claude/skills/verify/SKILL.md` (flux d'un job)

## Architecture approach

- **Dernier run d'une fiche** (BRAINSTORM, arbitrage du 2026-11-15) : le portfolio garde la référence de chaque run qu'il lance, `agent-os` reste la source de son état
  - modèle `CrmJobRun` (schema `freelance`, `.claude/rules/prisma/schema-migrations.md`) : `runId` (identifiant d'`agent-os`, unique), `job` (`CrmJob` : `SOURCE_LEADS`, `ADD_LEAD`, `ENRICH_COMPANY`, `QUALIFY_LEAD`, `PREFILL_LEGAL_ENTITY`, `DAILY_REVIEW`, `WEEKLY_REVIEW`), `companyId` et `personId` facultatifs (`onDelete: Cascade`), `createdAt`. Un job de page (sourcing, revues) n'a ni l'un ni l'autre
  - le dernier run d'une fiche est le plus récent de son couple job et cible ; une suite demandée sur un run terminé ajoute le run qu'`agent-os` crée, qui devient le dernier
  - l'état s'affiche lu en direct : la page lit les derniers runs de ses fiches (peu d'entreprises en ont un) puis l'état de chacun par le client du `04`, en parallèle, `agent-os` n'ayant pas de lecture groupée par identifiants ; la colonne Run ne se trie ni ne se filtre. Un run inconnu d'`agent-os` (purgé à 30 jours) compte comme aucun run ; `agent-os` injoignable laisse la colonne vide et le lancement rend une erreur
- **Lancement** (Server Action, `.claude/rules/nextjs/server-actions.md`, `server-actions-security.md`) : `getCurrentUser()` en tête ; refus si le dernier run de la fiche est encore actif, `agent-os` n'en vérifiant aucun ; `createRun` avec la requête `enrich_company` et l'identifiant de l'entreprise, clé d'idempotence tirée par le bouton à chaque clic ; écriture du `CrmJobRun` ; `revalidatePath` des listes de la fiche ; toast « Enrichissement lancé » et ouverture du fil. Quota (429) : toast avec l'heure de reprise ; service injoignable : toast d'erreur, rien n'est écrit
- **Libellés d'état** (`run-display.ts`) : `queued` En file, `running` En cours, `waiting` En attente, `done` Terminé, `failed` Échec, `interrupted` Interrompu, glyphes et tokens de `docs/DESIGN.md` § Icônes ; une raison d'échec connue a son texte (`quota_exhausted` : « quota atteint », avec l'heure de reprise de `quota_resets_at`), une raison inconnue un texte générique
- **Bouton, badge, ligne Run** (`docs/DESIGN.md` § Mapping, Run d'un job en liste ; le bouton de job dans une card arrive au `06`) : « Enrichir » `outline` dans le pied de la vue détail ; pendant un run actif, « Arrêter le run » `destructive` à sa place ; colonne Run de la liste et ligne Run du bloc Identité, badge dans un bouton nu qui ouvre le fil (`stopPropagation` sur la ligne de liste). `DetailDialog` gagne `actions` entre « Fermer » et « Modifier », qui ferme la vue puis s'exécute au tour suivant (fiche du design system)
- **Arrêt** : `StopRunDialog` (`AlertDialog`, maquette `dlgRunStop`), ouvert depuis le pied de la vue détail ou le bouton `octagon-x` de l'en-tête du fil ; `stopRun` rend `interrupted`, `abort_requested` (le fil attend le statut final) ou `already_finished`
- **Fil** (`JobThread` dans `FloatingPanel`, monté une fois dans le shell admin et ouvert par `JobThreadProvider`) : `use-run-events` ouvre `EventSource` sur le relais, reprend seul après une coupure et se ferme sur `end` ; `thread.ts` réduit les événements en contenu, fonction pure :
  - un fil couvre la chaîne des runs d'une fiche : ouvert sur une suite, il remonte `parent_run_id` et rejoue chaque run, du plus ancien au plus récent, un `Marker` « Suite demandée » entre deux
  - `Marker` « Lancé depuis la fiche de l'entreprise · <société> »
  - `tool` : une ligne `Trace` par appel, libellée par `tool-labels.ts` (outils de l'app, recherche web, lecture de page ; un outil inconnu garde son nom), en cours puis faite avec sa durée, en erreur si `isError`
  - `text` : texte accumulé dans la bulle markdown en streaming (`StreamingMarkdown`, `react-markdown`, `remark-gfm`, `remend`, mêmes garanties que `MarkdownContent`, ADR-027)
  - `entity` : une ligne par écriture, avec le lien vers la vue détail quand l'entité en a une (entreprise, lead, `detailHref`), sans lien sinon (signal)
  - `question` : une question d'en-tête `Proposition` aux options `Accepter` et `Refuser` devient une carte `ThreadProposal` (ADR-027) à l'icône du job, toute autre un `Questionnaire` ; un `answer` tranche la question en attente qui le précède (un run n'en attend qu'une à la fois) et en donne l'issue : Acceptée, Refusée, Remplacée dès qu'une réponse tapée la corrige, nouvelle proposition ou pas (décision du propriétaire du 2026-11-30)
  - `approval` : la même carte, Refuser puis Autoriser ; `decision` en donne l'issue
  - `status` : badge de l'en-tête ; En file, Échec (raison, heure de reprise) et Interrompu en `Marker` au glyphe coloré ; « Aussi envoyé sur Telegram » sous une attente
  - à chaque `status`, `router.refresh()` pour que le badge de la liste et la fiche suivent le run et montrent ce qu'il a écrit ; fil fermé, la liste se lit au rendu suivant
- **Réponses** (Server Actions, `getCurrentUser()` en tête) : Accepter ou Refuser une proposition répond par le choix ; une réponse tapée dans la saisie répond en texte à la question en attente et vaut correction d'une proposition ; un `Questionnaire` répond par ses choix ou son texte libre, au format `answers` du contrat, et ferme la saisie quand il pose plusieurs questions ; un accord se tranche par sa carte (`decideRun`), saisie fermée. Conflits (`stale_approval`, `not_waiting`, `state_changed`) : toast et rechargement du fil ; quota (429) sur une réponse, une décision ou une suite : toast avec l'heure de reprise, saisie gardée
- **Suite d'un run terminé** : la saisie reste ouverte sur un run `Terminé` (« Demander une suite au job… »), message parsé comme `agent-os` l'exige (espaces de bord retirés, 1 à 1500 caractères, aucun caractère de contrôle hors saut de ligne) ; `sendRunMessage` crée le run qui reprend la session, enregistré comme dernier run de la fiche, et le fil suit ce nouveau run sous un `Marker` « Suite demandée ». Un run en échec ou interrompu se relance par le bouton de la fiche, `agent-os` ne relançant jamais un job
- **Saisie** (`ChatPrompt`, `InputGroup`, maquette `chatPrompt`) : Entrée envoie, Maj+Entrée passe à la ligne ; dans le fil d'un job, pas de trombone. Ouverte pour répondre à une question en attente et pour une suite
- **Dictée** (`use-dictation`) : `SpeechRecognition` en français avec `processLocally`, pour que l'audio ne quitte pas le poste (rien à inscrire au registre) ; `SpeechRecognition.available()` puis `install()` au premier usage ; texte provisoire écrit dans le champ au fil de la voix, corrigible avant l'envoi ; micro enfoncé pendant la dictée (`aria-pressed`). Indisponible sur l'appareil (navigateur sans prise en charge, langue non installable) : micro désactivé avec une infobulle qui le dit ; le repli du `07` le rendra actif
- **Primitives** : installées par la CLI shadcn depuis le registry du projet (ADR-027) ; chaque entrée Post-MVP de `docs/DESIGN.md` installée rejoint sa famille. `FloatingPanel` est maison (fiche du design system)
- **Journal** (`.claude/rules/pino/usage.md`) : événements `agent_job:launched`, `agent_job:stopped`, `agent_job:answered`, `agent_job:launch_failed`, avec le job et l'identifiant du run, jamais le texte d'une réponse
- **Rules** : `.claude/rules/prisma/data-modeling.md`, `.claude/rules/prisma/schema-migrations.md`, `.claude/rules/nextjs/server-actions.md`, `.claude/rules/nextjs/server-actions-security.md`, `.claude/rules/nextjs/data-fetching.md`, `.claude/rules/nextjs/server-client-components.md`, `.claude/rules/react/components.md`, `.claude/rules/react/hooks.md`, `.claude/rules/shadcn-ui/components.md`, `.claude/rules/shadcn-ui/admin.md`, `.claude/rules/shadcn-ui/admin-textes.md`, `.claude/rules/tailwind/conventions.md`, `.claude/rules/design/claude-design.md`, `.claude/rules/zod/schemas.md`, `.claude/rules/typescript/conventions.md`, `.claude/rules/pino/usage.md`, `.claude/rules/vitest/setup.md`, `.claude/rules/vitest/mocks-assertions.md`

## Acceptance criteria

### Scénario 1 : lancement
**GIVEN** une entreprise Acme sans run
**WHEN** le propriétaire clique « Enrichir » dans sa vue détail
**THEN** un run `enrich_company` est créé, le toast le dit et le fil s'ouvre
**AND** la colonne Run d'Acme montre « En cours » et un second clic pendant le run est refusé

### Scénario 2 : fil au fil de l'eau
**GIVEN** un run en cours qui appelle `crm_fetch` puis écrit un texte
**WHEN** le fil est ouvert
**THEN** une ligne d'étape passe en cours puis faite avec sa durée, et le texte s'écrit dans la bulle au fil des morceaux
**AND** la fiche écrite apparaît avec son lien vers la vue détail

### Scénario 3 : proposition acceptée
**GIVEN** le run en attente d'une proposition « Écrire la fiche d'Acme ? »
**WHEN** le propriétaire clique Accepter
**THEN** le run reprend et la carte montre l'issue Acceptée
**AND** rouvert plus tard, le fil montre la même issue, y compris pour une réponse donnée sur Telegram

### Scénario 4 : correction
**GIVEN** une proposition en attente
**WHEN** le propriétaire tape « le secteur est la fintech » dans la saisie
**THEN** la réponse part en texte et la carte passe Remplacée, avant même la nouvelle proposition

### Scénario 5 : arrêt
**GIVEN** un run actif
**WHEN** le propriétaire clique « Arrêter le run » dans la vue détail ou l'icône d'arrêt du fil, puis confirme
**THEN** le run passe Interrompu, le fil le dit et « Enrichir » revient

### Scénario 6 : suite d'un run terminé
**GIVEN** un run Terminé
**WHEN** le propriétaire envoie « ajoute aussi le chiffre d'affaires » dans le fil
**THEN** un nouveau run reprend la session, devient le dernier run d'Acme et le fil le suit

### Scénario 7 : quota
**GIVEN** `agent-os` qui refuse le lancement pour quota
**WHEN** le propriétaire clique « Enrichir »
**THEN** un toast dit le quota atteint et l'heure de reprise, aucun run n'est enregistré

### Scénario 8 : dictée sur l'appareil
**GIVEN** un navigateur qui reconnaît le français sur l'appareil
**WHEN** le propriétaire clique le micro du fil et parle
**THEN** le texte s'écrit dans le champ au fil de la voix, le micro reste enfoncé jusqu'au second clic
**AND** sans reconnaissance sur l'appareil, le micro est désactivé et son infobulle le dit

## Tests à écrire

### Unit
- `src/lib/agent-jobs/thread.test.ts` :
  - étapes d'outils ouvertes puis fermées avec leur durée, en erreur si `isError`
  - morceaux de texte accumulés en une bulle, nouvelle bulle après une étape
  - question d'en-tête `Proposition` aux options `Accepter` et `Refuser` en carte, toute autre en questionnaire
  - issues : Acceptée, Refusée, Remplacée (dès la réponse tapée) ; accord Autorisé ou Refusé
  - statuts En file, Échec avec heure de reprise, Interrompu en ligne d'état ; « Aussi envoyé sur Telegram » sous une attente
- `src/lib/agent-jobs/tool-labels.test.ts` :
  - outils de l'app et outils web vers leur libellé, outil inconnu gardé tel quel
- `src/lib/agent-jobs/run-display.test.ts` :
  - libellé de chaque statut ; raison `quota_exhausted` avec l'heure de reprise ; raison inconnue en texte générique
- `src/server/actions/agent-jobs.test.ts` :
  - lancement refusé quand le dernier run de la fiche est actif ; quota rendu avec son heure ; service injoignable sans écriture
  - réponse par choix, par texte, décision d'un accord ; conflit rendu en message
  - arrêt (`interrupted`, `abort_requested`, `already_finished`) ; suite qui enregistre le nouveau run

### Integration
- `src/server/crm/job-runs.integration.test.ts` :
  - dernier run d'une entreprise pour un job ; une suite devient le dernier run ; suppression de l'entreprise qui emporte ses runs

## Edge cases

- **Run purgé par `agent-os`** : compte comme aucun run, « Enrichir » revient
- **Arrêt demandé pendant un appel d'outil** (`abort_requested`) : le fil garde l'état actif jusqu'au statut final du flux
- **Deux onglets** : chacun suit le flux ; une réponse donnée dans l'un passe l'autre en issue par l'événement `answer`
- **Session expirée pendant le fil** : le relais redirige vers la connexion, `EventSource` échoue et le fil propose de recharger la page
- **Run retenu par `agent-os` (quota en cours de run)** : il passe Échec avec `quota_exhausted`, le fil donne l'heure de reprise

## Architectural decisions

### Décision : état des runs

**Options envisagées :**
- **A. Référence côté portfolio, état lu en direct dans `agent-os`**
- **B. État recopié dans le portfolio**, mis à jour par le flux ou une scrutation

**Choix : A**

**Rationale :**
- `agent-os` porte l'état et ses 30 jours de conservation, une copie divergerait dès qu'un run avance sans fil ouvert
- Le portfolio garde seulement ce qu'`agent-os` ne sait pas : quelle fiche a lancé quel run

### Décision : issue d'une question ou d'un accord passés

**Options envisagées :**
- **A. Événements `answer` et `decision` émis par `agent-os`**
- **B. Réponses gardées par le portfolio**, celles de Telegram restant inconnues
- **C. Aucune issue après coup**

**Choix : A** (décision du propriétaire du 2026-11-27)

**Rationale :**
- Seul `agent-os` voit les réponses données sur Telegram
- Le fil rejoué dit ce qui a été décidé, comme le montre la maquette
