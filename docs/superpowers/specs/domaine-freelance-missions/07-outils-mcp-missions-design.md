---
feature: "Feature 5 : Domaine freelance Missions"
subproject: "outils-mcp-missions"
goal: "Exposer aux agents le domaine missions (missions, phases, CRA, chantiers et leurs éléments) par les outils MCP génériques, suppression et dépôt de fichiers compris, et faire connaître à l'assistant la fiche de mission ouverte."
status: "implemented"
complexity: "L"
tdd_scope: "partial"
execution: "inline"
model: "sonnet"
effort: "medium"
depends_on: ["01-phases-cra-donnees-design.md", "02-chantiers-donnees-design.md", "03-ecran-mission-phases-design.md", "04-ecran-chantiers-design.md", "05-onglet-cra-design.md"]
date: "2026-12-11"
---

# Outils MCP du domaine missions

## Scope

Couvre :
- le serveur MCP `/api/mcp/missions` sur le socle générique (`missions_search`, `missions_fetch`, `missions_query`, `missions_create`, `missions_update`, `missions_delete`, `missions_upload`) et ses entités ;
- la suppression par un agent d'une phase, d'un CRA non envoyé, d'un chantier vide et des éléments d'un chantier, et le dépôt du fichier d'un livrable, d'une pièce contractuelle ou d'un document de CRA, obtenus du socle de la Feature 3 (sub-projects 08 et 09, cf. § Dependencies) ;
- les gardes que `crm_delete` attend du domaine missions : entreprise, contact, opportunité, lead ;
- le domaine `missions` coché sur une clé d'API ;
- le contexte de page de l'assistant pour les écrans « Suivi mission » ;
- le registre des traitements pour ce que les sessions d'agents lisent du suivi de mission.

Exclut :
- les playbooks et l'ouverture du domaine aux sessions d'`agent-os` (08) ;
- les jobs (09).

### État livré

À la fin de ce sub-project, on peut faire passer le test d'intégration MCP qui, avec une clé du domaine `missions` :
- trouve une mission par le nom de son client ;
- crée un chantier et y coche une tâche ;
- résout un point ouvert ;
- remplace la section d'une semaine du contenu d'un CRA ;
- supprime une tâche avec son libellé exact, voit un CRA envoyé refusé, puis dépose un PDF sur un livrable par la commande que rend `missions_upload`.

## Dependencies

- `01-phases-cra-donnees-design.md` : modèles, fonctions de domaine des phases et des CRA, `ClientMission`, `findWorkstreamItemsInPeriod` du 02 relu par le CRA.
- `02-chantiers-donnees-design.md` : fonctions de domaine du chantier et de ses éléments, `findWorkstreamForAdmin`, `resolveDetailsSection` pour les détails.
- `03-ecran-mission-phases-design.md` : page Mission, `loadMissionPage` et sa mission choisie, dont l'id se publie pour l'assistant ; détail d'une phase.
- `04-ecran-chantiers-design.md` : détail d'un chantier, qui publie son id.
- `05-onglet-cra-design.md` : page CRA, gabarit du contenu d'un CRA, `monthWorkWeeks`, `weekHeading` et `insertWeekSection` (insertion ou remplacement d'une section de semaine), détail d'un CRA.

**Prérequis hors feature** (absents de `depends_on`, qui ne cite que des specs de cette feature) : sub-projects livrés de la Feature 3 « Outils de l'app pour les agents » (`docs/superpowers/specs/outils-de-l-app-pour-les-agents/`) :

- `08-suppression-et-depot-portfolio-design.md` : socle `<domaine>_delete` (`deleteRecord`, `deleteSchemaOf`, `CascadeItem`) et `<domaine>_upload` (`DomainUploads`, tickets, route `PUT /api/mcp/uploads/<ticket>`, `attachOrDiscard`), garde des écritures du dépôt des skills.
- `09-suppression-et-depot-crm-design.md` : `crm_delete`, dont `company_in_use`, `deleteLead`, `deleteContact` et `deleteOpportunity` (`has_mission_data`), que ce sub-project complète des données de mission.

## Files touched

- **À créer** : `src/server/mcp/missions/domain.ts` (textes des sept outils, `detailsSectionDescription` réservé aux chantiers)
- **À créer** : `src/server/mcp/missions/registry.ts`
- **À créer** : `src/server/mcp/missions/uploads.ts` (cibles de dépôt du domaine : livrable, pièce contractuelle, document de CRA)
- **À créer** : `src/server/mcp/missions/delete-refusals.ts` (refus propres aux agents des suppressions du domaine)
- **À modifier** : `src/server/mcp/upload/registry.ts` (`uploadsOf` couvre `missions`)
- **À créer** : `src/server/mcp/missions/invalidate.ts` (`revalidateMissionPages`, appelée par toute écriture du domaine)
- **À créer** : `src/server/mcp/missions/entities/mission.ts`
- **À créer** : `src/server/mcp/missions/entities/phase.ts`
- **À créer** : `src/server/mcp/missions/entities/contract-document.ts`
- **À créer** : `src/server/mcp/missions/entities/activity-report.ts`
- **À créer** : `src/server/mcp/missions/entities/workstream.ts`
- **À créer** : `src/server/mcp/missions/entities/workstream-task.ts`
- **À créer** : `src/server/mcp/missions/entities/workstream-deliverable.ts`
- **À créer** : `src/server/mcp/missions/entities/workstream-open-point.ts`
- **À créer** : `src/server/mcp/missions/entities/workstream-note.ts`
- **À créer** : `src/server/mcp/missions/tools.integration.test.ts`
- **À créer** : `src/server/mcp/missions/uploads.integration.test.ts`
- **À créer** : `src/server/mcp/missions/tools-list.snapshot.json`
- **À modifier** : `src/lib/mcp-domains.ts` (`missions`, libellé « Missions »)
- **À modifier** : `src/server/mcp/server.ts` (domaine `missions`, ses instructions)
- **À modifier** : `src/app/api/mcp/[domain]/route.integration.test.ts` (domaine `missions` refusé sans clé du domaine)
- **À modifier** : `src/components/features/admin/detail/page-record.tsx` (la fiche publiée porte son entité)
- **À modifier** : `src/components/features/admin/detail/page-record.tsx` et `src/components/features/admin/detail/page-record.test.tsx` (fiche de page et dernière fiche de détail)
- **À modifier** : `src/components/features/admin/detail/use-row-detail.tsx` (entité passée à la publication)
- **À modifier** : `src/components/features/admin/assistant/AssistantThread.tsx` (envoie la fiche de détail avec son entité et la fiche de page)
- **À modifier** : `src/lib/schemas/assistant.ts` et `src/lib/schemas/assistant.test.ts` (`detailEntity`, `pageRecord`)
- **À modifier** : `src/lib/assistant/page-context.ts` et `src/lib/assistant/page-context.test.ts` (fiche de page puis fiche de détail, entité publiée prioritaire, chemins « Suivi mission »)
- **À modifier** : `src/server/assistant/turns.ts` (`sendMessage` lit `detailEntity` et `pageRecord` de l'entrée validée et les passe à `pageContextLine`) et `src/server/assistant/turns.integration.test.ts` (ajout)
- **À créer** : `src/components/features/admin/missions/MissionRecordPublisher.tsx` (composant client sans rendu : publie la mission choisie en fiche de page)
- **À modifier** : `src/app/admin/(protected)/missions/[companyId]/page.tsx` et `src/app/admin/(protected)/missions/[companyId]/cra/page.tsx` (chacune rend `MissionRecordPublisher` pour `page.mission.id`, que la mission soit seule ou non)
- **À modifier** : `src/components/features/admin/missions/PhasesCard.tsx`, `src/components/features/admin/missions/workstreams/WorkstreamsCard.tsx`, `src/components/features/admin/missions/cra/ActivityReportsCard.tsx` (entité passée à `useRowDetail`)
- **À modifier** : `src/server/missions/activity-reports.ts` (`replaceActivityReportSection` ; `deleteActivityReport` rend les clés de fichier emportées)
- **À modifier** : `src/server/missions/workstream-deliverables.ts` (`deleteDeliverable` rend la clé du fichier retiré)
- **À modifier** : `src/server/missions/workstreams.ts` (`deleteWorkstream` rend les liens et les clés de fichier emportés)
- **À modifier** : `src/server/missions/contract-documents.ts` (`attachContractDocumentFile` : fichier d'une pièce existante, sans version, ancien fichier retiré après le commit)
- **À modifier** : `src/server/queries/missions.ts` (lectures des missions, phases et CRA par id : `findMissionRowsForAdmin`, `findMissionForAdmin`, `findMissionPhaseForAdmin`, `findMissionReportForAdmin`)
- **À modifier** : `src/server/queries/workstreams.ts` (lecture d'un élément par id et des éléments d'un chantier)
- **À modifier** : `src/server/queries/missions.integration.test.ts`, `src/server/queries/workstreams.integration.test.ts`, `src/server/missions/activity-reports.integration.test.ts`, `src/server/missions/workstream-deliverables.integration.test.ts`, `src/server/missions/workstreams.integration.test.ts`, `src/server/missions/contract-documents.integration.test.ts` (ajouts)
- **À modifier** : `src/app/api/mcp/uploads/[ticket]/route.integration.test.ts` (ajout : cible du domaine `missions`)
- **À créer** : `src/lib/missions/report-sections.ts` (remplacement d'une section `#` ou d'une sous-section `##` du contenu d'un CRA)
- **À créer** : `src/lib/missions/report-sections.test.ts`

Gardes que `crm_delete` attend du domaine missions :

- **À modifier** : `src/server/queries/companies.ts` (`findCompanyDeletionFacts` rend aussi les pièces contractuelles de l'entreprise et les phases dont elle est cocontractante) et `src/server/queries/companies.integration.test.ts` (ajout)
- **À modifier** : `src/server/crm/companies.ts` (`company_in_use` nomme aussi pièces et phases) et `src/server/crm/companies.integration.test.ts` (ajout)
- **À modifier** : `src/lib/crm/companies.ts` et `src/lib/crm/companies.test.ts` (`companyDeletionCauses`, `companyInUseReason`)
- **À modifier** : `src/server/actions/companies.ts`, `src/server/actions/companies.types.ts`, `src/server/actions/companies.test.ts` et `src/components/features/admin/companies/DeleteCompanyDialog.tsx` (l'état du refus porte pièces et phases, l'écran les nomme)
- **À modifier** : `src/server/queries/contacts.ts` (`findContactDeletionFacts` compte les CRA dont la personne est destinataire ; ses tests sont dans `src/server/crm/contacts.integration.test.ts`)
- **À modifier** : `src/server/crm/person-guards.ts` (`deletePersonIfRoleless` garde la personne destinataire d'un CRA envoyé), `src/server/crm/leads.integration.test.ts` et `src/server/crm/contacts.integration.test.ts` (ajouts)
- **À modifier** : `src/server/mcp/crm/delete-refusals.ts` et `src/server/mcp/crm/delete-refusals.test.ts` (refus d'une entreprise : pièces et phases ; refus d'un contact destinataire d'un CRA)
- **À modifier** : `src/server/mcp/crm/entities/company.ts` (message `company_in_use` sans cause lisible retiré, `docs.delete`), `src/server/mcp/crm/entities/contact.ts` (`docs.delete`), `src/server/mcp/crm/entities/opportunity.ts` (messages de `has_mission_data` : chantiers nommés)
- **À modifier** : `src/server/mcp/crm/tools-list.snapshot.json`, `src/server/mcp/crm/tools.integration.test.ts` (ajouts)
- **À modifier** : `docs/registre-traitements.md` (Traitement 7 : sessions d'agents sur les fiches du suivi de mission)
- **À modifier** : `docs/PRODUCTION.md` (smoke test et rotation de clé avec le domaine `missions`, dépôt de fichiers du domaine, via le skill `production-doc`)
- **À modifier** : `.claude/skills/verify/SKILL.md` (flux `missions_delete` et `missions_upload`)

## Architecture approach

- **Socle générique** (ADR-025, `.claude/rules/modelcontextprotocol-server/*`) : un domaine = une adresse `/api/mcp/<domaine>`, sept outils préfixés (`search`, `fetch`, `query`, `create`, `update`, `delete`, `upload`), des entités déclarées par `defineEntity` et rangées par `entityTable`. Le domaine `missions` rejoint `MCP_DOMAINS` et `buildServer`, avec ses instructions : « Freelance missions of this app (an accepted opportunity and its follow-up), entities: … ».
  - Toute écriture appelle les fonctions de domaine du `01` et du `02` (`DomainResult`, verrous, gabarits, dates posées par le domaine) : un outil n'écrit jamais Prisma lui-même.
  - Un outil envoie un patch (champ absent inchangé, `null` qui efface) sans version : les fonctions de mise à jour du `01` et du `02` ont la forme de `updateOpportunity` du CRM, `update<Entité>(id, patch, expectedVersion?)`, fusion sous `lockRow`, version vérifiée seulement quand elle est fournie (l'écran la fournit toujours). Une écriture d'agent sans version gagne sur la précédente, comme dans le CRM.
  - Le schéma `fields` d'une entité est partiel (`.partial()`), ses champs effaçables sont `.nullable()` et jamais `.nullish()`, comme `opportunityEntity` du CRM : le patch parsé passe tel quel aux `Partial<…Input>` du `01` et du `02`.
  - **Forme de `missions_update`** : l'entrée racine du socle (`updateInputSchema` de `src/server/mcp/domain-tools.ts`, un `strictObject` de `entity`, `id`, `fields` et `detailsSection`) reste inchangée, le socle n'est pas étendu. Le domaine pose `detailsSectionDescription` comme le CRM, donc seul `workstream` accepte `detailsSection` (les autres entités le refusent par `updateSchemaWithoutDetailsOf`). Tout autre champ d'écriture (`recipientIds`, `reportSection`, `status`, `done`, `resolved`, `link`, `unlink`) est un champ de `fields` de son entité. Un appel écrit une seule chose : les champs qui appellent une fonction de domaine à part sont refusés avec un autre champ de `fields`, pour qu'aucun appel n'écrive à moitié (forme exacte par entité ci-dessous).
  - **Cache** : les lectures admin du domaine n'ont aucun `'use cache'`, donc aucun tag à invalider : `revalidateTag(tag, "max")`, seul permis dans un route handler, n'a rien à viser ; `updateTag` est réservé aux Server Actions (`.claude/rules/modelcontextprotocol-server/tools.md`, `nextjs/rendering-caching.md`). Ce qui s'applique est le `revalidatePath` que fait le CRM depuis ses outils, pour que les pages admin ouvertes se relisent : toute écriture réussie (création, mise à jour, suppression, dépôt) des huit entités appelle `revalidateMissionPages` (`src/server/mcp/missions/invalidate.ts`), soit `revalidatePath(ADMIN_ROOT, "layout")`, qui couvre les pages Mission et CRA, l'accueil (06) et le menu des clients actifs que change une phase (03). Elle est passée à `writeRecord` et à `deleteRecord` comme `invalidate`, et appelée par `store` de chaque cible de dépôt.
  - La confirmation d'une écriture (ADR-025) ne se pose pas au niveau de l'outil : les sessions d'`agent-os` passent chaque écriture du domaine par une proposition acceptée (BRAINSTORM § Feature 5), configurée au sub-project 08. Une suppression exige en plus que la Proposition acceptée nomme le libellé et l'id de l'appel, et un dépôt est une écriture comme une autre (garde livrée par la Feature 3, 08 ; sa mise en configuration globale est au sub-project 08 de cette feature). Les outils portent les mêmes annotations que ceux du CRM.
  - Un code d'erreur de domaine devient un `toolError` qui dit quoi faire ensuite, comme les entités du CRM.
- **Entités et opérations** (noms en anglais comme le CRM). Une mission se désigne par `missionId`, l'id de son opportunité acceptée. Les dates sont en « AAAA-MM-JJ », un mois en « AAAA-MM » :
  - **`mission`** : lecture seule, par les lectures de `src/server/queries/missions.ts` ajoutées pour ce sub-project (`findMissionRowsForAdmin(now)`, `findMissionForAdmin(opportunityId, now)`, `findMissionPhaseForAdmin(id, now)`, `findMissionReportForAdmin(id)`), le `01` n'exposant que `findClientMissionsForAdmin(companyId, now)` par entreprise : l'outil n'écrit jamais Prisma.
    - `search` sur le nom du client, de l'intermédiaire et le titre de l'opportunité acceptée (`findMissionRowsForAdmin`) ;
    - `fetch` (`findMissionForAdmin` et `findMissionWorkstreamsForAdmin` du `02`) : client, intermédiaire, période, phases, chantiers (titre, statut, avancement), CRA réduits à mois, phase, jours et date d'envoi ;
    - `query` : filtre `ongoing`, lignes de `findMissionRowsForAdmin` ;
    - `create` et `update` répondent une erreur qui renvoie au CRM (`crm_update` sur l'opportunité).
  - **`phase`** : `fetch` (`findMissionPhaseForAdmin`), `query` (`filters.missionId` requis, phases de `findMissionForAdmin`), `create` et `update` des champs du `01`. Le fichier de sa pièce se dépose par `missions_upload`.
    - `create` : `data` = `missionId`, `label`, `contractorId`, `startDate`, `endDate`, `dailyRate`, `soldDays`, `documentId` facultatif (pièce existante) ;
    - `update` : `fields` = ces champs sauf `missionId`, tous facultatifs, `documentId: null` détache la pièce.
  - **`contract-document`** : la pièce se crée d'abord, puis se rattache à sa phase par `documentId` et reçoit son fichier par `missions_upload`.
    - `fetch` et `query` (`filters.missionId` requis) : pièces des entreprises de la mission, rattachées ou non à une phase ;
    - `create` : `data` = `companyId`, `kind`, `reference` et `signedAt` facultatifs ;
    - `update` : `fields` = `kind`, `reference`, `signedAt`, sans version ; l'entreprise d'une pièce ne change pas ;
    - aucune suppression : elle reste à l'admin.
  - **`activity-report`** :
    - `fetch` (`findMissionReportForAdmin`) : champs, destinataires, outils attendus et relevés manquants (`reportToolRows` du `05`) ;
    - `query` : `filters.missionId` requis, CRA de `findMissionForAdmin` ;
    - `create` : `data` = `missionId`, `month`, `phaseId`, `workedDays`, `recipientIds` facultatif (repris du CRA précédent à défaut) ;
    - `update` : `fields` prend l'une de deux formes, jamais un mélange :
      - champs du CRA : `workedDays`, `sentAt`, `content` (`null` l'efface), `phaseId`, `recipientIds` (liste complète, remplace les destinataires), au moins un ;
      - `{ reportSection: { heading, content } }` seul. Le titre visé est une section `#` du gabarit du `05` ou une sous-section `## Semaine <n> …` : `replaceReportSection` (`src/lib/missions/report-sections.ts`, pur) remplace son corps seul ; pour une semaine, il retrouve la semaine de ce numéro dans les `monthWorkWeeks` du mois du CRA (`week_not_in_month` sinon) et délègue à `insertWeekSection` du `05`, qui remplace la section existante ou l'insère à sa place chronologique sous « Prestations réalisées », sous le titre `weekHeading` ; un titre `#` absent est refusé (`section_not_found`). Un contenu vide part du gabarit du `05` (`ACTIVITY_REPORT_TEMPLATE`) avant le remplacement. `resolveDetailsSection` du CRM ne découpe que les titres `#`, d'où cette fonction propre au CRA. L'écriture passe par `replaceActivityReportSection(id, section)`, ajoutée à `src/server/missions/activity-reports.ts` : lecture, remplacement et écriture sous `lockRow` sans version, comme `replaceWorkstreamDetailsSection` du `02`.
  - **`workstream`** :
    - `search` sur le titre ;
    - `fetch` = `findWorkstreamForAdmin` ;
    - `query` : `filters.missionId` requis, puis `status` ou `period` ;
    - `create` : `data` = `missionId` et les champs de `WorkstreamInput` du `02` (priorité requise, au moins un type, `status` facultatif, `BACKLOG` à défaut) ; `details` : l'outil pose `WORKSTREAM_DETAILS_TEMPLATE` (`src/lib/missions/workstreams.ts`) quand l'appel n'envoie aucun détail (`data.details === undefined`), `null` crée sans détails, comme `src/server/mcp/crm/entities/company.ts` ; le domaine garde `details` tel quel (spec 02) ;
    - `update` : `detailsSection` à la racine pour une section des détails ; `fields` prend l'une de trois formes :
      - champs de `WorkstreamInput` en patch, `status` compris (un `fields` réduit à `status` passe par `setWorkstreamStatus`, sans version, comme le board ; sinon `updateWorkstream` sans version) ;
      - `{ link: <id d'un chantier de la même mission> }` seul ;
      - `{ unlink: <id> }` seul.
  - **`workstream-task`** : `create` : `data` = `workstreamId`, `label`, `group`, `ticketRef`, `ticketUrl` ; `update` : `fields` = `label`, `group`, `ticketRef`, `ticketUrl` (`null` efface), ou `{ done }` seul (`true` pose la date du jour, `false` l'efface).
  - **`workstream-deliverable`** : `create` : `data` = `workstreamId`, `label`, `group`, `status`, avec au plus un de `url` et `reference` ; `update` : `fields` = ces champs sauf `workstreamId` (statut avec sa date posée par le domaine). Le fichier d'un livrable se dépose par `missions_upload`.
  - **`workstream-open-point`** : `create` : `data` = `workstreamId`, `text`, `openedOn` facultative jamais future ; `update` : `fields` = `{ text }`, ou `{ resolved: true, resolution? }`, ou `{ resolved: false }` pour rouvrir, jamais `text` avec `resolved`.
  - **`workstream-note`** : `create` : `data` = `workstreamId`, `text`, `date` (aujourd'hui par défaut) ; `update` : `fields` = `text`, `date`.
  - Les éléments d'un chantier n'ont pas de `search` utile (`search` rend `[]`) : ils se trouvent par le `fetch` de leur chantier, documenté dans le texte de `missions_search`. Leur `fetch` lit l'élément par id avec l'id de son chantier, leur `query` liste les éléments d'un chantier (`filters.workstreamId` requis), par deux lectures ajoutées à `src/server/queries/workstreams.ts`. Le `workstreamId` est requis à la création et ne change pas à la mise à jour.
  - **Suppression** (`missions_delete`, socle de la Feature 3 (08) : entrée `{ entity, id, label }` par `deleteSchemaOf`, comparaison par `deleteRecord`) : l'enum `entity` ne porte que les entités qui fournissent une suppression, les autres n'y entrent pas. Le libellé est celui de la fiche, comparé tel quel après `trim` avant toute suppression : le libellé de `missions_search` pour un chantier ; pour les entités sans recherche, le champ lisible que rendent `fetch` et `query` (`label` d'une phase, d'une tâche ou d'un livrable ; mois « AAAA-MM » d'un CRA ; `text` d'un point ouvert ou d'une note). La ligne de Proposition qui l'autorise est « - <Entité> : supprimer « <libellé> » (<id>) ». Les fonctions de domaine existent déjà ; la réponse est `{ deleted: { entity, id, label }, cascade }` :
    - `mission` : jamais supprimée, hors de l'enum (une opportunité acceptée ne se supprime pas ; `crm_delete` la refuse par son statut) ;
    - `phase` : refusée si elle a des CRA (`has_activity_reports`, garde de structure de `deleteMissionPhase`, valable pour l'admin), le message dit de déplacer chaque CRA (`missions_update`, `phaseId`) ou de le supprimer d'abord ;
    - `activity-report` : refus d'agent tant que `sentAt` est posé (un CRA envoyé se garde 10 ans, registre Traitement 7) ; un CRA non envoyé se supprime, ses documents partent avec lui, leurs fichiers retirés de R2 après le commit et rendus en cascade (`file`) ;
    - `workstream` : refus d'agent s'il contient des tâches, des livrables, des notes ou des points ouverts, le message dit de le passer `ABANDONNE` par `missions_update` ; un chantier vide se supprime, ses liens partent avec lui et sont rendus en cascade ;
    - `workstream-task`, `workstream-open-point`, `workstream-note` : supprimables sans autre règle ;
    - `workstream-deliverable` : supprimable, son fichier part de R2 après le commit et est rendu en cascade (`file`) ;
    - les refus propres aux agents vivent dans `current` de l'entité (`src/server/mcp/missions/delete-refusals.ts`, comme `src/server/mcp/crm/delete-refusals.ts`) ; l'admin garde la suppression d'un CRA envoyé et d'un chantier non vide (décision du propriétaire du 2026-12-11 pour la Feature 3 : les règles des agents s'ajoutent, l'admin garde son pouvoir).
  - **Dépôt** (`missions_upload`, `DomainUploads` du socle : ticket à usage unique, route `PUT /api/mcp/uploads/<ticket>`, `src/server/mcp/missions/uploads.ts`). Types acceptés et taille : ceux du socle (`image/png`, `image/jpeg`, `image/webp`, `application/pdf`, plafond unique de fichier `MAX_FILE_BYTES` de `src/lib/file-limits.ts`, SVG refusé). Cibles, `entity` étant ici une valeur propre au dépôt :
    - `{ entity: "workstream-deliverable", id, slot: "file" }` : le fichier prend l'emplacement du livrable (lien et référence effacés, comme `attachDeliverableFile`), l'ancien fichier part de R2 après le commit ;
    - `{ entity: "contract-document", id, slot: "file" }` : fichier d'une pièce contractuelle, créée d'abord par `missions_create` ou trouvée par `missions_query` ; son ancien fichier part de R2 après le commit ;
    - `{ entity: "activity-report", id, slot: "document", name }` : document d'un CRA, `name` étant le nom d'un outil attendu du CRA (outils attendus de `missions_fetch`), qui remplace le document de cet outil (`depositActivityReportDocument`) ;
    - `check` valide la cible à l'émission du ticket (fiche, outil attendu, nom unique parmi ceux du client et du cocontractant) et `store` la relit au PUT (`target_gone`) ; l'objet est écrit dans le bucket admin sous `MISSION_FOLDER` par les fonctions de domaine existantes (`attachDeliverableFile`, `depositActivityReportDocument`) et par `attachContractDocumentFile`, auxquelles la cible passe les octets reçus sous forme de `File` ; un rattachement en échec retire l'objet (`attachOrDiscard`). Le nom affiché du fichier est construit par la cible (le ticket ne porte pas le nom du fichier local), sa clé reste celle des constructeurs de `src/lib/asset-keys.ts`.
  - **Aucune autre suppression ni aucun autre dépôt** : une pièce contractuelle, un document de CRA ou le seul fichier d'un livrable ne se suppriment pas par un agent.
- **Gardes que `crm_delete` attend du domaine missions** (Feature 3, 09) :
  - **entreprise** : `company_in_use` (garde de structure, admin compris) nomme aussi ses pièces contractuelles et les phases dont elle est cocontractante, lues avant la transaction par `findCompanyDeletionFacts` comme ses opportunités et ses projets. Le message de `crm_delete` donne l'outil qui détache : `missions_update` (`contractorId`) ou `missions_delete` pour une phase, l'admin pour une pièce (aucun outil de suppression). `DeleteCompanyDialog` nomme les mêmes causes, et le message de repli « donnée de mission » de `crm_delete` disparaît ;
  - **contact** : refus d'agent s'il est destinataire d'un CRA, envoyé ou non (`contactRefusal`, `findContactDeletionFacts`), le message dit de le retirer de `recipientIds` par `missions_update` pour un CRA non envoyé, un CRA envoyé gardant sa liste ;
  - **opportunité** : `has_mission_data` (phases, CRA ou chantiers) est déjà une garde de structure de `deleteOpportunity` et de `updateOpportunity`, et le refus d'agent sur `ACCEPTEE` est déjà posé par `opportunityRefusal` (Feature 3, 09). Reste à nommer les chantiers dans les messages de `has_mission_data` de `crm_delete` et de `crm_update`, qui ne citent que les phases et les CRA ;
  - **lead et contact** : `deletePersonIfRoleless` ne supprime plus la personne tant qu'elle est destinataire d'un CRA envoyé, pour que la cascade de la personne ne retire pas ses lignes de `_ActivityReportRecipients` d'un CRA envoyé : le rôle part (et ses signaux pour un lead), la personne reste sans rôle, `personRoleDeleted` rend `personRemoved` faux. Ses lignes d'un CRA non envoyé partent avec elle, comme avant.
- **Lectures des éléments d'une période** : `missions_query` sur `workstream` accepte `filters.period` (`from`, `to` en « AAAA-MM-JJ »), qui s'ajoute au `missionId` requis. La réponse est alors `{ rows, total }` avec, par chantier, les notes, les livrables avancés et les points ouverts de la période (lignes de `findWorkstreamItemsInPeriod` du `02`). C'est la lecture de la revue de la semaine et du CRA.
- **Clés d'API** : `missions` apparaît dans les domaines cochables de `/admin/cles-api` (`MCP_DOMAIN_OPTIONS`). Une clé sans ce domaine reçoit `403` sur `/api/mcp/missions` (`forbidden`), comme pour les autres domaines.
- **Contexte de page de l'assistant** : aujourd'hui l'entité se déduit du seul chemin (`ENTITY_PATHS`). Une page de mission montre pourtant plusieurs sortes de fiches : la mission, un chantier, un CRA, une phase.
  - La fiche publiée porte son entité, sur deux niveaux dans `page-record.tsx` : une fiche de page (`publishPage(id, entity)`, la mission choisie) et une fiche de détail par-dessus (`publish(id, entity?)` par `useRowDetail`, `entity` en option). Le contexte rend les deux : la fiche de page puis la fiche de détail.
  - La fiche de détail reste consultée après la fermeture du détail, comme sur les listes du CRM : la vue modale ne laisse pas écrire à l'assistant tant qu'elle est ouverte, une fiche effacée à la fermeture ne serait jamais lue. Une autre vue détail ouverte la remplace ; elle est oubliée quand sa ligne disparaît (supprimée, revalidée), quand la page publie une autre fiche de page (changement de mission) et au changement de page.
  - `AssistantThread` envoie l'entité de la fiche de détail en `detailEntity` et la fiche de page en `pageRecord` (`id` en uuid, `entity`), validés contre la liste fermée des entités MCP connues (`src/lib/schemas/assistant.ts`) puis lus par `sendMessage` (`src/server/assistant/turns.ts`), qui les passe à `pageContextLine` avec `pathname` et `detailId` : sans cette lecture, la ligne reçue par l'agent resterait celle du chemin seul.
  - `pageContextLine` nomme la fiche de page, puis la fiche de détail avec son entité publiée, à défaut celle du chemin.
  - Sur les pages « Suivi mission » : `MissionRecordPublisher`, rendu par la page Mission et par la page CRA, publie la mission choisie en fiche de page (`mission`, id de l'opportunité acceptée), qu'elle soit seule ou non : `MissionSelect` ne se rend que pour plusieurs missions et ne convient pas. Le détail d'un chantier publie `workstream`, celui d'un CRA `activity-report`, celui d'une phase `phase`.
  - L'assistant ne lit ces fiches qu'une fois le domaine `missions` ouvert à ses sessions (sub-project 08) ; avant, la ligne de contexte est juste, sans outil pour la suivre.
  - `ENTITY_PATHS` gagne `{ path: ADMIN_MISSIONS_PATH, entity: "mission" }`.
- **Registre** (Traitement 7) : la finalité couvre déjà l'exécution des missions (spec 01). Le texte des destinataires ajoute que les sessions d'`agent-os` et l'assistant lisent, mettent à jour et suppriment les fiches du suivi de mission, et y déposent des fichiers (livrables, pièces, documents de CRA), par ces outils : contacts destinataires des CRA, notes et points des chantiers. Anthropic en est destinataire au même titre que pour le CRM.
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
**GIVEN** le détail du chantier ouvert puis fermé sur la page Mission d'Acme
**WHEN** l'admin écrit à l'assistant
**THEN** la ligne de contexte nomme « fiche mission `<id>` » puis « fiche workstream `<id>` »
**AND** sur la page CRA de la même mission, elle ne nomme que « fiche mission `<id>` »

### Scénario 7 : supprimer un élément de chantier
**GIVEN** une tâche « Cadrer le périmètre » d'un chantier d'Acme
**WHEN** l'agent appelle `missions_delete { entity: "workstream-task", id, label: "Cadrer" }`, puis le même appel avec `label: "Cadrer le périmètre"`
**THEN** le premier ne supprime rien et rend le libellé attendu
**AND** le second supprime la tâche et rend `{ deleted: { entity: "workstream-task", id, label: "Cadrer le périmètre" }, cascade: [] }`

### Scénario 8 : livrable et fichier
**GIVEN** un livrable avec un fichier PDF sur R2
**WHEN** l'agent le supprime avec son libellé exact
**THEN** le livrable est supprimé en base puis son fichier est retiré de R2 après le commit
**AND** la cascade nomme le fichier

### Scénario 9 : phase, CRA et chantier refusés
**GIVEN** une phase qui porte un CRA, un CRA envoyé (`sentAt` posé) et un chantier qui contient une tâche
**WHEN** l'agent demande la suppression de chacun avec son libellé exact
**THEN** rien n'est supprimé
**AND** le refus de la phase dit de déplacer ou de supprimer le CRA d'abord, celui du CRA dit qu'un CRA envoyé se garde, celui du chantier dit de le passer `ABANDONNE`

### Scénario 10 : CRA non envoyé et chantier vide
**GIVEN** un CRA sans `sentAt` avec un document, et un chantier sans élément
**WHEN** l'agent les supprime avec leur libellé exact
**THEN** les deux sont supprimés et le fichier du document est retiré de R2
**AND** la cascade du CRA nomme le fichier

### Scénario 11 : dépôt du fichier d'un livrable
**GIVEN** un livrable avec une référence texte
**WHEN** l'agent appelle `missions_upload { entity: "workstream-deliverable", id, slot: "file", contentType: "application/pdf", size }` puis lance la commande rendue sur un PDF
**THEN** le livrable porte le fichier, sa référence est effacée et la page Mission se relit
**AND** un second PUT sur la même adresse répond `404`

### Scénario 12 : dépôt refusé à l'émission
**GIVEN** un CRA dont le client attend l'outil « Tempo » et un livrable absent
**WHEN** l'agent demande un ticket pour le document d'un outil que le CRA n'attend pas, pour un livrable inconnu, puis pour un SVG
**THEN** chaque appel est refusé sans créer de ticket, avec un message qui nomme la correction

### Scénario 13 : entreprise cocontractante
**GIVEN** l'entreprise Globex, cocontractante d'une phase et titulaire d'une pièce contractuelle
**WHEN** l'agent ou l'admin demande sa suppression
**THEN** rien n'est supprimé et le refus nomme la phase et la pièce
**AND** le message de l'agent donne l'outil qui détache la phase et dit que la pièce se retire dans l'admin

### Scénario 14 : personne destinataire d'un CRA
**GIVEN** un contact destinataire d'un CRA non envoyé, et un lead destinataire d'un CRA envoyé
**WHEN** l'agent demande la suppression du contact, puis celle du lead (rôle seul, conservation échue)
**THEN** le contact est refusé avec la liste des CRA et la consigne de le retirer de `recipientIds`
**AND** le lead est supprimé en tant que rôle, la personne reste sans rôle et le CRA envoyé garde sa ligne de destinataire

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
  - création d'un chantier sans `details` : gabarit posé par l'outil ; `details: null` : aucun détail ; texte fourni : gardé tel quel
  - `missions_delete` : `mission` absente de l'enum ; tâche, point ouvert et note supprimés avec leur libellé exact, libellé différent refusé sans rien supprimer (scénario 7)
  - `missions_delete` d'un livrable : fichier retiré de R2 après le commit, cascade `file` ; un échec R2 laisse la suppression et se logge (scénario 8)
  - `missions_delete` : phase avec CRA, CRA envoyé et chantier non vide refusés, chacun avec sa consigne ; CRA non envoyé et chantier vide supprimés avec leurs fichiers et leurs liens (scénarios 9 et 10)
  - instantané de `tools/list` (`missions_delete` et `missions_upload` compris)
- `src/server/mcp/missions/uploads.integration.test.ts` :
  - cibles, emplacements et types du domaine, aucun fichier fixe
  - fichier d'un livrable remplacé (référence effacée, ancien fichier retiré), pièce contractuelle remplacée, document de CRA déposé pour un outil attendu
  - cible disparue entre l'émission et le PUT : rien d'écrit ; rattachement en échec : objet retiré
  - refus à l'émission : outil non attendu, nom d'outil ambigu, livrable inconnu, SVG (scénario 12)
- `src/app/api/mcp/[domain]/route.integration.test.ts` (ajout) :
  - `/api/mcp/missions` sans clé `401`, avec une clé sans le domaine `403`
- `src/app/api/mcp/uploads/[ticket]/route.integration.test.ts` (ajout) :
  - dépôt du fichier d'un livrable par la route (scénario 11) : ticket consommé au premier PUT, objet écrit dans le bucket admin, rattachement
- `src/server/missions/*.integration.test.ts` (ajouts) :
  - `deleteActivityReport`, `deleteDeliverable` et `deleteWorkstream` rendent les fichiers et les liens emportés
  - `attachContractDocumentFile` remplace le fichier d'une pièce existante et retire l'ancien objet après le commit
- `src/server/crm/companies.integration.test.ts`, `src/server/queries/companies.integration.test.ts` (ajouts) :
  - `company_in_use` nomme les pièces contractuelles et les phases d'une entreprise cocontractante
- `src/server/crm/leads.integration.test.ts`, `src/server/crm/contacts.integration.test.ts` (ajouts) :
  - une personne destinataire d'un CRA envoyé reste sans rôle avec sa ligne de destinataire ; destinataire d'un CRA non envoyé : retirée de ses lignes avec la personne
- `src/server/mcp/crm/tools.integration.test.ts` (ajouts) :
  - `crm_delete` d'une entreprise cocontractante (scénario 13), d'un contact destinataire d'un CRA (scénario 14), d'une opportunité `ACCEPTEE` portant un chantier
- `src/server/assistant/turns.integration.test.ts` (ajout) :
  - la ligne de contexte envoyée à agent-os nomme la fiche de page (`pageRecord`) puis la fiche de détail avec l'entité publiée (`detailEntity`) à la place de celle du chemin

### Unit
- `src/lib/missions/report-sections.test.ts` :
  - sous-section d'une semaine remplacée seule, semaine absente insérée dans l'ordre, section `#` remplacée, titre `#` absent refusé, semaine hors du mois du CRA refusée
- `src/lib/assistant/page-context.test.ts` (ajouts) :
  - fiche de page seule, fiche de page puis fiche de détail ; entité publiée prioritaire sur celle du chemin ; fiche publiée sans entité sur `/admin/missions/<id entreprise>` : « fiche mission »
- `src/lib/schemas/assistant.test.ts` (ajouts) :
  - `detailEntity` hors liste refusé, absent admis ; `pageRecord` à id non uuid ou à entité hors liste refusé
- `src/components/features/admin/detail/page-record.test.tsx` :
  - fiche de détail gardée après fermeture et remplacée par la suivante ; oubliée quand sa ligne disparaît, quand une autre fiche de page est publiée et au changement de page ; gardée quand elle est publiée avant la fiche de page de la même mission
- `src/lib/crm/companies.test.ts` (ajouts) :
  - `companyDeletionCauses` et `companyInUseReason` nomment pièces et phases
- `src/server/mcp/crm/delete-refusals.test.ts` (ajouts) :
  - refus d'une entreprise : pièces et phases avec l'outil qui détache ; refus d'un contact destinataire d'un CRA, CRA envoyé et non envoyé distingués

## Edge cases

- **Mission sans client ni intermédiaire** : absente de `search` et de `query`, comme du menu (spec 01).
- **Phase créée par un agent qui chevauche une autre** : `phase_overlap` rendu en erreur qui demande de vérifier les dates par `missions_fetch` de la mission.
- **Statut d'un chantier changé par l'admin et par un agent en même temps** : le dernier gagne, sans version, comme le board (spec 02).
- **Tâche cochée deux fois** : même état, aucune erreur (spec 02).
- **Écran et agent sur la même fiche** : l'écran garde sa version et refuse une écriture périmée (`stale`) ; un agent écrit sans version et passe.
- **Libellé d'un point ouvert ou d'une note** : c'est son texte entier, comparé tel quel après `trim` ; l'agent le relit par `missions_fetch` du chantier avant de proposer la suppression.
- **CRA envoyé** : il est final. Un agent ne le modifie plus, ne le supprime pas et n'y dépose aucun document, l'admin garde la main.
- **CRA envoyé entre la Proposition et l'appel** : le refus d'agent relit `sentAt` au moment de l'appel, la Proposition acceptée ne le lève pas.
- **Pièce partagée par deux phases** : un dépôt remplace son fichier pour les deux, la pièce étant unique.
- **Outil de CRA homonyme chez le client et le cocontractant** : `name` désigne deux outils, l'émission du ticket est refusée avec la liste des outils attendus.
- **Fichier de livrable supprimé de R2 en échec** : la suppression en base reste, l'orphelin se logge en `warn` (comportement de l'admin).

## Architectural decisions

### Décision : entité publiée par la page pour l'assistant

**Options envisagées :**
- **A. La fiche publiée porte son entité** : la page de mission dit si le détail ouvert est un chantier, un CRA ou une phase.
- **B. Entité déduite du chemin seul** : une seule entité par chemin, fausse dès qu'un détail d'une autre sorte s'ouvre sur la page de mission.

**Choix : A**

**Rationale :**
- La page Mission montre quatre sortes de fiches ; l'assistant doit savoir laquelle est ouverte pour appeler le bon `missions_fetch`.
- Les pages du CRM gardent leur comportement : sans entité publiée, celle du chemin s'applique.

## Open questions

- [ ] Le socle de dépôt accepte `png`, `jpeg`, `webp` et `pdf`, le livrable accepte dans l'écran aussi `docx`, `xlsx`, `pptx`, `csv`, `txt` et `md`, au même plafond unique `MAX_FILE_BYTES` de `src/lib/file-limits.ts`. Un agent ne dépose donc que des images et des PDF : étendre les types du socle ou garder cette limite ?
- [ ] Un lead ou un contact supprimé qui est destinataire d'un CRA envoyé reste en base sans rôle (le CRA se garde 10 ans). Confirmer ce choix face à la purge des leads échus et à une demande d'effacement (Traitement 7).
