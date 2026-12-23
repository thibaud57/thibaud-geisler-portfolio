---
feature: "Feature 9 : Suivi du cycle de développement"
subproject: "runs-de-carte"
goal: "Lancer depuis une carte le run d'agent-os qui la fait avancer (implémentation, correction, clôture de feature), l'arrêter, le relancer ou l'abandonner. La carte suit son run."
status: "implemented"
complexity: "L"
tdd_scope: "full"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["02-cartes-donnees-mcp-design.md", "03-ecran-kanban-design.md"]
date: "2026-12-22"
---

# Runs lancés depuis une carte

## Scope

Couvre le lancement d'un run depuis la fiche d'une carte, son enregistrement, la lecture de son état, ses actions (arrêter, relancer, abandonner), l'avancée automatique de la carte et l'affichage de l'état sur le board, le journal et la fiche. Exclus : le fil du run, son avancement, ses questions et le panneau des runs actifs (`fil-run-dev`) ; l'état de la pull request et le passage à « Fait » (`webhook-pull-request`) ; les audits et les sessions de specs, qui n'ont pas de carte.

### État livré

À la fin de ce sub-project, on peut : lancer depuis la carte C-22 (« Prêt ») l'implémentation de son sub-project sur un dépôt de test, la voir passer « En cours » avec le badge du run, arrêter ce run, le relancer, puis retrouver la carte « En revue » une fois la session terminée.

## Dependencies

- `02-cartes-donnees-mcp-design.md` (statut: approved) : carte, référence d'un sub-project, écritures sous verrou
- `03-ecran-kanban-design.md` (statut: approved) : board, journal, fiche et formulaire d'une carte

Hors de ce dépôt : aucune évolution d'`agent-os`, ses routes de run suffisent.

## Références de design

- **Maquette** : board et journal d'`isKanban` (badge et glyphe du run), pied de la fiche `kbDetail` (`kbActions`), confirmations `dlgRunStop` et `dlgRunAbandon`
- **Design system** : `RunGlyph`, `Badge`, `DetailDialog`, `AlertDialog`, `Button`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`, `.claude/rules/shadcn-ui/admin.md`

## Files touched

**Données et domaine**
- **À modifier** : `prisma/schema.prisma` (enums `DevRunType`, `DevRunStatus` ; modèle `DevCardRun`) ; **à créer** : sa migration
- **À créer** : `src/lib/dev/card-runs.ts` (run qu'une carte peut lancer, actions possibles, statut qui suit), `src/lib/dev/slug.ts` (slug d'une branche), `src/lib/dev/run-refusals.ts` (refus traduits des runs de dev)
- **À modifier** : `src/lib/agent-jobs/run-display.ts`, `run-display.test.ts` (libellés des raisons d'échec du worker dev)
- **À créer** : `src/server/dev/card-runs.ts` (lancer, relancer, abandonner, faire avancer), `src/server/dev/dev-runs.ts` (lecture des runs)
- **À modifier** : `src/server/agent-os/client.ts`, `client.test.ts` (carte jointe à `createRun`, `abandonRun`, signal des lectures), `src/server/agent-os/read-run.ts`
- **À modifier** : `src/server/dev/dev-cards.ts` (suppression refusée tant qu'un run n'est pas soldé), `src/server/queries/dev-cards.ts` (dernier run d'une carte)
- **À modifier** : `src/server/mcp/dev/entities/dev-card.ts` (refus de suppression, run rendu en lecture), `src/server/mcp/dev/tools.integration.test.ts`

**Actions et composants**
- **À créer** : `src/server/actions/dev-card-runs.ts`, `dev-card-runs.types.ts`, `dev-card-runs.test.ts`
- **À modifier** : `src/server/actions/dev-cards.ts`, `dev-cards.types.ts`, `dev-cards.test.ts`, `src/components/features/admin/dev/cards/DeleteDevCardDialog.tsx` (refus d'une carte engagée)
- **À modifier** : `src/components/features/admin/agents/RunGlyph.tsx`, `StopRunDialog.tsx` (libellé et textes fournis par l'appelant, rendu des jobs inchangé) et leurs appelants
- **À créer** : `src/components/features/admin/dev/cards/AbandonRunDialog.tsx`, `use-dev-card-run.tsx`
- **À modifier** : `src/components/features/admin/dev/cards/DevCardsBoard.tsx`, `dev-card-columns.tsx` (glyphe et facette « Run »), `dev-card-detail.tsx`, `use-dev-card-detail.tsx`
- **À modifier** : `src/app/admin/(protected)/dev/kanban/page.tsx`, `board/page.tsx`

**Tests, recette et docs**
- **À modifier** : `src/testing/prisma.ts` (fabrique `seedDevCardRun`), `src/testing/test-tables.ts`
- **À créer** : `src/lib/dev/card-runs.test.ts`, `src/lib/dev/slug.test.ts`, `src/server/dev/card-runs.integration.test.ts`
- **À modifier** : `.claude/skills/verify/SKILL.md`, `.claude/skills/verify/scripts/_agent-os.mjs`, `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `docs/adrs/018-cloisonnement-donnees.md`

## Architecture approach

- **Quel run pour quelle carte**, fonction pure :

| Carte | « Lancer » |
|---|---|
| Sub-project, carte « Backlog », « Prêt » ou « En cours » | `implementation`, par la feature et le numéro de sa référence |
| Issue Sentry, sans sub-project, carte « Backlog », « Prêt » ou « En cours » | `correction` de cette issue, sur la branche `fix/<titre en slug>` |
| Sub-project, carte « En revue », toutes celles de sa feature dans le projet étant « En revue » ou « Fait » | `finalize`, libellé « Clôturer la feature » |
| Sub-project « En revue », feature pas finie | aucun bouton : il est déjà implémenté |
| Carte « Fait » | aucun bouton |
| Ni sub-project ni issue Sentry | aucun bouton (`createur-specs-lancement` y met « Rédiger la spec ») |
| Projet sans dépôt | aucun bouton, « Ce projet n'a pas de dépôt. » dans la fiche |

- **Clôture** : l'implémentation pousse la branche de la feature sans ouvrir de pull request, c'est la clôture qui l'ouvre (ADR-008 d'`agent-os`). Elle se lance depuis n'importe quelle carte « En revue » de la feature, une fois toutes « En revue » ou « Fait »
- **Lancement** : immédiat, comme un job. Modèle et effort viennent du frontmatter de la spec, lu par `agent-os`. Un seul run par carte et par branche : c'est `agent-os` qui l'impose (`card_busy`, `branch_busy`), l'app traduit ses refus
- **`DevCardRun`** : `runId` unique, `cardId` (`onDelete: Cascade`), `type`, `branch` (branche de travail, par laquelle le 06 retrouve la carte, dérivée de la demande pour un run découvert par la lecture), `status`, raison d'échec et date de reprise du quota, `abandonedAt`, `runCreatedAt` (création chez `agent-os`, seul ordre des runs d'une carte), `runUpdatedAt` (mise à jour chez `agent-os` : une lecture plus ancienne n'écrase jamais un état plus récent). La pull request que le run ouvre s'enregistre au 06. La carte garde ainsi son dernier run après la purge d'`agent-os` (30 jours)
- **Lecture** : en ouvrant le board ou le journal (la fiche montre ce qu'ils ont lu), un seul appel lit les 100 derniers runs d'`agent-os` ; ceux qui portent une carte sont enregistrés ou mis à jour, un run relancé ou retouché depuis Telegram compris. Un run suivi, non terminé et absent de cette page est relu seul. Toute la lecture tient dans un délai de 3 s. Contrairement à un job, un run de dev échoué ou arrêté peut repartir : seuls « Terminé » et « Abandonné » ne se relisent plus. Un abandon fait hors de l'admin est recopié. Un run purgé par `agent-os` (30 jours) est soldé comme abandonné, sans déplacer sa carte : elle peut repartir
- **La carte suit son run**, dans la même transaction que l'état lu :

| Run | Carte |
|---|---|
| lancé, relancé | « En cours » |
| terminé | « En revue » |
| échoué, arrêté | inchangée, badge du run |
| abandonné | « Prêt » |

  Une clôture ne déplace aucune carte. La carte n'avance que **quand l'état de son dernier run change**, jamais parce qu'un ancien run est relu : un déplacement à la main l'emporte toujours. « Terminé » et « Abandonné » ne déplacent donc qu'une carte restée « En cours » (un run découvert déjà terminé : toute carte sauf « Fait »). Un run terminé hier ne redéplace pas une carte ramenée « En cours » aujourd'hui
- **Actions de la fiche** : pendant un run, « Arrêter le run » (l'action d'arrêt des jobs, `StopRunDialog` ne recevant que ses textes) ; échoué ou arrêté, « Abandonner » et « Relancer » (`agent-os` reprend la session) ; sinon ce que donne le tableau ci-dessus
- **Affichage** : board, badge du run au pied s'il est actif, échoué ou arrêté ; journal, `RunGlyph` devant le titre et facette « Run » ; fiche, ligne « Run » en tête des champs courts, avec la raison d'un échec, un libellé par raison du contrat
- **`agent-os` injoignable** : les écrans montrent le dernier état connu, un toast à toute action, rien n'est bloqué
- **Carte engagée** : son projet, son sub-project et son issue Sentry ne changent plus tant que son dernier run n'est pas soldé, son run et sa branche appartenant au dépôt d'origine. Elle ne se supprime pas non plus avant : le run ne s'abandonnerait plus depuis l'admin. Un agent ne supprime pas une carte qui a un run, quel que soit son statut
- **Agents** : lancer un run reste au propriétaire, aucun outil MCP ne le fait. `dev_fetch` rend le dernier run d'une carte

## Acceptance criteria

### Scénario 1 : implémenter un sub-project
**GIVEN** la carte C-22 « Prêt », sub-project `alertes/01-schema`, projet sur `acme/agent-veille`
**WHEN** le propriétaire clique « Lancer »
**THEN** `agent-os` reçoit un run `implementation` avec la feature `alertes`, le numéro `01` et l'identifiant de la carte
**AND** la carte passe « En cours » et montre le badge du run

### Scénario 2 : run terminé
**GIVEN** le run de C-22 terminé chez `agent-os`
**WHEN** le propriétaire ouvre le board
**THEN** C-22 est « En revue », sans badge de run

### Scénario 3 : clôturer la feature
**GIVEN** les cartes C-22 et C-23 de la feature `alertes`, toutes deux « En revue »
**WHEN** le propriétaire ouvre C-22
**THEN** « Clôturer la feature » est proposé et lance un run `finalize` sur `alertes`
**AND** ce bouton est absent tant que C-23 n'est pas « En revue » ou « Fait »

### Scénario 4 : corriger une issue Sentry
**GIVEN** une carte Bug « Alerte envoyée deux fois », issue `ACME-WEB-16`, sans sub-project
**WHEN** le propriétaire la lance
**THEN** `agent-os` reçoit un run `correction` sur cette issue, avec le slug `alerte-envoyee-deux-fois`

### Scénario 5 : arrêter puis relancer
**GIVEN** un run en cours
**WHEN** le propriétaire confirme « Arrêter le run », puis clique « Relancer »
**THEN** le même run repasse en file, la carte reste « En cours »

### Scénario 6 : abandonner
**GIVEN** un run en échec
**WHEN** le propriétaire confirme « Abandonner »
**THEN** la carte revient à « Prêt », sans badge. Elle peut être relancée par un nouveau run

### Scénario 7 : run repris depuis Telegram
**GIVEN** un run en échec, relancé par un message du propriétaire sur Telegram
**WHEN** le propriétaire ouvre le board
**THEN** la carte montre le run en cours

### Scénario 8 : branche occupée
**GIVEN** un run en cours sur une autre carte de la feature `alertes`
**WHEN** le propriétaire lance C-22
**THEN** un toast dit qu'un run travaille déjà sur cette feature, la carte ne bouge pas

## Tests à écrire

### Unit
- `src/lib/dev/card-runs.test.ts` :
  - une ligne par cas du tableau « Lancer », clôture comprise
  - actions possibles pour chaque état de run et chaque statut de carte
  - une carte déplacée à la main ne suit plus son run ; ancien run relu sans effet
- `src/lib/dev/slug.test.ts` : accents et ponctuation, coupe à 100 sans tiret final
- `src/lib/agent-jobs/run-display.test.ts` : chaque raison d'échec du contrat a son libellé
- `src/server/actions/dev-card-runs.test.ts` :
  - chaque refus d'`agent-os` rend son message, quota avec sa date de reprise
  - une clé d'idempotence rejouée ne lance qu'un run

### Integration
- `src/server/dev/card-runs.integration.test.ts` (`agent-os` simulé) :
  - enregistre le run et avance la carte dans la même transaction, rien si `agent-os` refuse
  - une lecture avance une carte dont le run est terminé, une seconde lecture ne change rien
  - rattache un run relancé hors de l'admin, ignore un run sans carte ou d'une carte supprimée
  - deux runs d'une carte lus ensemble la première fois : le plus récent chez `agent-os` reste le dernier
  - abandonner rend la carte à « Prêt », depuis l'admin comme hors de lui
  - refuse de supprimer une carte dont le run n'est pas soldé

## Edge cases

- **Dépôt archivé ou retiré de la GitHub App** : refus d'`agent-os` traduit, « Ce dépôt n'est pas piloté »
- **Branche de correction déjà sur GitHub** : refus traduit, qui invite à renommer la carte ou à supprimer la branche
- **Quota atteint** : message existant des jobs, avec la date de reprise
- **GitHub injoignable au lancement** : « GitHub ne répond pas, réessayez plus tard »
- **Abandon sur une branche partagée** : le worktree est celui de la branche, donc de la feature. Abandonner un vieil échec retire aussi les commits non poussés d'un échec plus récent d'une autre carte : la confirmation le dit
- **Titre sans lettre latine** : la branche de correction prend l'identifiant Sentry en slug
- **Correction sans rien à pousser** : run terminé sans pull request, la carte passe quand même « En revue »
- **Sub-project sans carte dans la feature** : l'app ne le voit pas, `finalize-feature` contrôle elle-même la couverture et pose la question sur Telegram
- **Run lancé hors de l'admin puis suivi de cent autres** (jobs et tours de l'assistant compris) avant toute lecture : il n'est pas rattaché. Le 05, qui relit les runs toutes les 15 secondes, rend le cas rare
- **Deux clics sur « Lancer »** : même clé d'idempotence, un seul run

## Architectural decisions

### Décision : d'où vient l'état d'un run

**Options envisagées :**
- **A. Lecture à l'affichage, une page de runs en un appel** : aucun code de plus chez `agent-os`, tout run rattaché à une carte est vu, d'où qu'il parte ; la carte n'avance qu'à la prochaine lecture
- **B. Un appel par run suivi**, comme les jobs : un run repris depuis Telegram reste inconnu et le board fait un appel par carte
- **C. `agent-os` notifie l'app** : immédiat, mais une route entrante, un secret et des reprises d'envoi à écrire des deux côtés

**Choix : A**

**Rationale :**
- Personne ne regarde le board quand il est fermé : Telegram prévient déjà de la fin d'un run
- `agent-os` reste la seule source de l'état, l'app n'en garde qu'une copie datée
