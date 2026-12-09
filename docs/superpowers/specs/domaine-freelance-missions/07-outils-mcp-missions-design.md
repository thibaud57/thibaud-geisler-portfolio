---
feature: "Feature 5 : Domaine freelance Missions"
subproject: "outils-mcp-missions"
goal: "Exposer aux agents le domaine missions (missions, phases, CRA, chantiers et leurs éléments) par les outils MCP génériques et faire connaître à l'assistant la fiche de mission ouverte."
status: "draft"
complexity: "M"
tdd_scope: "partial"
execution: "inline"
model: "sonnet"
effort: "medium"
depends_on: ["01-phases-cra-donnees-design.md", "02-chantiers-donnees-design.md", "03-ecran-mission-phases-design.md", "04-ecran-chantiers-design.md", "05-onglet-cra-design.md"]
date: "2026-12-08"
---

# Outils MCP du domaine missions

## Scope

Couvre :
- le serveur MCP `/api/mcp/missions` sur le socle générique (`missions_search`, `missions_fetch`, `missions_query`, `missions_create`, `missions_update`) et ses entités ;
- le domaine `missions` coché sur une clé d'API ;
- le contexte de page de l'assistant pour les écrans « Suivi mission » ;
- le registre des traitements pour ce que les sessions d'agents lisent du suivi de mission.

Exclut :
- la suppression et le dépôt de fichiers (pièces, relevés, livrables), qui restent dans l'écran ;
- les playbooks et l'ouverture du domaine aux sessions d'`agent-os` (08) ;
- les jobs (09).

### État livré

À la fin de ce sub-project, on peut faire passer le test d'intégration MCP qui, avec une clé du domaine `missions` :
- trouve une mission par le nom de son client ;
- crée un chantier et y coche une tâche ;
- résout un point ouvert ;
- remplace la section d'une semaine du contenu d'un CRA.

## Dependencies

- `01-phases-cra-donnees-design.md` (statut: draft) : modèles, fonctions de domaine des phases et des CRA, `ClientMission`, `findWorkstreamItemsInPeriod` du 02 relu par le CRA.
- `02-chantiers-donnees-design.md` (statut: draft) : fonctions de domaine du chantier et de ses éléments, `findWorkstreamForAdmin`, `resolveDetailsSection` pour les détails.
- `03-ecran-mission-phases-design.md` (statut: draft) : page Mission, `loadMissionPage` et sa mission choisie, dont l'id se publie pour l'assistant ; détail d'une phase.
- `04-ecran-chantiers-design.md` (statut: draft) : détail d'un chantier, qui publie son id.
- `05-onglet-cra-design.md` (statut: draft) : page CRA, gabarit du contenu d'un CRA, `monthWorkWeeks`, `weekHeading` et `insertWeekSection` (insertion ou remplacement d'une section de semaine), détail d'un CRA.

## Files touched

- **À créer** : `src/server/mcp/missions/domain.ts` (textes des cinq outils, `detailsSectionDescription` réservé aux chantiers)
- **À créer** : `src/server/mcp/missions/registry.ts`
- **À créer** : `src/server/mcp/missions/invalidate.ts` (`revalidateMissionPages`, appelée par toute écriture du domaine)
- **À créer** : `src/server/mcp/missions/entities/mission.ts`
- **À créer** : `src/server/mcp/missions/entities/phase.ts`
- **À créer** : `src/server/mcp/missions/entities/activity-report.ts`
- **À créer** : `src/server/mcp/missions/entities/workstream.ts`
- **À créer** : `src/server/mcp/missions/entities/workstream-task.ts`
- **À créer** : `src/server/mcp/missions/entities/workstream-deliverable.ts`
- **À créer** : `src/server/mcp/missions/entities/workstream-open-point.ts`
- **À créer** : `src/server/mcp/missions/entities/workstream-note.ts`
- **À créer** : `src/server/mcp/missions/tools.integration.test.ts`
- **À créer** : `src/server/mcp/missions/tools-list.snapshot.json`
- **À modifier** : `src/lib/mcp-domains.ts` (`missions`, libellé « Missions »)
- **À modifier** : `src/server/mcp/server.ts` (domaine `missions`, ses instructions)
- **À modifier** : `src/app/api/mcp/[domain]/route.integration.test.ts` (domaine `missions` refusé sans clé du domaine)
- **À modifier** : `src/components/features/admin/detail/page-record.tsx` (la fiche publiée porte son entité)
- **À modifier** : `src/components/features/admin/detail/use-row-detail.tsx` (entité passée à la publication)
- **À modifier** : `src/components/features/admin/assistant/AssistantThread.tsx` (envoie l'entité de la fiche)
- **À modifier** : `src/lib/schemas/assistant.ts` et `src/lib/schemas/assistant.test.ts` (`detailEntity`)
- **À modifier** : `src/lib/assistant/page-context.ts` et `src/lib/assistant/page-context.test.ts` (entité publiée prioritaire, chemins « Suivi mission »)
- **À modifier** : `src/server/assistant/turns.ts` (`sendMessage` lit `detailEntity` de l'entrée validée et le passe à `pageContextLine`) et `src/server/assistant/turns.integration.test.ts` (ajout)
- **À créer** : `src/components/features/admin/missions/MissionRecordPublisher.tsx` (composant client sans rendu : publie la mission choisie en fiche de page)
- **À modifier** : `src/app/admin/(protected)/missions/[companyId]/page.tsx` et `src/app/admin/(protected)/missions/[companyId]/cra/page.tsx` (chacune rend `MissionRecordPublisher` pour `page.mission.id`, que la mission soit seule ou non)
- **À modifier** : `src/components/features/admin/missions/PhasesCard.tsx`, `src/components/features/admin/missions/workstreams/WorkstreamsCard.tsx`, `src/components/features/admin/missions/cra/ActivityReportsCard.tsx` (entité passée à `useRowDetail`)
- **À modifier** : `src/server/missions/activity-reports.ts` (`replaceActivityReportSection`)
- **À modifier** : `src/server/queries/missions.ts` (lectures des missions, phases et CRA par id : `findMissionRowsForAdmin`, `findMissionForAdmin`, `findMissionPhaseForAdmin`, `findMissionReportForAdmin`)
- **À modifier** : `src/server/queries/workstreams.ts` (lecture d'un élément par id et des éléments d'un chantier)
- **À modifier** : `src/server/queries/missions.integration.test.ts`, `src/server/queries/workstreams.integration.test.ts`, `src/server/missions/activity-reports.integration.test.ts` (ajouts)
- **À créer** : `src/lib/missions/report-sections.ts` (remplacement d'une section `#` ou d'une sous-section `##` du contenu d'un CRA)
- **À créer** : `src/lib/missions/report-sections.test.ts`
- **À modifier** : `docs/registre-traitements.md` (Traitement 7 : sessions d'agents sur les fiches du suivi de mission)
- **À modifier** : `docs/PRODUCTION.md` (smoke test et rotation de clé avec le domaine `missions`, via le skill `production-doc`)

## Architecture approach

- **Socle générique** (ADR-025, `.claude/rules/modelcontextprotocol-server/*`) : un domaine = une adresse `/api/mcp/<domaine>`, cinq outils préfixés, des entités déclarées par `defineEntity` et rangées par `entityTable`. Le domaine `missions` rejoint `MCP_DOMAINS` et `buildServer`, avec ses instructions : « Freelance missions of this app (an accepted opportunity and its follow-up), entities: … ».
  - Toute écriture appelle les fonctions de domaine du `01` et du `02` (`DomainResult`, verrous, gabarits, dates posées par le domaine) : un outil n'écrit jamais Prisma lui-même.
  - Un outil envoie un patch (champ absent inchangé, `null` qui efface) sans version : les fonctions de mise à jour du `01` et du `02` ont la forme de `updateOpportunity` du CRM, `update<Entité>(id, patch, expectedVersion?)`, fusion sous `lockRow`, version vérifiée seulement quand elle est fournie (l'écran la fournit toujours). Une écriture d'agent sans version gagne sur la précédente, comme dans le CRM.
  - Le schéma `fields` d'une entité est partiel (`.partial()`), ses champs effaçables sont `.nullable()` et jamais `.nullish()`, comme `opportunityEntity` du CRM : le patch parsé passe tel quel aux `Partial<…Input>` du `01` et du `02`.
  - **Forme de `missions_update`** : l'entrée racine du socle (`updateInputSchema` de `src/server/mcp/domain-tools.ts`, un `strictObject` de `entity`, `id`, `fields` et `detailsSection`) reste inchangée, le socle n'est pas étendu. Le domaine pose `detailsSectionDescription` comme le CRM, donc seul `workstream` accepte `detailsSection` (les autres entités le refusent par `updateSchemaWithoutDetailsOf`). Tout autre champ d'écriture (`recipientIds`, `reportSection`, `status`, `done`, `resolved`, `link`, `unlink`) est un champ de `fields` de son entité. Un appel écrit une seule chose : les champs qui appellent une fonction de domaine à part sont refusés avec un autre champ de `fields`, pour qu'aucun appel n'écrive à moitié (forme exacte par entité ci-dessous).
  - **Cache** : les lectures admin du domaine n'ont aucun `'use cache'`, donc aucun tag à invalider : `revalidateTag(tag, "max")`, seul permis dans un route handler, n'a rien à viser ; `updateTag` est réservé aux Server Actions (`.claude/rules/modelcontextprotocol-server/tools.md`, `nextjs/rendering-caching.md`). Ce qui s'applique est le `revalidatePath` que fait le CRM depuis ses outils, pour que les pages admin ouvertes se relisent : toute écriture réussie des huit entités appelle `revalidateMissionPages` (`src/server/mcp/missions/invalidate.ts`), soit `revalidatePath(ADMIN_ROOT, "layout")`, qui couvre les pages Mission et CRA, l'accueil (06) et le menu des clients actifs que change une phase (03). Elle est passée à `writeRecord` comme `invalidate`.
  - La confirmation d'une écriture (ADR-025) ne se pose pas au niveau de l'outil : les sessions d'`agent-os` passent chaque écriture du domaine par une proposition acceptée (BRAINSTORM § Feature 5), configurée au sub-project 08. Les outils portent les mêmes annotations que ceux du CRM.
  - Un code d'erreur de domaine devient un `toolError` qui dit quoi faire ensuite, comme les entités du CRM.
- **Entités et opérations** (noms en anglais comme le CRM). Une mission se désigne par `missionId`, l'id de son opportunité acceptée. Les dates sont en « AAAA-MM-JJ », un mois en « AAAA-MM » :
  - **`mission`** : lecture seule, par les lectures de `src/server/queries/missions.ts` ajoutées pour ce sub-project (`findMissionRowsForAdmin(now)`, `findMissionForAdmin(opportunityId, now)`, `findMissionPhaseForAdmin(id, now)`, `findMissionReportForAdmin(id)`), le `01` n'exposant que `findClientMissionsForAdmin(companyId, now)` par entreprise : l'outil n'écrit jamais Prisma.
    - `search` sur le nom du client, de l'intermédiaire et le titre de l'opportunité acceptée (`findMissionRowsForAdmin`) ;
    - `fetch` (`findMissionForAdmin` et `findMissionWorkstreamsForAdmin` du `02`) : client, intermédiaire, période, phases, chantiers (titre, statut, avancement), CRA réduits à mois, phase, jours et date d'envoi ;
    - `query` : filtre `ongoing`, lignes de `findMissionRowsForAdmin` ;
    - `create` et `update` répondent une erreur qui renvoie au CRM (`crm_update` sur l'opportunité).
  - **`phase`** : `fetch` (`findMissionPhaseForAdmin`), `query` (`filters.missionId` requis, phases de `findMissionForAdmin`), `create` et `update` des champs du `01`. Une pièce neuve ou son fichier ne se crée pas ici.
    - `create` : `data` = `missionId`, `label`, `contractorId`, `startDate`, `endDate`, `dailyRate`, `soldDays`, `documentId` facultatif (pièce existante) ;
    - `update` : `fields` = ces champs sauf `missionId`, tous facultatifs, `documentId: null` détache la pièce.
  - **`activity-report`** :
    - `fetch` (`findMissionReportForAdmin`) : champs, destinataires, outils attendus et relevés manquants (`reportToolRows` du `05`) ;
    - `query` : `filters.missionId` requis, CRA de `findMissionForAdmin` ;
    - `create` : `data` = `missionId`, `month`, `phaseId`, `workedDays`, `recipientIds` facultatif (repris du CRA précédent à défaut) ;
    - `update` : `fields` prend l'une de deux formes, jamais un mélange :
      - champs du CRA : `workedDays`, `sentAt` (`null` l'efface), `content` (`null` l'efface), `phaseId`, `recipientIds` (liste complète, remplace les destinataires), au moins un ;
      - `{ reportSection: { heading, content } }` seul. Le titre visé est une section `#` du gabarit du `05` ou une sous-section `## Semaine <n> …` : `replaceReportSection` (`src/lib/missions/report-sections.ts`, pur) remplace son corps seul ; pour une semaine, il retrouve la semaine de ce numéro dans les `monthWorkWeeks` du mois du CRA (`week_not_in_month` sinon) et délègue à `insertWeekSection` du `05`, qui remplace la section existante ou l'insère à sa place chronologique sous « Prestations réalisées », sous le titre `weekHeading` ; un titre `#` absent est refusé (`section_not_found`). Un contenu vide part du gabarit du `05` (`ACTIVITY_REPORT_TEMPLATE`) avant le remplacement. `resolveDetailsSection` du CRM ne découpe que les titres `#`, d'où cette fonction propre au CRA. L'écriture passe par `replaceActivityReportSection(id, section)`, ajoutée à `src/server/missions/activity-reports.ts` : lecture, remplacement et écriture sous `lockRow` sans version, comme `replaceWorkstreamDetailsSection` du `02`.
  - **`workstream`** :
    - `search` sur le titre ;
    - `fetch` = `findWorkstreamForAdmin` ;
    - `query` : `filters.missionId` requis, puis `status` ou `period` ;
    - `create` : `data` = `missionId` et les champs de `WorkstreamInput` du `02` (priorité requise, au moins un type, `status` facultatif, `BACKLOG` à défaut, gabarit des détails posé par le domaine) ;
    - `update` : `detailsSection` à la racine pour une section des détails ; `fields` prend l'une de trois formes :
      - champs de `WorkstreamInput` en patch, `status` compris (un `fields` réduit à `status` passe par `setWorkstreamStatus`, sans version, comme le board ; sinon `updateWorkstream` sans version) ;
      - `{ link: <id d'un chantier de la même mission> }` seul ;
      - `{ unlink: <id> }` seul.
  - **`workstream-task`** : `create` : `data` = `workstreamId`, `label`, `group`, `ticketRef`, `ticketUrl` ; `update` : `fields` = `label`, `group`, `ticketRef`, `ticketUrl` (`null` efface), ou `{ done }` seul (`true` pose la date du jour, `false` l'efface).
  - **`workstream-deliverable`** : `create` : `data` = `workstreamId`, `label`, `group`, `status`, avec au plus un de `url` et `reference` ; `update` : `fields` = ces champs sauf `workstreamId` (statut avec sa date posée par le domaine). Le dépôt d'un fichier reste dans l'écran.
  - **`workstream-open-point`** : `create` : `data` = `workstreamId`, `text`, `openedOn` facultative jamais future ; `update` : `fields` = `{ text }`, ou `{ resolved: true, resolution? }`, ou `{ resolved: false }` pour rouvrir, jamais `text` avec `resolved`.
  - **`workstream-note`** : `create` : `data` = `workstreamId`, `text`, `date` (aujourd'hui par défaut) ; `update` : `fields` = `text`, `date`.
  - Les éléments d'un chantier n'ont pas de `search` utile (`search` rend `[]`) : ils se trouvent par le `fetch` de leur chantier, documenté dans le texte de `missions_search`. Leur `fetch` lit l'élément par id avec l'id de son chantier, leur `query` liste les éléments d'un chantier (`filters.workstreamId` requis), par deux lectures ajoutées à `src/server/queries/workstreams.ts`. Le `workstreamId` est requis à la création et ne change pas à la mise à jour.
  - Aucune suppression ni aucun dépôt de fichier, par aucune entité.
- **Lectures des éléments d'une période** : `missions_query` sur `workstream` accepte `filters.period` (`from`, `to` en « AAAA-MM-JJ »), qui s'ajoute au `missionId` requis. La réponse est alors `{ rows, total }` avec, par chantier, les notes, les livrables avancés et les points ouverts de la période (lignes de `findWorkstreamItemsInPeriod` du `02`). C'est la lecture de la revue de la semaine et du CRA.
- **Clés d'API** : `missions` apparaît dans les domaines cochables de `/admin/cles-api` (`MCP_DOMAIN_OPTIONS`). Une clé sans ce domaine reçoit `403` sur `/api/mcp/missions` (`forbidden`), comme pour les autres domaines.
- **Contexte de page de l'assistant** : aujourd'hui l'entité se déduit du seul chemin (`ENTITY_PATHS`). Une page de mission montre pourtant plusieurs sortes de fiches : la mission, un chantier, un CRA, une phase.
  - La fiche publiée porte son entité, sur deux niveaux dans `page-record.tsx` : une fiche de page (`publishPage(id, entity)`, la mission choisie) et une fiche de détail par-dessus (`publish(id, entity?)` par `useRowDetail`, `entity` en option), effacée à la fermeture du détail. Le contexte rend la fiche de détail si elle existe, sinon la fiche de page.
  - Effacer la fiche de détail à sa fermeture vaut pour toutes les pages : une fiche du CRM fermée ne reste plus dans le contexte de l'assistant (aujourd'hui, elle y reste jusqu'au changement de page).
  - `AssistantThread` l'envoie en `detailEntity`, validé contre la liste fermée des entités MCP connues (`src/lib/schemas/assistant.ts`) puis lu par `sendMessage` (`src/server/assistant/turns.ts`), qui le passe à `pageContextLine` avec `pathname` et `detailId` : sans cette lecture, la ligne reçue par l'agent resterait celle du chemin seul.
  - `pageContextLine` donne la priorité à l'entité publiée, à défaut celle du chemin.
  - Sur les pages « Suivi mission » : `MissionRecordPublisher`, rendu par la page Mission et par la page CRA, publie la mission choisie en fiche de page (`mission`, id de l'opportunité acceptée), qu'elle soit seule ou non : `MissionSelect` ne se rend que pour plusieurs missions et ne convient pas. Le détail d'un chantier publie `workstream`, celui d'un CRA `activity-report`, celui d'une phase `phase`.
  - L'assistant ne lit ces fiches qu'une fois le domaine `missions` ouvert à ses sessions (sub-project 08) ; avant, la ligne de contexte est juste, sans outil pour la suivre.
  - `ENTITY_PATHS` gagne `{ path: ADMIN_MISSIONS_PATH, entity: "mission" }`.
- **Registre** (Traitement 7) : la finalité couvre déjà l'exécution des missions (spec 01). Le texte des destinataires ajoute que les sessions d'`agent-os` et l'assistant lisent et mettent à jour les fiches du suivi de mission par ces outils : contacts destinataires des CRA, notes et points des chantiers. Anthropic en est destinataire au même titre que pour le CRM.
- **Tests** (`.claude/rules/modelcontextprotocol-server/*`, `.claude/rules/nextjs/tests.md`, `.claude/rules/vitest/setup.md`) : un test d'intégration par client MCP en mémoire, sur la base de test, comme `src/server/mcp/crm/tools.integration.test.ts` et l'instantané de `tools/list`.
- **Logs** : `mcp:request` porte déjà `domain` ; les écritures loggent leur `event` de domaine du `01` et du `02`, ids seulement (`.claude/rules/pino/usage.md`).

## Acceptance criteria

### Scénario 1 : trouver une mission
**GIVEN** la mission acceptée d'Acme via Globex et une opportunité en process d'Initech
**WHEN** un agent appelle `missions_search` avec « acme »
**THEN** il reçoit la mission d'Acme (entité `mission`) et rien pour Initech

### Scénario 2 : chantier créé et tâche cochée
**GIVEN** la mission d'Acme
**WHEN** l'agent crée le chantier « Refonte du moteur de recherche » (priorité Haute, type Architecture), y ajoute une tâche, puis la passe `done: true`
**THEN** `missions_fetch` du chantier montre ses détails au gabarit, la tâche faite à la date du jour et le compteur « 1 sur 1 »

### Scénario 3 : point ouvert résolu
**GIVEN** un point ouvert du chantier
**WHEN** l'agent le met à jour avec `resolved: true` et une résolution
**THEN** le point passe dans les points résolus avec sa date et sa résolution

### Scénario 4 : section d'un CRA
**GIVEN** le CRA de mars dont le contenu porte les semaines 9 et 10
**WHEN** l'agent remplace la section « Semaine 10 : 08 au 12/03 »
**THEN** seule cette section change, la semaine 9 reste identique

### Scénario 5 : clé sans le domaine
**GIVEN** une clé d'API limitée au domaine `crm`
**WHEN** elle appelle `/api/mcp/missions`
**THEN** la réponse est `403`

### Scénario 6 : contexte de page
**GIVEN** le détail du chantier ouvert sur la page Mission d'Acme
**WHEN** l'admin écrit à l'assistant
**THEN** la ligne de contexte nomme « fiche workstream `<id>` » et « fiche mission `<id>` » une fois le détail fermé

## Tests à écrire

### Integration
- `src/server/queries/missions.integration.test.ts` (ajouts) :
  - missions acceptées listées avec leur `ongoing`, opportunité non acceptée et mission sans client ni intermédiaire absentes
  - une mission lue par id ; opportunité non acceptée : `null`
  - phase et CRA lus par id avec l'id de leur mission ; id inconnu : `null`
- `src/server/mcp/missions/tools.integration.test.ts` :
  - recherche d'une mission par son client, opportunité non acceptée absente
  - phases et CRA d'une mission rendus par `missions_query`, `missionId` requis
  - création d'un chantier sans type refusée avec un message qui le dit ; création valide avec le gabarit des détails
  - tâche cochée et décochée, livrable passé `FAIT` avec sa date, point résolu puis rouvert, note datée par défaut
  - section d'une semaine du contenu d'un CRA remplacée seule ; section absente refusée
  - `reportSection` avec un autre champ de `fields`, `done` avec un autre champ, `resolved` avec `text` : refusés sans écrire
  - éléments d'une période rendus par `missions_query` (`filters.period`)
  - `missions_create` sur `mission` refusé avec le renvoi au CRM
  - instantané de `tools/list`
- `src/app/api/mcp/[domain]/route.integration.test.ts` (ajout) :
  - `/api/mcp/missions` sans clé `401`, avec une clé sans le domaine `403`
- `src/server/assistant/turns.integration.test.ts` (ajout) :
  - la ligne de contexte envoyée à agent-os porte l'entité publiée (`detailEntity`) à la place de celle du chemin

### Unit
- `src/lib/missions/report-sections.test.ts` :
  - sous-section d'une semaine remplacée seule, semaine absente insérée dans l'ordre, section `#` remplacée, titre `#` absent refusé, semaine hors du mois du CRA refusée
- `src/lib/assistant/page-context.test.ts` (ajouts) :
  - fiche de détail prioritaire sur la fiche de page, fiche de page après fermeture du détail ; entité publiée prioritaire sur celle du chemin ; fiche publiée sans entité sur `/admin/missions/<id entreprise>` : « fiche mission »
- `src/lib/schemas/assistant.test.ts` (ajouts) :
  - `detailEntity` hors liste refusé, absent admis

## Edge cases

- **Mission sans client ni intermédiaire** : absente de `search` et de `query`, comme du menu (spec 01).
- **Phase créée par un agent qui chevauche une autre** : `phase_overlap` rendu en erreur qui demande de vérifier les dates par `missions_fetch` de la mission.
- **Statut d'un chantier changé par l'admin et par un agent en même temps** : le dernier gagne, sans version, comme le board (spec 02).
- **Tâche cochée deux fois** : même état, aucune erreur (spec 02).
- **Écran et agent sur la même fiche** : l'écran garde sa version et refuse une écriture périmée (`stale`) ; un agent écrit sans version et passe.

## Architectural decisions

### Décision : entité publiée par la page pour l'assistant

**Options envisagées :**
- **A. La fiche publiée porte son entité** : la page de mission dit si le détail ouvert est un chantier, un CRA ou une phase.
- **B. Entité déduite du chemin seul** : une seule entité par chemin, fausse dès qu'un détail d'une autre sorte s'ouvre sur la page de mission.

**Choix : A**

**Rationale :**
- La page Mission montre quatre sortes de fiches ; l'assistant doit savoir laquelle est ouverte pour appeler le bon `missions_fetch`.
- Les pages du CRM gardent leur comportement : sans entité publiée, celle du chemin s'applique.
