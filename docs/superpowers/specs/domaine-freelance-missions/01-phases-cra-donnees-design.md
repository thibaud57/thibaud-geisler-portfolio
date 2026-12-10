---
feature: "Feature 5 : Domaine freelance Missions"
subproject: "phases-cra-donnees"
goal: "Poser le modèle et la logique métier des phases contractuelles et des CRA d'une mission (opportunité acceptée), avec leurs pièces déposées dans le bucket admin."
status: "implemented"
complexity: "L"
tdd_scope: "full"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: []
date: "2026-12-08"
---

# Données des phases et des CRA d'une mission

## Scope

Couvre le schéma, la logique de domaine, les lectures et les Server Actions des pièces contractuelles, de la suppression d'une phase, des CRA (avec leurs destinataires) et de leurs documents, la logique de domaine des phases et des outils du client, ainsi que les règles déduites (montant, jours consommés, statut de phase, mission en cours, client actif) et l'alignement du statut de relation du CRM sur les phases. Exclut tout écran (sub-projects 03 et 05), l'action qui enregistre une phase avec sa pièce (03), l'écriture des outils depuis la fiche entreprise (05), la facture liée (Feature 6), l'export PDF et le pré-remplissage du contenu du CRA (05 et agents), les outils MCP (07).

### État livré

À la fin de ce sub-project, on peut : faire passer les tests d'intégration qui créent, sur une opportunité acceptée, une pièce contractuelle, une phase qui la pointe et un CRA avec un document par outil attendu, puis lisent le montant, les jours consommés, le statut de la phase et le client actif déduits.

## Dependencies

Aucune : ce sub-project est autoporté.

## Files touched

- **À modifier** : `prisma/schema.prisma` (enum `ContractDocumentKind`, modèles `ContractDocument`, `MissionPhase`, `ActivityReport`, `ActivityReportDocument`, `CompanyTool`, relations sur `Opportunity`, `Company`, `Person`)
- **À créer** : `prisma/migrations/<horodatage>_mission_phases_activity_reports/migration.sql` (tables, contraintes `CHECK` nommées `<Table>_<règle>_check`)
- **À modifier** : `src/lib/ids.ts` (ids typés `MissionPhaseId`, `ContractDocumentId`, `ActivityReportId`, `ActivityReportDocumentId`, `CompanyToolId`)
- **À créer** : `src/lib/missions/missions.ts` (client de la mission, mission en cours, client actif, cocontractant proposé)
- **À créer** : `src/lib/missions/phases.ts` (montant, jours consommés, statut, chevauchement, phase qui couvre un mois)
- **À créer** : `src/lib/missions/activity-reports.ts` (mois normalisé, outils attendus, documents manquants, destinataires candidats)
- **À créer** : `src/lib/missions/contract-documents.ts` (libellés `CONTRACT_DOCUMENT_KIND_LABELS` et ordre `CONTRACT_DOCUMENT_KINDS` des types de pièce)
- **À créer** : `src/lib/missions/document-files.ts` (extensions admises)
- **À créer** : `src/lib/schemas/mission-phase.ts`, `src/lib/schemas/contract-document.ts`, `src/lib/schemas/activity-report.ts`, `src/lib/schemas/company-tool.ts`
- **À modifier** : `src/lib/asset-keys.ts` (dossier `freelance/missions`, constructeurs de clés des pièces et des documents de CRA)
- **À modifier** : `src/lib/admin/routes.ts` (constante `ADMIN_MISSIONS_PATH`, invalidée par les actions)
- **À créer** : `src/server/missions/storage.ts` (dépôt et suppression d'un fichier sur `portfolio-admin`)
- **À créer** : `src/server/missions/contract-documents.ts`, `src/server/missions/phases.ts`, `src/server/missions/activity-reports.ts`, `src/server/missions/activity-report-documents.ts`, `src/server/missions/company-tools.ts`, `src/server/missions/mission-data.ts` (une opportunité porte-t-elle des phases ou des CRA)
- **À créer** : `src/server/queries/missions.ts` (clients actifs, missions d'un client avec phases, pièces et CRA, destinataires candidats ; types `ClientMission`, `ClientMissionPhase`, `ClientMissionDocument`, `ClientMissionReport`)
- **À créer** : `src/server/actions/mission-phases.ts` + `.types.ts` (suppression seule), `src/server/actions/contract-documents.ts` + `.types.ts`, `src/server/actions/activity-reports.ts` + `.types.ts`
- **À modifier** : `src/server/record-version.ts` (`ContractDocument`, `MissionPhase` et `ActivityReport` rejoignent `LOCKABLE_TABLES`)
- **À modifier** : `src/server/crm/opportunities.ts` (refus de quitter `ACCEPTEE` ou de supprimer une opportunité qui porte des phases ou des CRA : code `has_mission_data` de `OpportunityFieldsError`)
- **À modifier** : `src/server/actions/opportunities.ts` et `src/server/actions/opportunities.types.ts` (précondition de `deleteOpportunity`, cas `has_mission_data` de `mapDomainError`, message du refus)
- **À modifier** : `src/server/mcp/crm/entities/opportunity.ts` (cas `has_mission_data` du message d'erreur MCP, que l'`assertNever` exige)
- **À modifier** : `src/lib/crm/company-relation-status.ts` (une mission avec phases compte par ses phases ; `missionPeriodEnd` exporté)
- **À modifier** : `src/server/queries/companies.ts` (phases lues pour le statut de relation, retirées de `toOpportunitySummary`)
- **À modifier** : `src/server/queries/assets.ts` et `src/server/actions/assets.ts` (une clé référencée par une pièce ou un document de CRA est « utilisée » et ne se supprime pas depuis l'écran Assets)
- **À modifier** : `src/testing/prisma.ts` (`resetDatabase` étendu aux nouvelles tables, `seedAcceptedOpportunity`, `seedContractDocument`, `seedMissionPhase`, `seedActivityReport`, `seedActivityReportDocument`)
- **À modifier** : `src/testing/matchers.ts` (`checkViolation` : violation d'une contrainte `CHECK`)
- **À créer** : les fichiers de test listés en § Tests à écrire
- **À modifier** : `docs/ARCHITECTURE.md` (contenu de `portfolio-admin` : dossier `freelance/missions/`)
- **À modifier** : `docs/PRODUCTION.md` (formats et plafond des pièces de mission, à côté de `MAX_ASSET_BYTES`)
- **À modifier** : `docs/registre-traitements.md` (Traitement 7 : finalité étendue à l'exécution des missions, destinataires des CRA)

## Architecture approach

- **Mission = opportunité `ACCEPTEE`**, aucun modèle Mission (BRAINSTORM § Feature 5). Tout est rattaché à `Opportunity` et vit dans le schema `freelance` (`.claude/rules/prisma/schema-migrations.md`, ADR-018), ids `uuid(7)` et dates `@db.Date` ou `@db.Timestamptz` (`.claude/rules/prisma/data-modeling.md`).
- **Modèle** :
  - `ContractDocument` : pièce contractuelle d'une entreprise cocontractante (`companyId`, `Restrict`), `kind` (`ContractDocumentKind` : `CONTRAT_CADRE`, `CONTRAT`, `BON_DE_COMMANDE`, `AVENANT`, `FEUILLE_DE_MISSION`, `ACCORD_CONFIDENTIALITE`), `reference` optionnelle, `signedAt` optionnelle, `fileKey` optionnelle et unique avec `fileName`, `contentType` et `size` (un bon de commande passé sur la plateforme d'une ESN n'a qu'une référence). Le contrat-cadre, déposé une fois sur l'ESN, se voit depuis toutes les missions où elle est cocontractante (arbitrage DESIGN « Pièces contractuelles d'une régie »).
  - `MissionPhase` : `opportunityId` (`Restrict`), `label`, `contractorId` (`Company`, `Restrict`), `startDate`, `endDate`, `dailyRate` (entier, euros), `soldDays`, `documentId` optionnel vers la pièce du même cocontractant (`Restrict`).
  - `ActivityReport` (CRA) : `opportunityId` (`Restrict`), `phaseId` (`Restrict`), `month` (`@db.Date`, toujours le 1er du mois, comme `Opportunity.startMonth`), `workedDays`, `sentAt` optionnelle, `content` markdown optionnel, destinataires en relation implicite vers `Person` ; `@@unique([opportunityId, month])`.
  - `CompanyTool` : outil imposé par une entreprise (`companyId`, `Cascade`), `name`, `position` ; `@@unique([companyId, name])`.
  - `ActivityReportDocument` : document d'un CRA pour un outil (`reportId`, `Cascade` ; `toolId` `SetNull`, `toolName` figé au dépôt), `fileKey` unique, `fileName`, `contentType`, `size` ; `@@unique([reportId, toolId])`.
- **Demi-journées** : `soldDays` et `workedDays` en `Float` avec `CHECK` (`soldDays` strictement positif, `workedDays` positif ou nul car un CRA en brouillon à 0 jour existe, tous deux multiples de 0,5). Une moitié est exacte en virgule flottante binaire, ses sommes aussi : pas de `Decimal`, absent du projet, qui ne traverse pas la frontière serveur vers client sans conversion.
- **Règles déduites, pures, dans `src/lib/missions/`** (jamais stockées) :
  - montant d'une phase = `dailyRate × soldDays` ; jours consommés = somme des `workedDays` des CRA de la phase ;
  - statut d'une phase, dans cet ordre : `A_SIGNER` (aucune pièce ou pièce sans `signedAt`), `TERMINEE` (`endDate` passée), `A_VENIR` (`startDate` future), sinon `EN_COURS` ;
  - mission en cours : avec des phases, la date du jour tombe entre le début de la première et la fin de la dernière (un intervalle entre deux bons de commande compte) ; sans phase, la période de l'opportunité (`startMonth` + `durationMonths`), dont la fin vient de `missionPeriodEnd`, extraite de `company-relation-status.ts` et partagée avec le calcul de la dernière interaction (la lecture de la dernière interaction diffère : sans durée, elle vaut le début, alors que la mission court) ;
  - client de la mission = `client` de l'opportunité, à défaut son `intermediary` ; client actif = client d'au moins une mission en cours ;
  - cocontractant proposé à la création d'une phase = `intermediary`, à défaut `client` ;
  - outils attendus d'un CRA = outils du client de la mission ∪ outils du cocontractant de sa phase ; documents manquants = attendus moins déposés ;
  - destinataires candidats = personnes qui ont le rôle contact (modèle `Contact`), non opposées (`optedOutAt` nul), rattachées au client, à l'intermédiaire ou à un cocontractant de la mission ; un nouveau CRA reprend les destinataires du précédent.
- **Logique de domaine dans `src/server/missions/`**, commune à l'admin et aux outils MCP à venir (ADR-025) : une fonction par écriture, sans `FormData`, erreur attendue rendue en `DomainResult` (`src/server/result.ts`), sur le modèle de `src/server/crm/opportunities.ts`. Une mise à jour prend un patch `Partial<…Input>` : champ absent inchangé, `null` efface ; les champs effaçables sont typés `T | null` dans les schémas (valeur vide du formulaire transformée en `null`, comme `opportunitySchema`), sans `.nullish()`. Les Server Actions ne font qu'adapter (`.claude/rules/nextjs/server-actions.md`) : `getCurrentUser()` en première ligne hors de `createActionLogger` (`.claude/rules/nextjs/server-actions-security.md`), `safeParse` (`.claude/rules/zod/validation.md`), schémas au niveau module avec enums importés de `@/generated/prisma/browser` (`.claude/rules/zod/schemas.md`, `.claude/rules/typescript/conventions.md`), `revalidatePath(ADMIN_MISSIONS_PATH)` après succès.
- **Cycle de vie d'une pièce** : création avec ou sans fichier ; modification du type, de la référence, de la date de signature et du fichier (ajouté plus tard, ou remplacé) ; l'entreprise d'une pièce ne change pas ; suppression refusée tant qu'une phase la pointe. C'est la signature posée après coup qui fait passer une phase de `A_SIGNER` à son statut daté.
- **Cohérence d'une phase** : le cocontractant est n'importe quelle entreprise (ESN en régie, client direct, société de portage), fait de la phase indépendant de l'opportunité ; la pièce pointée doit lui appartenir. Une modification de dates qui laisserait un CRA hors de la période de sa phase est refusée (`activity_reports_outside_period`). Changer le client ou l'intermédiaire d'une opportunité acceptée reste permis : les clés ne dépendent d'aucun slug, les outils attendus suivent.
- **Concurrence admin et agents** : une modification de pièce, de phase ou de CRA prend `lockRow` en premier ordre de transaction puis `checkRecordVersion` (`src/server/record-version.ts`, `.claude/rules/prisma/locking.md`), comme les fiches du CRM. Créer une phase ou un CRA prend `lockRow(tx, "Opportunity", opportunityId)` en premier ordre de transaction, avant de lire le statut : un passage hors `ACCEPTEE` concurrent (`updateOpportunity` prend le même verrou puis lit `hasMissionData`) est refusé d'un côté ou de l'autre.
- **Destinataires d'un CRA** : ils s'écrivent avec le CRA. `createActivityReport` et `updateActivityReport` acceptent la liste des destinataires et la vérifient dans leur transaction (`recipient_not_candidate`, rien d'écrit) ; sans liste, un CRA créé reprend ceux du précédent et un CRA modifié garde les siens. `setActivityReportRecipients` reste pour un appel qui ne change que la liste (outil MCP du 07). L'action de création ou de modification lit `formData.getAll("recipientIds")` : l'écran 05 n'a pas à l'enrichir.
- **Lecture d'une mission** : `ClientMission` porte les champs de l'opportunité à plat avec `phases`, `documents` et `activityReports` ; les types d'élément `ClientMissionPhase`, `ClientMissionDocument` et `ClientMissionReport` sont exportés de `src/server/queries/missions.ts` (le 03 et le 05 les consomment), une phase portant `contractor: { id, name }`.
- **Fichiers** : dépôt par Server Action vers `adminR2` uniquement (`.claude/rules/nextjs/assets.md`), plafond `MAX_ASSET_BYTES` (8 Mo, sous le `bodySizeLimit` de 10 Mo), extensions `png`, `jpg`, `jpeg`, `webp`, `pdf` (sous-ensemble de `CONTENT_TYPE_MAP`, `svg` exclu : ni intégrable à l'export PDF ni sûr à afficher), type MIME contrôlé contre l'extension comme `uploadAsset`. `src/server/missions/storage.ts` écrit et supprime n'importe quelle clé sous `freelance/missions/` (le `02` y dépose aussi des fichiers bureautiques de livrable) ; les clés des pièces et des CRA, lues par la route gardée, sont construites pour passer `validateAssetPath` :
  - pièce : `freelance/missions/pieces/<uuid>.<ext>` ;
  - document de CRA : `freelance/missions/cra/<id du CRA>/<uuid>.<ext>`.

  Le `<uuid>` est tiré au dépôt (`crypto.randomUUID()`), avant l'écriture en base : les clés ne se percutent jamais (deux missions d'un même client au même mois, deux avenants nommés pareil) et ne dépendent d'aucun slug modifiable ; le nom lisible du fichier vient des métadonnées en base. Un fichier remplacé reçoit une nouvelle clé, l'ancien objet est supprimé. Elles tombent sous `isGuardedAssetKey` et se lisent par la route gardée existante. Le dossier n'entre pas dans `ASSET_FOLDERS` : l'écran Assets ne peut pas y écrire. Ordre des effets : dépôt R2 puis transaction ; si la transaction échoue, l'objet déposé est supprimé. Suppression : transaction puis R2 ; un échec R2 laisse un objet orphelin, loggé en `warn`.
- **Gardes sur l'opportunité** : quitter `ACCEPTEE` ou supprimer une opportunité qui porte des phases ou des CRA est refusé (`has_mission_data`, nouveau code de `OpportunityFieldsError`, rendu par le formulaire, la précondition de suppression et le message d'erreur MCP), comme le retrait d'une ESN qui porte des entretiens côté ESN. `toOpportunitySummary` (`src/server/queries/companies.ts`) retire aussi `phases` des opportunités lues pour le statut de relation : elles ne sortent pas dans le résumé.
- **Statut de relation du CRM** : `InteractionSources.opportunities` reçoit les périodes des phases ; une mission avec phases compte jusqu'à la fin de sa dernière phase (aujourd'hui si elle court), sinon jusqu'à la fin de sa période d'opportunité.
- **Logs** : événements `mission_phase:*`, `contract_document:*`, `activity_report:*`, `activity_report_document:*`, avec ids, clés et tailles seulement, jamais un nom de personne ni d'entreprise (`.claude/rules/pino/logger.md`, `.claude/rules/pino/usage.md`, `.claude/rules/sentry/data-collection.md`).
- **Tests** : règles pures en unit, mutations et lectures sur la base de test (`*.integration.test.ts`, `src/testing/prisma.ts`), R2 mocké par `vi.mock("@/lib/r2")` comme `src/server/actions/assets.test.ts` (`.claude/rules/vitest/setup.md`, `.claude/rules/vitest/mocks-assertions.md`, `.claude/rules/nextjs/tests.md`, `.claude/rules/prisma/client-setup.md`).

## Acceptance criteria

### Scénario 1 : phase sous bon de commande d'une ESN
**GIVEN** une opportunité acceptée chez le client Acme via l'ESN Globex et un contrat-cadre signé déposé sur Globex
**WHEN** l'admin crée une phase « BDC T1 » du 2027-01-04 au 2027-03-31, TJM 600, 60 jours vendus, cocontractant Globex, pointant un bon de commande signé de référence « BC-0001 » sans fichier
**THEN** la phase est enregistrée avec Globex pour cocontractant
**AND** son montant déduit vaut 36 000 et son statut, le 2027-02-01, vaut `EN_COURS`

### Scénario 2 : cocontractant proposé
**GIVEN** une opportunité acceptée sans intermédiaire, client Acme
**WHEN** le formulaire de phase demande le cocontractant proposé
**THEN** Acme est proposé

### Scénario 3 : statut d'une phase
**GIVEN** une phase sans pièce signée, une phase signée qui commence demain, une phase signée terminée hier
**WHEN** leur statut est calculé aujourd'hui
**THEN** elles valent respectivement `A_SIGNER`, `A_VENIR` et `TERMINEE`

### Scénario 4 : CRA et jours consommés
**GIVEN** la phase « BDC T1 » et deux CRA rattachés (janvier 2027 : 19,5 jours ; février 2027 : 20 jours)
**WHEN** les jours consommés de la phase sont lus
**THEN** ils valent 39,5 sur 60 vendus
**AND** un second CRA de janvier 2027 sur la même mission est refusé (`month_taken`)

### Scénario 5 : documents attendus d'un CRA
**GIVEN** le client Acme qui impose un outil de présence et l'ESN Globex qui impose un outil de timesheet
**WHEN** l'admin dépose une capture PNG pour l'outil de présence du CRA de janvier 2027
**THEN** le fichier est écrit sur `portfolio-admin` sous `freelance/missions/cra/<id du CRA>/<uuid>.png`
**AND** le CRA ne signale plus comme manquant que le document de l'outil de timesheet

### Scénario 6 : fichier refusé
**GIVEN** un CRA de la mission
**WHEN** l'admin dépose un fichier `.xlsx`, un fichier de plus de 8 Mo, ou un PDF annoncé `image/png`
**THEN** le dépôt est refusé avec l'erreur correspondante et rien n'est écrit sur R2 ni en base

### Scénario 7 : client actif
**GIVEN** Acme dont la dernière phase s'est terminée hier et Initech dont une phase couvre aujourd'hui
**WHEN** les clients actifs sont lus
**THEN** seul Initech figure dans la liste

### Scénario 8 : mission sans phase
**GIVEN** une opportunité tout juste acceptée, démarrage ce mois-ci sur 6 mois, sans phase
**WHEN** les clients actifs sont lus
**THEN** son client y figure

### Scénario 9 : opportunité protégée
**GIVEN** une opportunité acceptée qui porte une phase
**WHEN** l'admin la repasse « En pause » ou la supprime
**THEN** l'écriture est refusée (`has_mission_data`)

## Tests à écrire

### Unit
- `src/lib/missions/phases.test.ts` :
  - montant = TJM × jours vendus, demi-journées comprises
  - jours consommés = somme des CRA de la phase seule
  - statut : `A_SIGNER` sans pièce, `A_SIGNER` avec pièce non signée même terminée, `A_VENIR`, `EN_COURS`, `TERMINEE`, bornes du jour inclusives
  - chevauchement de deux périodes, bornes communes comprises
  - phase qui couvre un mois donné
- `src/lib/missions/missions.test.ts` :
  - mission en cours avec phases : dans une phase, entre deux phases, après la dernière
  - mission en cours sans phase : période d'opportunité ouverte, bornée, future
  - client de la mission : client, à défaut intermédiaire
  - cocontractant proposé : intermédiaire, à défaut client
- `src/lib/missions/activity-reports.test.ts` :
  - mois normalisé au 1er en UTC
  - outils attendus = union client et cocontractant, sans doublon
  - documents manquants
  - destinataires candidats sans personne opposée
- `src/lib/schemas/mission-phase.test.ts` :
  - fin avant début refusée sur `endDate`, TJM entier, demi-journées vendues acceptées
  - noms d'outils en double refusés sans tenir compte de la casse
- `src/server/missions/storage.test.ts` :
  - extensions admises, `svg` et `xlsx` refusés, plafond, fichier vide, type MIME incohérent
- `src/lib/asset-keys.test.ts` :
  - clés de mission gardées par la route admin et valides pour `validateAssetPath`
- `src/lib/crm/company-relation-status.test.ts` :
  - mission avec phases : dernière interaction à la fin de la dernière phase, ou aujourd'hui si elle court
  - mission sans phase : comportement actuel inchangé
- `src/server/actions/activity-reports.test.ts` :
  - refus sans session avant toute lecture (garde hors de l'instrumentation)
  - dépôt refusé (type, taille, incohérence MIME) sans appel à `adminR2.send`
- `src/server/actions/opportunities.test.ts` :
  - suppression refusée (`has_mission_data`) sans appel à `prisma.opportunity.delete`
  - `has_mission_data` rendu en erreur du champ statut par le formulaire

### Integration
- `src/server/missions/schema.integration.test.ts` :
  - `CHECK` : fin avant début, TJM nul, jours vendus ou travaillés hors demi-journée, taille de fichier nulle ; demi-journées et CRA à 0 jour acceptés
- `src/server/missions/phases.integration.test.ts` :
  - création sur opportunité acceptée, refus sur opportunité non acceptée (`opportunity_not_accepted`)
  - refus d'une pièce d'un autre cocontractant (`document_other_contractor`)
  - refus d'un chevauchement avec une autre phase de la mission (`phase_overlap`) et d'une fin avant le début (`invalid_period`, patch qui ne change que `endDate`)
  - modification refusée sur version périmée (`stale`)
  - modification des dates refusée si un CRA sortirait de la période (`activity_reports_outside_period`)
  - suppression refusée tant qu'un CRA y est rattaché (`has_activity_reports`)
- `src/server/missions/contract-documents.integration.test.ts` :
  - création avec et sans fichier, objet R2 supprimé si la transaction échoue
  - signature posée après coup : la phase qui pointe la pièce quitte `A_SIGNER`
  - fichier ajouté puis remplacé : l'ancien objet est supprimé, refus sur version périmée (`stale`)
  - suppression refusée tant qu'une phase pointe la pièce (`document_in_use`)
- `src/server/missions/activity-reports.integration.test.ts` :
  - création, unicité (mission, mois) (`month_taken`), phase d'une autre mission refusée (`phase_not_in_mission`), phase qui ne couvre pas le mois refusée (`phase_outside_month`)
  - destinataires hors candidats refusés (`recipient_not_candidate`), reprise des destinataires du CRA précédent
  - enregistrement avec sa liste de destinataires en une seule écriture : une liste invalide n'écrit rien
  - suppression du CRA : documents supprimés en base et sur R2
- `src/server/missions/company-tools.integration.test.ts` :
  - outil renommé (id conservé), outil retiré (documents gardés avec leur `toolName`)
- `src/server/missions/activity-report-documents.integration.test.ts` :
  - dépôt pour un outil attendu, remplacement du document du même outil (ancien objet supprimé si l'extension change)
  - outil non attendu refusé (`tool_not_expected`)
- `src/server/queries/missions.integration.test.ts` :
  - clients actifs (avec phases, sans phase, mission terminée exclue, mission non acceptée exclue)
  - missions d'un client avec phases, pièces des entreprises de la mission (client, intermédiaire, cocontractants), CRA et valeurs déduites
- `src/server/crm/opportunities.integration.test.ts` :
  - quitter `ACCEPTEE` et supprimer refusés avec des phases ou des CRA (`has_mission_data`)
- `src/server/actions/assets.test.ts` :
  - suppression refusée (`asset_in_use`) pour une clé référencée par une pièce ou un document de CRA

## Edge cases

- **Phase qui finit en milieu de mois** : le CRA du mois se rattache à une seule phase, choisie par l'admin parmi celles qui couvrent le mois (proposée : celle qui couvre le 1er jour) ; la facture de la Feature 6 prendra son TJM.
- **Intervalle entre deux bons de commande** : la mission reste en cours ; une fois la dernière phase terminée sans suivante saisie, le client sort de la liste des clients actifs jusqu'à la saisie de la suivante (sa mission reste joignable depuis l'opportunité).
- **Opportunité acceptée sans client ni intermédiaire** : aucun client de mission, elle ne compte pour aucun client actif.
- **Outil renommé ou retiré** : renommer garde l'id (le document reste rattaché) ; retirer passe `toolId` à nul, le document garde `toolName` et reste listé.
- **Document qui n'est plus attendu** (outil retiré, cocontractant de la phase changé) : il reste listé sur le CRA ; seuls les documents manquants se calculent sur les outils attendus.
- **Personne passée en opposition** : elle sort des destinataires candidats ; un CRA déjà envoyé garde sa liste.
- **Entreprise supprimée** : refusée tant qu'elle porte une pièce ou une phase (`Restrict`), comme pour les opportunités.

## Architectural decisions

### Décision : où vivent les pièces contractuelles

**Options envisagées :**
- **A. Pièces du cocontractant** : chaque pièce appartient à l'entreprise cocontractante (type, référence, signée le, fichier) ; une phase pointe sa pièce, le contrat-cadre se dépose une fois et se voit depuis chaque mission avec cette ESN.
- **B. Un fichier par phase** : fichier, date de signature et référence sur la phase ; le contrat-cadre se redépose à chaque phase ou ne vit que sur la première.

**Choix : A**

**Rationale :**
- Suit l'arbitrage DESIGN « Pièces contractuelles d'une régie » et la Feature 6, qui adresse facture et pièces au cocontractant.
- Couvre le contrat-cadre partagé, le bon de commande sans fichier et l'accord de confidentialité sans phase.
- Décidé par le propriétaire le 2026-12-08.

### Décision : rattacher le CRA à une phase

**Options envisagées :**
- **A. Phase explicite** : le CRA porte sa phase, proposée d'après le mois ; jours consommés et TJM de facture se lisent par ce lien.
- **B. Phase déduite du mois** : aucun lien stocké, la phase se retrouve par les dates.

**Choix : A**

**Rationale :**
- Un mois à cheval sur deux phases n'a pas de réponse par les dates seules.
- La Feature 6 lit le TJM de la facture « depuis sa phase » sans recalcul.

### Décision : mission en cours sans phase

**Options envisagées :**
- **A. Période de l'opportunité en repli** : sans phase, la mission court selon `startMonth` + `durationMonths`.
- **B. Phases seules** : une mission sans phase n'est jamais en cours.

**Choix : A**

**Rationale :**
- Avec B, une mission tout juste acceptée n'apparaîtrait pas au menu « Suivi mission », d'où se saisit sa première phase.
- Reprend la règle que le statut de relation du CRM applique déjà.
