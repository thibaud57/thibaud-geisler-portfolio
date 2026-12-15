---
feature: "Feature 3 : Outils de l'app pour les agents"
subproject: "suppression-et-depot-crm"
goal: "Ouvrir crm_delete sur les entités du CRM sous les règles de rétention et d'opposition du registre, et permettre le dépôt d'un logo d'entreprise fourni par l'agent."
status: "implemented"
complexity: "L"
tdd_scope: "full"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["08-suppression-et-depot-portfolio-design.md"]
date: "2026-12-11"
---

# Suppression et dépôt de logo par les agents, domaine CRM

## Scope

Couvre `crm_delete` pour `company`, `lead`, `contact`, `opportunity`, `interview`, `prospecting-action`, `signal` et `weekly-review`, la sortie de leurs suppressions des Server Actions vers `src/server/crm/`, le refus des traces pendant la durée de conservation et leur purge une fois celle-ci échue, le filtre des leads échus dans `crm_query`, et `crm_upload` du logo d'une entreprise. Exclut `sourcing-candidate` (sa fiche est l'anti-doublon du sourcing, purgée à 18 mois), les gardes qui portent sur les données de mission (pièces, phases, comptes rendus d'activité, absentes de `develop`, ajoutées par le spec 07 des missions) et le relevé des suppressions par `agent-os`.

### État livré

À la fin de ce sub-project, on peut, depuis Claude Code sur le poste : voir `crm_delete` refuser un lead PERDU en cours de conservation en donnant sa date de fin, lister par `crm_query` les leads échus et en supprimer un, voir une entreprise liée refusée avec la liste de ses causes, et déposer par `curl` le logo d'une entreprise sur l'adresse rendue par `crm_upload`.

## Dependencies

- `08-suppression-et-depot-portfolio-design.md` (statut: draft) : socle `_delete` (`deleteRecord`, `CascadeItem`, `deleteSchemaOf`), socle `_upload` (tickets, route de dépôt, `DomainUploads`), `discardOrphanAssets`, garde du dépôt des skills

## Files touched

MCP :

- **À modifier** : `src/server/mcp/crm/domain.ts` (textes `delete` et `upload`, cibles de dépôt)
- **À créer** : `src/server/mcp/crm/uploads.ts` (cible `{ entity: "company", id, slot: "logo" }`)
- **À modifier** : `src/server/mcp/upload/registry.ts` (`uploadsOf` couvre `crm`)
- **À modifier** : `src/server/queries/companies.ts` (faits d'une suppression d'entreprise, partagés par le domaine et l'outil)
- **À modifier** : `src/server/mcp/crm/entities/company.ts`, `lead.ts`, `contact.ts`, `opportunity.ts`, `interview.ts`, `prospecting-action.ts`, `signal.ts`, `weekly-review.ts` (suppression de chaque entité ; filtre `retentionOver` du lead)
- **À modifier** : `src/server/mcp/crm/person-write-tool.ts` (textes de suppression d'une personne)
- **À modifier** : `src/server/mcp/crm/tools-list.snapshot.json`, `src/server/mcp/crm/tools.integration.test.ts`

Domaine et lectures :

- **À modifier** : `src/server/crm/companies.ts` (`deleteCompany`, garde de l'entreprise du propriétaire, entité légale, logo ; `setCompanyLogo`)
- **À modifier** : `src/server/crm/leads.ts` (`deleteLead`), `src/server/crm/contacts.ts` (`deleteContact`), `src/server/crm/opportunities.ts` (`deleteOpportunity`), `src/server/crm/interviews.ts` (`deleteInterview`), `src/server/crm/prospecting-actions.ts` (`deleteProspectingAction`), `src/server/crm/signals.ts` (`deleteSignal`), `src/server/crm/weekly-reviews.ts` (`deleteWeeklyReview`)
- **À modifier** : `src/server/queries/leads.ts` (faits d'une suppression de lead, identifiants des leads échus)
- **À modifier** : `src/server/queries/contacts.ts` (faits d'une suppression de contact)
- **À modifier** : `src/server/mcp/crm/person-search.ts` (export de `OPTED_OUT_HIT_LABEL`)
- **À modifier** : `src/server/company-logo/fetch-company-logo.ts` (export de `storeCompanyLogo` si absent)
- **À modifier** : `src/server/crm/{companies,leads,contacts,opportunities,interviews,prospecting-actions,signals,weekly-reviews}.integration.test.ts`

Server Actions et admin :

- **À modifier** : `src/server/actions/{companies,leads,contacts,opportunities,interviews,prospecting-actions,signals,weekly-reviews}.ts` et leurs `*.test.ts` (adaptateurs vers le domaine)
- **À modifier** : `src/server/actions/companies.types.ts` (code `company_is_owner`)
- **À modifier** : `src/components/features/admin/companies/DeleteCompanyDialog.tsx` (message de `company_is_owner`, message de `company_in_use` qui liste ses causes)

Docs et recette :

- **À modifier** : `docs/PRODUCTION.md` (§ RGPD : fin de conservation par un agent, filtre des échus, refus pendant la conservation)
- **À modifier** : `.claude/skills/verify/SKILL.md` (flux `crm_delete` d'un lead échu fictif et `crm_upload` d'un logo)

## Architecture approach

- **Socle du sub-project 08** : chaque entité déclare `deleteSchemaOf(entity, idSchema)` et `delete` par `deleteRecord` ; son `current` rend le libellé de `crm_search` (nom de la personne, `OPTED_OUT_HIT_LABEL` pour une personne opposée, nom de l'entreprise, titre de l'opportunité, de l'entretien ou de l'action, libellé du type de signal, semaine de la revue) et le refus propre aux agents ; la fonction de domaine porte les gardes de structure, communes à l'admin (ADR-025, `.claude/rules/modelcontextprotocol-server/tools.md`)
- **Logique commune** : les huit suppressions sortent des Server Actions vers `src/server/crm/`, chacune en `DomainResult` à codes d'erreur traités par `switch` exhaustif ; l'action garde son idempotence (`not_found` vaut succès) et ses messages (`.claude/rules/nextjs/server-actions.md`, `.claude/rules/nextjs/tests.md`). La transaction de la personne prend `lockPerson` en premier ordre (`.claude/rules/prisma/locking.md`)
- **Gardes de structure** (domaine, admin compris) :
  - entreprise : refus `company_in_use` qui nomme chaque cause (opportunités où elle est client ou intermédiaire, projets) ; refus `company_is_owner` pour l'entreprise de type `MA_SOCIETE` ; entité légale et adresse supprimées avec elle hors éditeur et sous-traitant (règle actuelle) ; logo supprimé de R2 s'il est orphelin, après le commit (`discardOrphanAssets`)
  - lead : verrou d'une personne opposée pendant ses 3 ans (`assertOptOutOver`, règle actuelle) ; signaux de la personne supprimés, personne supprimée sans autre rôle (`deletePersonIfRoleless`, règle actuelle)
  - contact : personne supprimée sans autre rôle (règle actuelle)
- **Refus propres aux agents** (`current` de l'entité MCP), chacun avec la consigne de remplacement :
  - lead, tant que `isRetentionOver` est faux : personne opposée, statut `PERDU` ou `HORS_ICP`, actions de prospection, entretiens où elle est correspondante, opportunités qu'elle a apportées ; le message donne `retentionEndOf` en jour ; une fois la conservation échue, aucun de ces refus ne joue (purge du registre, Traitement 7)
  - contact : correspondant d'un entretien ou apporteur d'une opportunité
  - entreprise : personnes rattachées (le domaine les laisserait sans entreprise) ; dès qu'une cause existe, le refus liste ensemble personnes, opportunités et projets, lus par la même requête que la garde du domaine
  - opportunité : statut `ACCEPTEE`, `REFUSEE`, `DECLINEE` ou `ABANDONNEE`, ou au moins un entretien
  - entretien : statut `FAIT` (il fonde le dernier contact, donc la conservation) ou un correspondant opposé
  - action de prospection : personne opposée (l'effacement passe par « Effacer les échanges » de l'admin)
  - signal, revue hebdomadaire : aucun refus
- **Cascade rendue** : `CascadeItem` par entité emportée (signaux, personne, actions de prospection d'une personne supprimée, entretiens retirés de leurs correspondants, runs de jobs, entité légale, fichier du logo)
- **Leads échus** : le filtre `retentionOver: true` de `crm_query` lead garde les leads dont `isRetentionOver` est vrai au moment de la requête, calcul identique à la facette « Échéance : Dépassée » de l'admin (`lastContactAtOf`, `retentionEndOf`) ; identifiants calculés en mémoire puis passés au `where` de la page, la conservation n'ayant pas d'équivalent SQL
- **Logo déposé** : cible `{ entity: "company", id, slot: "logo" }`, types `image/png`, `image/jpeg`, `image/webp` ; `normalizeIcon` convertit et borne l'image, toujours rendue en PNG, `storeCompanyLogo` la nomme d'après son hash dans `freelance/crm/entreprises/<slug>/`, `setCompanyLogo` pose `logoFilename`, l'ancien logo orphelin est supprimé ; un refus de `normalizeIcon` (`icon_unreadable`, `icon_too_small`) devient `file_rejected` du socle, que la route rend en `422` avec sa raison, le ticket étant consommé ; `crm_fetch_company_logo` reste inchangé
- **Causes d'une entreprise et outil qui les détache** : personne → `crm_update` de son `companyId` ; opportunité → `crm_update` de `clientId` ou `intermediaryId` ; projet → `portfolio_update` de son `companyId` (clé du poste). `company_in_use` porte la liste des opportunités (id, titre, rôle) et des projets (id, slug, titre), lue avant la transaction comme les projets d'un tag ; les personnes, que le domaine détacherait, ne sont refusées que par l'agent. L'admin affiche la même liste dans `DeleteCompanyDialog`
- **Contact d'une personne opposée** : il n'existe pas, l'opposition retirant le rôle contact (`optOutPerson`) ; aucun refus à poser
- **Critère d'un lead échu** : celui de la facette de l'admin, `isRetentionOver` sur la ligne `AdminLead` de `findAllLeadsForAdmin` (mêmes `createdAt`, `lastContactAt` et `optedOutAt`) ; le filtre s'écrit `retentionOver: z.literal(true)`, optionnel
- **Invalidation** : la fonction de domaine prend l'invalidateur, `updateTag` côté action, `revalidateTagMax` côté outil et route (`.claude/rules/nextjs/rendering-caching.md`) ; caches actuels de chaque suppression gardés (`revalidatePersonLists`, `invalidateCompanyCaches`, `revalidateSignalLists`, `revalidateReviewLists`, caches des entretiens et des opportunités)
- **Types et schémas** : `.claude/rules/typescript/conventions.md`, `.claude/rules/zod/schemas.md`, `.claude/rules/zod/validation.md`, logs selon `.claude/rules/pino/usage.md` (aucun nom ni email loggé) ; tests selon `.claude/rules/vitest/setup.md` et `.claude/rules/modelcontextprotocol-server/tests.md`

## Acceptance criteria

### Scénario 1 : lead PERDU en cours de conservation
**GIVEN** un lead « Jane Doe » `PERDU`, dernier contact il y a un an
**WHEN** l'agent appelle `crm_delete { entity: "lead", id, label: "Jane Doe" }`
**THEN** rien n'est supprimé
**AND** le message dit qu'un lead PERDU reste comme trace anti-doublon jusqu'au jour de fin de conservation, qu'il donne

### Scénario 2 : purge d'un lead échu
**GIVEN** un lead dont le dernier contact remonte à plus de 3 ans, avec des actions de prospection
**WHEN** l'agent liste `crm_query { entity: "lead", filters: { retentionOver: true } }` puis supprime ce lead
**THEN** il figure dans la liste, et la suppression réussit
**AND** la personne sans autre rôle, ses signaux et ses actions partent, la cascade les nomme

### Scénario 3 : personne opposée
**GIVEN** une personne opposée il y a un an
**WHEN** l'agent demande la suppression de son lead
**THEN** le refus donne la fin des 3 ans de la liste repoussoir
**AND** passé ce terme, la suppression avec le libellé générique de la personne opposée réussit

### Scénario 4 : lead sans trace
**GIVEN** un lead `NOUVEAU` créé par erreur, sans action, entretien ni opportunité apportée
**WHEN** l'agent le supprime avec son nom exact
**THEN** le lead est supprimé et la cascade nomme la personne si elle n'avait pas d'autre rôle

### Scénario 5 : entreprise liée
**GIVEN** l'entreprise Acme, cliente d'une opportunité, portant un projet et deux personnes
**WHEN** l'agent demande sa suppression
**THEN** rien n'est supprimé
**AND** le message liste les personnes, l'opportunité et le projet, avec l'outil qui les détache

### Scénario 6 : entreprise du propriétaire
**GIVEN** l'entreprise de type `MA_SOCIETE`
**WHEN** l'agent ou l'admin demande sa suppression
**THEN** le refus `company_is_owner` est rendu dans les deux cas

### Scénario 7 : opportunité et entretien
**GIVEN** une opportunité `REFUSEE` sans entretien, une `PROPOSEE` sans entretien et un entretien `FAIT`
**WHEN** l'agent demande leur suppression
**THEN** l'opportunité refusée et l'entretien fait sont refusés avec leur raison
**AND** l'opportunité proposée est supprimée

### Scénario 8 : action d'une personne opposée
**GIVEN** une action de prospection d'une personne opposée
**WHEN** l'agent demande sa suppression
**THEN** le refus renvoie à l'effacement des échanges de l'admin

### Scénario 9 : signal et revue
**GIVEN** un signal d'entreprise et la revue d'un vendredi passé
**WHEN** l'agent les supprime avec leurs libellés
**THEN** les deux sont supprimés et leurs listes invalidées

### Scénario 10 : logo déposé
**GIVEN** l'entreprise Acme avec un logo que seule elle référence
**WHEN** l'agent appelle `crm_upload { entity: "company", id, slot: "logo", contentType: "image/png", size }` puis envoie l'image par la commande rendue
**THEN** un logo `logo-<hash>.png` est écrit dans `freelance/crm/entreprises/acme/` et `logoFilename` pointe sur lui
**AND** l'ancien logo est supprimé de R2

### Scénario 11 : contrat des outils
**GIVEN** le domaine CRM
**WHEN** le client liste les outils
**THEN** `crm_delete` propose les huit entités, sans `sourcing-candidate`, et `crm_upload` est présent

## Tests à écrire

### Integration
- `src/server/mcp/crm/tools.integration.test.ts` :
  - scénarios 1 à 9 et 11 par le client MCP réel, base de test
  - libellé qui ne correspond pas et identifiant inconnu, sur une entité de personne et une autre
  - `crm_upload` refuse un slot inconnu, une entreprise absente et un PDF
  - filtre `retentionOver` combiné à un autre filtre (`status`), pagination appliquée après le filtre
- `src/server/crm/companies.integration.test.ts` : `deleteCompany` refuse `company_in_use` en nommant opportunités et projets, refuse `company_is_owner`, supprime entité légale et adresse hors éditeur, supprime le logo orphelin ; `setCompanyLogo` remplace le logo et supprime l'ancien orphelin
- `src/server/crm/leads.integration.test.ts` : `deleteLead` garde le verrou d'opposition, supprime signaux et personne sans rôle, garde la personne qui reste contact
- `src/server/crm/contacts.integration.test.ts`, `opportunities.integration.test.ts`, `interviews.integration.test.ts`, `prospecting-actions.integration.test.ts`, `signals.integration.test.ts`, `weekly-reviews.integration.test.ts` : chaque suppression de domaine et son `not_found`
- `src/app/api/mcp/uploads/[ticket]/route.integration.test.ts` : scénario 10 (cible CRM par la route du sub-project 08) ; une image de 16 px rend `422` avec la raison de `normalizeIcon`, aucun objet écrit, ticket consommé
- `src/server/actions/{companies,leads,contacts,opportunities,interviews,prospecting-actions,signals,weekly-reviews}.test.ts` : l'action appelle le domaine et garde son idempotence et ses messages (domaine simulé) ; `company_is_owner` rendu par l'action

## Edge cases

- **Lead échu dont la personne reste contact** : le rôle lead part, la personne, ses actions et ses entretiens restent avec son rôle contact (même règle que l'admin) : la relation de réseau justifie sa fiche
- **Conservation qui échoit entre `crm_query` et `crm_delete`** : la suppression recalcule `isRetentionOver` au moment de l'appel
- **Opposition posée après la proposition** : le refus d'une personne opposée joue au moment de l'appel, la Proposition acceptée ne le lève pas
- **Signal homonyme** : plusieurs signaux portent le même libellé de type ; l'identifiant les départage, le libellé reste comparé tel quel
- **Entreprise sans personne mais client d'un projet archivé** : refusée par la garde de structure, le projet devant d'abord changer de client ou être supprimé
- **Logo SVG** : refusé à l'émission du ticket, comme tout SVG d'agent
- **Données de mission absentes de develop** : une opportunité acceptée est déjà refusée par son statut ; les pièces et phases d'une entreprise lèveraient une erreur de contrainte, traduite en `company_in_use` générique en attendant les gardes du spec 07 des missions

## Architectural decisions

### Décision : place des refus propres aux agents

**Options envisagées :**
- **A. Dans l'entité MCP (`current`), les gardes de structure dans le domaine** : l'admin garde la purge manuelle et la suppression d'une fiche liée qu'il comprend, l'agent n'efface jamais une trace pendant la conservation
- **B. Toutes les règles dans le domaine** : une seule définition, mais l'admin perdrait la purge à 3 ans et la suppression d'un lead PERDU

**Choix : A**

**Rationale :**
- Décision du propriétaire du 2026-12-11 : les règles des agents s'ajoutent, l'admin garde son pouvoir de purge
- L'entreprise du propriétaire est la seule nouvelle garde de structure : aucun cas ne justifie sa suppression, depuis l'admin non plus

### Décision : leads échus dans `crm_query`

**Options envisagées :**
- **A. Filtre en mémoire puis `where` par identifiants** : même calcul que la facette de l'admin, aucune duplication de la règle en SQL
- **B. Condition SQL sur les dates** : rapide, mais réécrit `lastContactAtOf` et `retentionEndOf` en SQL, avec le risque de diverger de l'admin

**Choix : A**

**Rationale :**
- Le volume du CRM est celui d'un freelance seul ; la règle de conservation ne vit qu'à un endroit (`src/lib/crm/person-retention.ts`)
