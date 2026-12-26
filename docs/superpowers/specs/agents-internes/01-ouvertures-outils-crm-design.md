---
feature: "Feature 4 : Agents internes"
subproject: "ouvertures-outils-crm"
goal: "Ouvrir les outils CRM de l'app à l'écriture de l'entité légale, aux candidats du sourcing et aux critères de qualification d'un lead, dont l'app calcule le score."
status: "implemented"
complexity: "XL"
tdd_scope: "full"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: []
date: "2026-11-27"
---

# Ouvertures des outils CRM

## Scope

Ouvre trois écritures aux agents et à l'admin, la règle restant dans l'app : l'entité légale d'une entreprise par `crm_create` et `crm_update` (refusée sur la société du propriétaire), une entité `sourcing-candidate` pour les candidats du sourcing (création, lecture, tri, purge), et les critères de qualification d'un lead (un palier par pilier) dont l'app calcule le score, dans les outils comme dans le formulaire et la vue détail d'un lead. Rend aussi aux outils trois faits que l'app déduit, dont les commandes du `03` ont besoin : la fraîcheur de chaque signal, le statut affiché d'un lead et le refus d'un candidat périmé. Rédige l'analyse d'impact (AIPD) du traitement. Exclut la vue Sourcing, les boutons et badges de job (`06-jobs-ecrans-design.md`), la collecte par les commandes des skills (`03-bascule-toolkit-commandes-design.md`), le registre des traitements et la politique de confidentialité (chantier distinct, cf. Architecture approach).

### État livré

À la fin de ce sub-project, on peut : depuis Claude Code sur le poste, écrire par `crm_update` l'entité légale d'une entreprise cliente et se la voir refuser sur la société du propriétaire, créer par `crm_create` un candidat que `crm_query` relit avec sa fraîcheur ; dans l'admin, choisir un palier par pilier sur un lead, voir le score se calculer, l'enregistrer, puis le relire identique par `crm_fetch`.

## Dependencies

Aucune : ce sub-project est autoporté.

## Références de design

- **Maquette** : `isLeadForm` (card Qualification `leadQualifBody`, score en lecture seule de la card Pipeline), `leadDetail` (bloc Qualification), `QUALIF` (piliers, paliers et leurs libellés), `isLeads` (colonne `score`) ; `candidates` et `CAND_COLUMNS` pour la forme d'un candidat, dont l'écran relève du `06` ; `isCompanyForm` (card Entité légale, inchangée)
- **Design system** : `FormCard`, `Select`, `ReadOnlyField`, `DetailDialog`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`

## Files touched

- **À modifier** : `prisma/schema.prisma` (`Lead` : quatre points de pilier ; enums `CandidateFamily`, `CandidateRelevance`, `CandidateStatus` ; modèle `SourcingCandidate`)
- **À créer** : `prisma/migrations/<horodatage>_lead_qualification_sourcing_candidates/migration.sql` (colonnes, table, contrainte `CHECK` des bornes de points)
- **À créer** : `src/lib/crm/lead-qualification.ts`, `src/lib/crm/lead-qualification.test.ts`
- **À modifier** : `src/lib/crm/leads.ts` (libellés des critères, titre de bloc Qualification)
- **À modifier** : `src/lib/schemas/lead.ts` (`score` retiré, critères ajoutés)
- **À modifier** : `src/server/crm/leads.ts`, `src/server/crm/leads.integration.test.ts`
- **À modifier** : `src/server/actions/leads.ts`, `src/server/actions/leads.test.ts`
- **À modifier** : `src/server/actions/persons.ts`, `src/server/actions/persons.test.ts` (l'opposition efface les critères)
- **À modifier** : `src/server/queries/leads.ts` (critères dans `AdminLead`, `score` dans les lignes de `findLeadsPage`)
- **À modifier** : `src/server/mcp/crm/entities/lead.ts` (critères, statut affiché)
- **À modifier** : `src/server/mcp/crm/day-fields.ts`, `src/server/mcp/crm/entities/signal.ts` (fraîcheur des signaux rendus)
- **À créer** : `src/components/features/admin/leads/QualificationCard.tsx`
- **À modifier** : `src/components/features/admin/leads/LeadForm.tsx`, `src/components/features/admin/leads/lead-detail.tsx`
- **À modifier** : `src/lib/schemas/legal-entity.ts` (bornes et motifs exportés pour l'outil)
- **À modifier** : `src/server/crm/companies.ts`, `src/server/crm/companies.integration.test.ts` (garde de la société du propriétaire)
- **À modifier** : `src/server/mcp/crm/entities/company.ts`
- **À modifier** : `src/lib/ids.ts` (`sourcingCandidateIdSchema`)
- **À modifier** : `src/lib/crm/signals.ts` (ajout de mois exporté, pour le seuil des 18 mois)
- **À créer** : `src/lib/crm/sourcing-candidates.ts`, `src/lib/crm/sourcing-candidates.test.ts`
- **À créer** : `src/server/crm/sourcing-candidates.ts`, `src/server/crm/sourcing-candidates.integration.test.ts`
- **À créer** : `src/server/queries/sourcing-candidates.ts`
- **À créer** : `src/server/mcp/crm/entities/sourcing-candidate.ts`
- **À modifier** : `src/server/mcp/crm/registry.ts`, `src/server/mcp/crm/domain.ts` (descriptions des outils)
- **À modifier** : `src/server/mcp/crm/tools-list.snapshot.json`, `src/server/mcp/crm/tools.integration.test.ts`
- **À modifier** : `src/testing/prisma.ts` (`seedSourcingCandidate`, table vidée par `resetDatabase`)
- **À modifier** : `.claude/skills/verify/SKILL.md`, `.claude/skills/verify/scripts/agents-crm.mjs`, `.claude/skills/verify/scripts/prospection.mjs`, `.claude/skills/verify/scripts/_common.mjs` (critères, entité légale, candidat, purge des candidats de test)
- **À créer** : `docs/aipd-prospection.md`
- **À modifier** : `docs/ARCHITECTURE.md` (modèle `SourcingCandidate` au domaine CRM), `.claude/CLAUDE.md` (ligne de l'AIPD dans la table des docs)

## Architecture approach

- **La règle vit dans l'app** (décision du propriétaire, 2026-11-27) : l'agent écrit des faits (un palier par pilier, type et date du signal d'un candidat), l'app en tire le score, la fraîcheur et le refus d'un candidat déjà vu. Les descriptions des outils portent la grille, que l'agent lit sans la recopier
- **Outils** (ADR-025, `.claude/rules/modelcontextprotocol-server/tools.md`, `input-schema.md`, `tool-results.md`) : aucune nouvelle opération, les cinq outils génériques gagnent une entité et des champs. Chaque outil appelle le domaine (`src/server/crm/`), jamais Prisma ; un refus rend `isError` avec la correction attendue ; les schémas d'entrée décrivent des types JSON et ne reprennent des schémas de formulaire que leurs bornes
- **Entité légale, entrée** (`entities/company.ts`) : `legalEntity`, objet imbriqué de `data` (`crm_create`) et de `fields` (`crm_update`), à la forme de ce que `crm_fetch` rend déjà : `name`, `legalForm`, `siret`, `vatNumber`, `rcsCity`, `rcsNumber`, `phone`, `capitalAmount`, `capitalCurrency` et `address` (`street`, `postalCode`, `city`, `country` parmi `REGISTERED_OFFICE_COUNTRIES`). `name` et `address` entière sont requis à chaque écriture, règle du formulaire (`refineLegalEntity`) ; un autre champ absent reste inchangé, `null` l'efface. Régime et date de TVA, propres au `Publisher`, restent hors de l'outil. L'entité aplatit l'objet vers les clés `legalEntity*` de `CompanyInput`, que le domaine écrit déjà
- **Entité légale, garde de la société du propriétaire** (`src/server/crm/companies.ts`) : `createCompany` et `updateCompany` reçoivent une option que seul l'outil passe ; avec elle, une entité légale destinée à une entreprise dont les types, courants ou écrits dans le même appel, contiennent `MA_SOCIETE` rend `owner_legal_entity_locked`, lu dans la transaction de l'écriture. Sans l'option, le formulaire admin l'écrit comme avant : son entité légale est celle de l'éditeur du site
- **Entité légale, refus** : `legalEntity` avec `detailsSection` dans le même `crm_update` (le patch d'une section exclut l'entité légale), message qui demande deux appels. `siret_taken` et `legal_entity_slug_taken` gardent leurs messages
- **Entité légale, descriptions** (`domain.ts`) : « The legal entity cannot be written here » disparaît de `crm_create` et `crm_update`, remplacé par la règle de la société du propriétaire
- **Qualification, modèle** (`.claude/rules/prisma/schema-migrations.md`, schema `freelance`) : les quatre piliers sont les mêmes pour les deux origines, seuls leur nom et leurs paliers changent (`QUALIF`)

| Champ de `Lead` | Type | Borne | Inbound | Outbound |
|---|---|---|---|---|
| `budgetPoints` | `Int?` | 0 à 3 | Budget | Capacité à payer |
| `needPoints` | `Int?` | 0 à 3 | Besoin | Force du signal |
| `authorityPoints` | `Int?` | 0 à 2 | Autorité ou relation | Accessibilité du décideur |
| `fitPoints` | `Int?` | 0 à 2 | Fit technique et sectoriel | Angle différenciant |
| `score` | `Int?` | 0 à 10 | conservé, plus jamais saisi | |

  `null` vaut « Non renseigné », distinct du palier 0. Les bornes sont posées en base par une contrainte `CHECK`, comme `Signal_type_check`
- **Qualification, grille** (`src/lib/crm/lead-qualification.ts`, fonctions pures) : piliers, bornes, nom de pilier et libellé de palier par origine, textes de `QUALIF` (aucun montant : les seuils chiffrés restent dans les guides des skills). Elle sert au formulaire, à la vue détail, aux descriptions des outils et au domaine
- **Qualification, calcul du score** : somme des points renseignés, un pilier non renseigné ne comptant pas
- **Qualification, score d'une écriture** (domaine, dans la transaction qui verrouille déjà la personne) :
  - au moins un point renseigné après l'écriture : score calculé
  - aucun point après l'écriture et au moins un avant : score vidé
  - aucun point ni avant ni après : score inchangé. Un lead noté avant ce sub-project, ou repris de Notion, garde son score jusqu'à sa première qualification par critères (décision du propriétaire, 2026-11-27)
  - origine changée : les points que l'écriture ne fournit pas sont vidés, leurs paliers n'ayant plus le même sens
- **Qualification, domaine** (`src/server/crm/leads.ts`) : `LeadWriteData` et `LeadPatch` portent les quatre points, plus jamais `score`, que `createLead` et `updateLead` calculent
- **Qualification, formulaire** (`leadSchema`, `LeadForm`, `.claude/rules/nextjs/server-actions.md`) : card Qualification entre Pipeline et Notes (`QualificationCard`) : un `SelectField` par pilier de l'origine choisie, « Non renseigné » puis les paliers du plus fort au plus faible. Le champ Score de la card Pipeline devient un `ReadOnlyField` : il affiche le score que donnerait l'enregistrement, recalculé à chaque choix par la même fonction que le domaine, « Non calculé » sans score. Changer l'origine remet les quatre selects à « Non renseigné »
- **Qualification, vue détail** (`lead-detail.tsx`) : bloc Qualification après Pipeline : Score (qui quitte le bloc Pipeline), une ligne par pilier (libellé du palier et ses points). La ligne Run et le bouton « Qualifier » de la maquette relèvent du `06`
- **Qualification, outils** (`entities/lead.ts`) : `crm_create` et `crm_update` acceptent `budgetPoints`, `needPoints`, `authorityPoints`, `fitPoints` (entier dans la borne, `null` efface) ; chaque description donne, par origine, le nom du pilier et ses paliers, tirés de la grille. `score` reste refusé en entrée. `crm_fetch` rend les critères et le score, les lignes de `crm_query` gagnent `score`. Les descriptions de `domain.ts` disent le score calculé par l'app
- **Qualification, opposition** (`optOutPerson`) : les quatre points sont vidés avec la fiche ; le score reste, comme le statut, l'intérêt et le canal
- **Candidat, modèle** `SourcingCandidate` (schema `freelance`, [ADR-018](../../../adrs/018-cloisonnement-donnees.md)) : un candidat est le signal d'une entreprise pas encore rattaché, avec de quoi le trier

| Champ | Type | Règle |
|---|---|---|
| `companyName` | `String` | requis, borne du nom d'une entreprise |
| `title` | `String` | intitulé de l'offre ou du signal, requis, 200 caractères au plus |
| `family` | `CandidateFamily` | `OFFRE_MISSION`, `SIGNAL_ENTREPRISE` |
| `signalType` | `SignalType` | un type d'entreprise (`COMPANY_SIGNAL_TYPES`) |
| `occurredOn` | `DateTime @db.Date` | date du signal, règle de `Signal.occurredOn` |
| `relevance` | `CandidateRelevance` | `HAUTE`, `MOYENNE`, `FAIBLE` |
| `zone` | `Zone?` | |
| `contactName`, `contactJobTitle` | `String?` | repris de la source, 120 caractères au plus |
| `matchReason` | `String` | requis, borne du contenu d'un signal |
| `sourceUrl` | `String @unique` | requis, adresse `http` ou `https`, borne du lien d'un signal |
| `status` | `CandidateStatus @default(A_TRIER)` | `A_TRIER`, `GARDE`, `ECARTE` |
| `createdAt`, `updatedAt` | `DateTime @db.Timestamptz` | `createdAt` date le repérage |

- **Candidat, fraîcheur** : jamais stockée, déduite à la lecture par `signalFreshness(signalType, occurredOn)`, la matrice des signaux ; `null` pour un type sans règle
- **Candidat, création** (`createSourcingCandidate`) : une source déjà enregistrée rend `already_seen` avec le statut du candidat existant, que le message de l'outil cite pour que l'agent ne le repropose pas ; un signal déjà périmé rend `stale_signal` (décision du propriétaire du 2026-11-27 : l'app porte la matrice de fraîcheur, le sourcing ne la recopie plus)
- **Candidat, tri** (`triageSourcingCandidate`) : `A_TRIER` vers `GARDE` ou `ECARTE`, puis `GARDE` vers `ECARTE` quand son ajout de lead est abandonné (`06`), sans autre retour ; tout autre tri d'un candidat déjà trié rend `already_triaged`. Le tri vide `contactName` et `contactJobTitle` : il ne reste que la société, l'intitulé et la source, de quoi ne pas le reproposer. Gardé, la personne vit dans la fiche du lead, où une opposition la couvre
- **Candidat, conservation** (`src/lib/crm/sourcing-candidates.ts`) : 18 mois après le repérage, la plus longue fenêtre de la matrice de fraîcheur (décision du propriétaire, 2026-11-27). Les lectures ignorent un candidat échu, chaque création et chaque tri suppriment les échus dans leur transaction. Aucune tâche planifiée
- **Candidat, opposition** : un candidat ne porte ni email ni profil LinkedIn, les deux seules clés qui reconnaissent une personne opposée ; la garde reste celle de la création du lead (`assertNewIdentity`)
- **Candidat, entité d'outil** `sourcing-candidate` (`entities/sourcing-candidate.ts`, modèle `entities/signal.ts`, sans Détails) :
  - `crm_search` : sur la société et l'intitulé, indice fait de l'intitulé et du statut
  - `crm_fetch`, `crm_query` : la fiche et sa fraîcheur ; filtres `status`, `family`, `relevance`, `zone`, `signalType` ; tri par défaut du plus récent repérage au plus ancien
  - `crm_create` : tous les champs sauf `status`
  - `crm_update` : `status` seul, `ECARTE`. Garder revient à l'admin, dont le clic lance l'ajout du lead avec le contact avant que le tri ne l'efface (`06`)
- **Candidat, cache** (`.claude/rules/nextjs/rendering-caching.md`) : chaque écriture revalide `/admin/leads` en variante `layout`, où le `06` pose la vue Sourcing
- **Faits déduits rendus aux outils** (décision du propriétaire du 2026-11-27) : `crm_fetch` d'un lead rend `displayStatus`, tiré de `leadDisplayStatus` (`DEAL`, `RDV_PLANIFIE` ou le statut saisi), une fiche opposée restant réduite à son identifiant ; chaque signal rendu par `crm_fetch` et `crm_query` (dans une entreprise, dans un lead, entité `signal`) porte `freshness`, tiré de `signalFreshness` (`RECENT`, `A_CONFIRMER`, `PERIME`, `null` pour un type sans règle), calculé à la lecture. Les descriptions des outils le disent
- **RGPD, AIPD** (`docs/aipd-prospection.md`, décision du propriétaire du 2026-11-27) : le score d'une personne calculé depuis des critères qu'un agent collecte sur des sources externes entre dans le type « profilage faisant appel à des données provenant de sources externes » de la [liste de la CNIL](https://www.cnil.fr/sites/default/files/atoms/files/liste-traitements-avec-aipd-requise-v2.pdf) (critères : évaluation ou notation, usage innovant). Document interne à la méthode de la CNIL (contexte, nécessité et proportionnalité, risques, mesures, validation), qui renvoie au Traitement 7 du registre pour les destinataires et les durées sans les recopier, et ne porte aucun détail privé (dépôt public). Mesures à y faire figurer : chaque écriture d'un agent validée par le propriétaire, score sans effet automatique, critères vidés à l'opposition, candidat sans contact une fois trié et purgé à 18 mois, grille limitée à l'opportunité commerciale. Relu par le propriétaire avant la mise en production des commandes du `03`
- **RGPD, registre et politique de confidentialité** : non modifiés ici, un chantier distinct les tient. Faits que ce sub-project y rend nécessaires : score calculé par l'app depuis des critères collectés par agent (et plus « saisi à la main ») ; candidats du sourcing (société, intitulé, contact et poste tels que la source les donne), conservés 18 mois, contact effacé au tri ; ligne AIPD renvoyant à `docs/aipd-prospection.md`
- **Rules** : `.claude/rules/prisma/data-modeling.md`, `.claude/rules/prisma/schema-migrations.md`, `.claude/rules/zod/schemas.md`, `.claude/rules/zod/validation.md`, `.claude/rules/nextjs/server-actions.md`, `.claude/rules/nextjs/server-actions-security.md`, `.claude/rules/nextjs/data-fetching.md`, `.claude/rules/modelcontextprotocol-server/tools.md`, `.claude/rules/modelcontextprotocol-server/input-schema.md`, `.claude/rules/modelcontextprotocol-server/tool-results.md`, `.claude/rules/modelcontextprotocol-server/tests.md`, `.claude/rules/typescript/conventions.md`, `.claude/rules/shadcn-ui/admin.md`, `.claude/rules/shadcn-ui/admin-textes.md`, `.claude/rules/react/components.md`, `.claude/rules/tailwind/conventions.md`, `.claude/rules/pino/usage.md`, `.claude/rules/vitest/setup.md`, `.claude/rules/vitest/mocks-assertions.md`

## Acceptance criteria

### Scénario 1 : entité légale écrite par l'outil
**GIVEN** une entreprise `acme` de type `CLIENT_FINAL`, sans entité légale
**WHEN** un agent appelle `crm_update` avec `fields.legalEntity` (raison sociale, forme, SIRET, siège complet)
**THEN** l'entité légale est créée avec son siège, sous le slug de l'entreprise
**AND** `crm_fetch` la rend, comme la card Entité légale du formulaire admin

### Scénario 2 : société du propriétaire protégée
**GIVEN** l'entreprise de type `MA_SOCIETE`
**WHEN** un agent appelle `crm_update` avec `fields.legalEntity`
**THEN** le résultat est `isError`, son message dit que cette entité légale se modifie dans l'admin
**AND** rien n'est écrit, alors que le formulaire admin l'enregistre toujours

### Scénario 3 : entité légale incomplète
**GIVEN** une entreprise cliente
**WHEN** un agent envoie `legalEntity` sans `address.city`
**THEN** le résultat est `isError` et nomme le champ manquant
**AND** l'entité légale existante reste intacte

### Scénario 4 : score calculé dans l'admin
**GIVEN** un lead inbound sans score
**WHEN** le propriétaire choisit les paliers 3, 2, 1 et 2 dans la card Qualification
**THEN** le champ Score affiche « 8 / 10 » avant l'enregistrement
**AND** après l'enregistrement, `crm_fetch` rend `score: 8` et les quatre points

### Scénario 5 : score repris conservé
**GIVEN** un lead au score 7 sans aucun point renseigné
**WHEN** son statut est modifié, par le formulaire ou par `crm_update`
**THEN** le score reste 7
**AND** dès qu'un point est renseigné, le score devient la somme calculée

### Scénario 6 : critères écrits par l'outil
**GIVEN** un lead outbound
**WHEN** un agent appelle `crm_update` avec `budgetPoints: 2` et `needPoints: 3`
**THEN** le score vaut 5, les deux autres piliers restant non renseignés
**AND** `crm_update` avec `fields.score` ou `budgetPoints: 4` rend `isError` sans rien écrire

### Scénario 7 : changement d'origine
**GIVEN** un lead inbound aux quatre points renseignés
**WHEN** son origine passe à `OUTBOUND` sans nouveau point
**THEN** les quatre points et le score sont vidés

### Scénario 8 : candidat créé puis relu
**GIVEN** aucun candidat
**WHEN** un agent appelle `crm_create` avec l'entité `sourcing-candidate` (société « Acme », offre de mission, `OFFRE_POSTE` datée d'il y a un mois, pertinence `HAUTE`, source `https://jobs.example.com/offres/123`)
**THEN** `crm_query` filtré sur `status: A_TRIER` le rend avec `freshness: RECENT`
**AND** le même candidat lu quatre mois plus tard rend `A_CONFIRMER`, sans écriture

### Scénario 9 : candidat déjà vu
**GIVEN** un candidat écarté dont la source est `https://jobs.example.com/offres/123`
**WHEN** un agent recrée un candidat avec la même source
**THEN** le résultat est `isError`, son message dit le candidat déjà enregistré et écarté
**AND** aucun candidat n'est créé

### Scénario 10 : tri d'un candidat
**GIVEN** un candidat à trier dont le contact est « Jane Doe », « CTO »
**WHEN** un agent appelle `crm_update` avec `status: ECARTE`
**THEN** le candidat est écarté, `contactName` et `contactJobTitle` vidés
**AND** un second `crm_update` de son statut rend `isError`

### Scénario 11 : purge à 18 mois
**GIVEN** un candidat repéré il y a plus de 18 mois
**WHEN** un agent liste les candidats
**THEN** il n'y figure pas
**AND** la création suivante d'un candidat le supprime de la base

### Scénario 12 : opposition
**GIVEN** un lead aux critères renseignés
**WHEN** le propriétaire enregistre son opposition
**THEN** les quatre points sont vidés
**AND** son score est conservé

### Scénario 13 : candidat périmé
**GIVEN** aucun candidat
**WHEN** un agent crée un candidat `OFFRE_POSTE` daté d'il y a sept mois
**THEN** le résultat est `isError`, son message dit le signal périmé
**AND** aucun candidat n'est créé

### Scénario 14 : faits déduits lus par l'outil
**GIVEN** un lead à l'entretien planifié demain et une entreprise au signal `LEVEE` daté d'il y a huit mois
**WHEN** un agent lit le lead puis l'entreprise par `crm_fetch`
**THEN** le lead rend `displayStatus: RDV_PLANIFIE`
**AND** le signal de l'entreprise rend `freshness: A_CONFIRMER`

## Tests à écrire

### Unit
- `src/lib/crm/lead-qualification.test.ts` :
  - somme des points renseignés, un pilier non renseigné ne comptant pas
  - score d'une écriture : calculé avec un point, vidé quand les points disparaissent, inchangé sans point avant ni après
  - origine changée : points non fournis vidés
  - libellé d'un palier selon l'origine
- `src/lib/crm/sourcing-candidates.test.ts` :
  - seuil de conservation à 18 mois, au jour près
  - fraîcheur d'un candidat tirée de son type et de sa date, `null` pour un type sans règle
- `src/server/actions/leads.test.ts` :
  - points transmis au domaine, « Non renseigné » en `null`
  - point hors borne rendu en erreur de champ
  - un `score` envoyé par le formulaire n'atteint pas le domaine
- `src/server/actions/persons.test.ts` :
  - l'opposition vide les critères et garde le score

### Integration
- `src/server/crm/leads.integration.test.ts` :
  - création avec points : score calculé ; sans point : score vide
  - mise à jour d'un point : score recalculé ; d'un autre champ : score repris inchangé
  - points tous effacés : score vidé
  - origine changée : points et score vidés
- `src/server/crm/companies.integration.test.ts` :
  - avec l'option de l'outil, entité légale refusée sur `MA_SOCIETE`, à la création comme à la modification, type ajouté dans le même appel compris
  - sans l'option, elle s'écrit sur `MA_SOCIETE`
- `src/server/crm/sourcing-candidates.integration.test.ts` :
  - création, puis `already_seen` et son statut sur la même source
  - tri vers `GARDE` et vers `ECARTE` : contact vidé ; gardé puis écarté accepté ; écarté puis retrié, ou gardé deux fois, `already_triaged` ; identifiant inconnu `not_found`
  - candidat échu ignoré des lectures, supprimé par la création et par le tri suivants
  - signal périmé à la création : `stale_signal`, aucun candidat créé
- `src/server/mcp/crm/tools.integration.test.ts` :
  - contrat `tools/list` (snapshot) avec l'entité `sourcing-candidate`, `legalEntity` et les critères
  - `crm_create` et `crm_update` d'une entreprise avec `legalEntity`, relue par `crm_fetch` ; refus sur `MA_SOCIETE`, sur un siège incomplet, avec `detailsSection`
  - critères d'un lead écrits par `crm_create` et `crm_update`, score relu par `crm_fetch` et `crm_query` ; `score` et point hors borne refusés
  - candidat : création, recherche, liste filtrée avec fraîcheur, tri, source déjà vue, signal périmé, champ autre que `status` refusé à la modification
  - `displayStatus` d'un lead à entretien planifié, à opportunité acceptée, sans fait déduit
  - `freshness` des signaux rendus par `crm_fetch` d'une entreprise et d'un lead, et par `crm_query` de l'entité `signal`

## Edge cases

- **Nouveau lead sans origine choisie** : la card Qualification montre la grille Outbound, comme la maquette
- **Palier 0 et « Non renseigné »** : 0 est un palier choisi qui déclenche le calcul, « Non renseigné » ne compte pas
- **Red flag** : statut `HORS_ICP` et critères laissés vides, le motif dans les Détails ; aucun champ dédié
- **Palier sans montant** : un libellé décrit le cas courant de son palier ; le choix du palier suit le guide de qualification des skills, sa justification va dans les Détails
- **Lead opposé** : fiche verrouillée, ses critères ne s'écrivent plus (`PersonLockedError` existant)
- **Type sans fraîcheur** (`PIVOT`, `ACQUISITION`) : candidat accepté, fraîcheur `null`
- **Entité légale et pays France** : `rcsNumber` ignoré, règle du domaine existante
- **`legalEntity: null`** : refusé, l'outil ne supprime pas une entité légale
- **Variante d'une même source** : `sourceUrl` est comparée telle qu'écrite, espaces de bord retirés ; une adresse qui diffère par un paramètre crée un second candidat, que l'agent évite en cherchant la société avant de créer

## Architectural decisions

### Décision : où vit la règle de qualification

**Options envisagées :**
- **A. L'app calcule** : l'agent écrit un palier par pilier, l'app somme et affiche
- **B. L'agent calcule** : l'app stocke un score écrit par l'outil

**Choix : A**

**Rationale :**
- Le score suit une correction faite à la main dans l'admin, que B rendrait faux
- Une seule grille, lue par l'admin et par les agents dans la description des outils : les guides des skills ne peuvent plus diverger de l'app

### Décision : stockage des critères

**Options envisagées :**
- **A. Quatre colonnes de points sur `Lead`** : typé, borné en base, une migration si la grille gagne un pilier
- **B. Colonne JSON** : aucune migration, mais ni borne ni type en base, à reparser à chaque lecture
- **C. Table d'un critère par ligne** : normalisée, une jointure et une clé composée pour quatre valeurs

**Choix : A**

**Rationale :**
- Les deux origines partagent les mêmes quatre piliers et les mêmes bornes
- Le schéma d'entrée de l'outil reste plat, sans branche par origine

### Décision : candidat du sourcing

**Options envisagées :**
- **A. Entité à part** : sa propre table, ses statuts de tri, sa purge
- **B. Statut de lead** : un candidat serait un lead « à trier »

**Choix : A**

**Rationale :**
- Un lead est le rôle d'une personne, un candidat peut n'avoir que sa société
- Un candidat écarté ne doit ni peser dans le pipeline ni garder une personne en base

### Décision : fraîcheur d'un candidat

**Options envisagées :**
- **A. Déduite du type et de la date du signal** par la matrice des signaux
- **B. Stockée telle que l'agent l'a estimée** au repérage

**Choix : A**

**Rationale :**
- Une fraîcheur stockée devient fausse avec le temps
- La matrice existe déjà dans l'app pour les signaux, un candidat gardé devenant le signal de son entreprise
