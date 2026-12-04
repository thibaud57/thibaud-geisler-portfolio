---
feature: "Corrections UI de l'espace admin"
subproject: "runs-en-cours"
goal: "Montrer partout les runs d'agents en cours et en échec : pastille avec compteur dans la barre du haut, panneau qui ouvre leur fil ou relance un échec, glyphe d'état à côté du nom de la fiche dans les listes."
status: "implemented"
complexity: "L"
tdd_scope: "partial"
execution: "inline"
model: "opus"
effort: "high"
depends_on: []
date: "2026-12-02"
---

# Runs en cours

## Scope

Une pastille de la barre du haut compte les runs actifs et ouvre un panneau : runs actifs, puis échecs non relancés avec « Relancer ». Les listes entreprises, leads et sourcing posent un glyphe d'état à côté du nom. Exclus : les conversations de l'Assistant et tout run absent de `CrmJobRun`, les runs terminés avec succès (ni glyphe ni ligne de panneau), une colonne Run.

### État livré

À la fin de ce sub-project, on peut : lancer un enrichissement depuis une fiche, voir la pastille passer à 1 et le glyphe « en cours » à côté du nom dans la liste, ouvrir le fil depuis le panneau sans changer de page, puis relancer un run échoué depuis ce même panneau.

## Dependencies

Aucune : ce sub-project est autoporté.

## Références de design

- **Maquette** : barre du haut de `AdminPageShell` (bouton Assistant), `jobBadge`, `jobThreadPanel`, colonne d'identité de `isLeads`, `isCompanies` et vue `atrier`. Écart tranché par le propriétaire : pastille, panneau et glyphe à la place de la colonne Run
- **Design system** : `Button`, `Badge`, `Popover`, `Tooltip`, `TitleCell`, `EmptyState`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`

## Files touched

- **À créer** : `src/lib/agent-jobs/active-runs.ts` (type `ActiveJobRun`, tri du panneau, comptage, échecs non relancés, règle du glyphe)
- **À créer** : `src/lib/agent-jobs/active-runs.test.ts`
- **À créer** : `src/components/features/admin/agents/ActiveRunsProvider.tsx`
- **À créer** : `src/components/features/admin/agents/ActiveRunsButton.tsx`
- **À créer** : `src/components/features/admin/agents/ActiveRunsPanel.tsx`
- **À créer** : `src/components/features/admin/agents/RunGlyph.tsx`
- **À modifier** : `src/server/queries/job-runs.ts` (`findActiveJobRuns`)
- **À créer** : `src/app/admin/(protected)/api/runs/active/route.ts` (lecture des runs en cours), `src/app/admin/(protected)/api/runs/active/route.test.ts`
- **À créer** : `src/lib/schemas/active-runs.ts` (chemin et schéma de la réponse, relue par le navigateur)
- **À créer** : `src/server/queries/job-runs.integration.test.ts`
- **À modifier** : `src/lib/agent-os/run-events.ts` (`isFailedRunStatus`, à côté d'`isActiveRunStatus`)
- **À modifier** : `src/server/crm/keep-candidates.ts` (même helper)
- **À modifier** : `src/app/admin/(protected)/layout.tsx` (`ActiveRunsProvider` sous `AgentPanelProvider`)
- **À modifier** : `src/components/layout/admin/AdminHeader.tsx` (pastille avant `AssistantButton`)
- **À modifier** : `src/components/features/admin/agents/use-launch-job.ts` (relecture après un lancement)
- **À modifier** : `src/components/features/admin/agents/JobThread.tsx` (relecture au changement de statut)
- **À modifier** : `src/components/features/admin/agents/StopRunDialog.tsx` (relecture après un arrêt)
- **À modifier** : `src/components/features/admin/table/TitleCell.tsx` et `src/components/features/admin/table/StackedCell.tsx` (glyphe en ligne avec le nom)
- **À modifier** : `src/components/features/admin/companies/CompaniesTable.tsx` (glyphe sur le nom)
- **À modifier** : `src/components/features/admin/persons/person-table.tsx` (option de glyphe de `personColumns`)
- **À modifier** : `src/components/features/admin/leads/LeadsTable.tsx` (option activée, les contacts ne l'ont pas)
- **À modifier** : `src/components/features/admin/sourcing/SourcingTable.tsx` (glyphe sur le candidat)
- **À modifier** : `docs/DESIGN.md` (pastille, panneau et glyphe : écart à la maquette)

## Architecture approach

- **Lecture** : le statut d'un run ne vit que chez agent-os. `findActiveJobRuns(now)` lit les `CrmJobRun` postérieurs à `runRetentionCutoff(now)` avec le nom de leur fiche, puis un `getRun` par run sans état final gardé en base (`CrmJobRun.finalStatus`) ; le libellé d'un `ADD_LEAD` sans `personId` vient de `candidateRunTarget`. Un échec est « non relancé » quand aucun run plus récent du même job ne vise la même fiche.
- **Route** : `GET /admin/api/runs/active`, `getCurrentUser()` en première ligne (`.claude/rules/nextjs/auth.md`, `.claude/rules/nextjs/api-routes.md`), `200` avec les runs ou `503` quand agent-os n'a pas pu être lu. Une route et non une Server Action : le navigateur exécute ses actions une à la fois, une lecture lente retiendrait chaque enregistrement.
- **État client** : `ActiveRunsProvider`, contexte distinct posé au-dessus d'`AgentPanelProvider` : le fil et ses dialogues appellent son `refresh`. Lecture au montage, puis à intervalle tant que l'onglet est visible (`document.visibilityState`), et aussitôt après un lancement, une suite, un arrêt ou un changement de statut dans le fil. Quand la signature `runId:statut` change, `router.refresh()` réaligne les listes, comme `JobThread`. Aucune lecture agent-os ne bloque le rendu du shell.
- **Statuts** : actifs = `isActiveRunStatus` (`queued`, `running`, `waiting`) ; `waiting` = attend une réponse ; échecs = `failed` et `interrupted`. Glyphes et tons de `run-status-display.ts`.
- **Pastille** : `ActiveRunsButton` ghost à gauche de l'Assistant, toujours rendue, compteur (`Badge`) seulement au-dessus de zéro, teinte `info` quand un run attend une réponse, nom accessible portant le nombre.
- **Panneau** : `Popover` ancré à la pastille. Actifs triés `waiting`, `running`, `queued`, puis du plus récent au plus ancien ; ensuite les échecs non relancés qu'on peut relancer, avec « Relancer », qui relance le même job sur la même fiche par l'action de lancement existante ; un échec sans relance possible (revue de la semaine, ajout de lead) ne garde que son glyphe sur la fiche. Clic sur une ligne : fermeture du panneau puis `useJobThread().open` avec l'origine `JOB_DEFAULT_ORIGINS[job]`. Vide : un texte.
- **Glyphe** : `RunGlyph` (glyphe coloré, `role="img"`, `aria-label`, infobulle `FocusableTooltip`) posé en ligne avec le nom par une prop de `TitleCell`/`StackedCell`, hauteur de ligne inchangée. Source : `lastRuns` des entreprises et des leads, `row.run` du sourcing, déjà lus par les pages. Glyphe pour un run actif ou un échec, rien pour un run terminé.

## Acceptance criteria

### Scénario 1 : pastille et compteur
**GIVEN** aucun run actif
**WHEN** une page admin s'affiche
**THEN** la pastille est visible sans compteur
**AND** dès qu'un run est lancé, le compteur affiche 1 sans recharger la page

### Scénario 2 : attente de réponse en tête
**GIVEN** un run en cours et un run qui attend une réponse, lancé avant
**WHEN** on ouvre le panneau
**THEN** le run en attente apparaît en premier
**AND** le compteur de la pastille prend la teinte info

### Scénario 3 : ouvrir le fil
**GIVEN** le panneau ouvert sur un run actif
**WHEN** on clique sa ligne
**THEN** le panneau se ferme et le fil du run s'ouvre
**AND** l'adresse de la page ne change pas

### Scénario 4 : relancer un échec
**GIVEN** un enrichissement d'entreprise échoué et jamais relancé
**WHEN** on clique « Relancer » sur sa ligne
**THEN** un nouveau run du même job part sur la même entreprise
**AND** l'échec quitte le panneau, le nouveau run y entre comme actif

### Scénario 5 : glyphe dans les listes
**GIVEN** un lead avec un run en cours, une entreprise dont le dernier run a échoué et une autre dont le dernier run a réussi
**WHEN** on ouvre leurs listes
**THEN** le lead montre le glyphe « en cours » et l'entreprise en échec le glyphe d'échec, chacun avec son nom accessible
**AND** l'entreprise au run réussi et la liste des contacts n'ont aucun glyphe

## Tests à écrire

### Unit
- `src/lib/agent-jobs/active-runs.test.ts` :
  - tri du panneau : `waiting` avant `running` avant `queued`, puis le plus récent d'abord
  - comptage : seuls les actifs comptent, `done`, `failed` et `interrupted` exclus
  - échecs non relancés : un échec suivi d'un run plus récent du même job sur la même fiche disparaît
  - règle du glyphe : actif ou échec donne un glyphe, terminé n'en donne pas
- `src/app/admin/(protected)/api/runs/active/route.test.ts` :
  - refus sans session avant toute lecture, corps relu par le schéma du navigateur, `503` quand agent-os n'a pas pu être lu

### Integration
- `src/server/queries/job-runs.integration.test.ts` :
  - run actif nommé par sa fiche, run terminé ou purgé écarté, état final gardé puis plus relu
  - échec global quand agent-os est injoignable, ajout sans fiche nommé par sa requête, rétention

## Edge cases

- **agent-os injoignable** : la lecture rend un échec, la pastille garde sa dernière lecture, sans compteur inventé, et la page reste utilisable.
- **Run purgé** : au-delà de la rétention, il n'est ni compté ni affiché.
- **Ajout de lead sans fiche** : la ligne nomme le candidat visé, le clic ouvre quand même le fil.
