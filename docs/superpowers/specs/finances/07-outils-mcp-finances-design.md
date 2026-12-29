---
feature: "Feature 7 : Finances"
subproject: "outils-mcp-finances"
goal: "Exposer le domaine finances aux agents par les outils MCP génériques (dépenses, prêts, placements, comptes, scénarios), l'ouvrir à l'assistant d'agent-os sans l'ouvrir aux jobs et écrire le playbook finances-doc du freelance-toolkit, qui lit un rapport annuel ou un document de prêt joint et propose les valeurs."
status: "implemented"
complexity: "L"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["01-fichiers-prives-chiffres-design.md", "02-budget-design.md", "03-dettes-design.md", "04-placements-design.md", "05-tresorerie-design.md", "06-previsionnel-design.md"]
date: "2026-12-24"
---

# Outils MCP des finances et playbook

## Scope

Couvre le serveur `/api/mcp/finances` et ses sept outils génériques sur neuf entités (dépense, prêt, phase, restant dû et document d'un prêt, placement, relevé d'un placement, compte bancaire, scénario du prévisionnel), suppression et dépôt compris, le contexte de page de l'assistant, le fil de l'admin, l'ouverture du domaine à l'assistant d'`agent-os` (PR croisée), le skill `finances-doc` du freelance-toolkit, la ligne du budget d'un achat pro dans le domaine `comptabilite` et la mise à jour de `PRODUCTION.md` et du registre. Exclut tout job de finances (aucun bouton de lancement), l'ajustement d'un mois du prévisionnel (geste de l'écran), tout outil de synthèse (durée d'avance, part à isoler, lignes du prévisionnel : ils se lisent à l'écran), la reprise des données Notion et le gel des bases (`08`).

### État livré

À la fin de ce sub-project, on peut : dans l'assistant de l'admin, joindre le rapport annuel d'un placement et voir la session retrouver le placement, proposer un relevé (date, valeur, versé), l'écrire par `finances_create` après « Accepter » puis y déposer le rapport par `finances_upload` ; une clé sans le domaine reçoit `403` ; la PR du toolkit qui ajoute `finances-doc` est prête, fusionnée après la reprise (`08`).

## Dependencies

- `01-fichiers-prives-chiffres-design.md` (statut: approved) : chiffrement des objets déposés sous `freelance/`.
- `02-budget-design.md` (statut: approved) : schema `finances`, `Expense`, ses écritures et ses lectures, `Purchase.expenseId`.
- `03-dettes-design.md` (statut: approved) : prêt, phases, restants dus, documents, `src/server/finances/storage.ts`.
- `04-placements-design.md` (statut: approved) : placement, relevé et son versé saisi, rapport déposé.
- `05-tresorerie-design.md` (statut: approved) : `BankAccount`.
- `06-previsionnel-design.md` (statut: approved) : `ForecastScenario`.

Hors de cette feature : la Feature 9 (`feat/suivi-du-cycle-de-developpement`) rend `labelOf` obligatoire sur toute entité MCP et ajoute `record-labels.ts`, `record-types.ts`, `record-href.ts` et `appVerbOf` : ce spec s'écrit sur son code, le plan se relit après son merge. `domaine-freelance-comptabilite/07-achats-pro` livre l'entité `purchase` du domaine `comptabilite` ; son `labelOf`, son libellé (`record-types.ts`) et son glyphe (`RECORD_ICONS`) se posent à la fusion de cet epic avec la Feature 9, sinon en tête de ce sub-project. Dépôt `agent-os` et dépôt freelance-toolkit pour leurs PR.

## Files touched

- **À modifier** : `src/lib/mcp-domains.ts` (`finances` dans `MCP_DOMAINS`, `MCP_DOMAIN_LABELS` « Finances », `MCP_DOMAIN_OPTIONS`) et `src/lib/mcp-domains.test.ts`
- **À modifier** : `src/server/mcp/server.ts` (`DOMAINS` : domaine et phrase d'instructions), `src/app/api/mcp/[domain]/route.ts` (handler du domaine)
- **À créer** : `src/server/mcp/finances/domain.ts`, `registry.ts`, `uploads.ts`, `delete-refusals.ts`, `fields.ts` (unités et bornes), `views.ts`, `write.ts` (lecture, fusion du patch, écriture à la version lue)
- **À créer** : `src/server/mcp/finances/entities/expense.ts`, `loan.ts`, `loan-phase.ts`, `loan-balance.ts`, `loan-document.ts`, `placement.ts`, `placement-statement.ts`, `bank-account.ts`, `forecast-scenario.ts`
- **À modifier** : `src/server/mcp/upload/registry.ts` (`UPLOADS.finances`)
- **À modifier** : `src/server/mcp/record-labels.ts` (`NAMED_ENTITIES`), `src/lib/admin/record-types.ts` (libellé et genre de chaque entité), `src/lib/admin/record-href.ts` et `src/lib/admin/record-href.test.ts`
- **À créer** : `src/server/queries/finance-records.ts` (lecture d'une fiche par identifiant : compte, scénario, phase, restant dû, document, relevé, avec le nom et l'identifiant de leur parent ; liste des comptes et des scénarios pour leur recherche)
- **À créer** : `src/app/admin/(protected)/finances/fiche/[entity]/[id]/page.tsx` et son `loading.tsx` (redirection d'une fiche enfant vers la vue détail de son parent, sur le modèle de `missions/fiche`)
- **À modifier** : `src/lib/admin/routes.ts` (`financeRecordPath`), `src/testing/prisma.ts` (`seedLoanDocument`, rapport facultatif des relevés de `seedPlacement`)
- **À créer** : `src/lib/finances/record-links.ts` (entités, garde, lien d'une fiche) et son test
- **À modifier** : `src/lib/schemas/assistant.ts` (`ASSISTANT_ENTITIES`), `src/lib/assistant/page-context.ts` (`ENTITY_PATHS`) et son test
- **À modifier** : `src/lib/agent-jobs/tool-labels.ts` (`MCP_DOMAIN_PLACES` : « les finances »), `src/components/features/admin/agents/tool-icons.ts` (`DOMAIN_TOOL_ICONS`, `RECORD_ICONS`)
- **À modifier** : `docs/superpowers/plans/finances/03-dettes.md`, `docs/superpowers/plans/finances/04-placements.md` (retour d'un dépôt, cf. Dépôts)
- **À modifier** : `src/server/mcp/comptabilite/entities/purchase.ts`, `src/server/mcp/comptabilite/views.ts`, `src/server/mcp/comptabilite/tools-list.snapshot.json` (`expenseId` d'un achat)
- **À créer** : `src/server/mcp/finances/tools.integration.test.ts`, `uploads.integration.test.ts`, `tools-list.snapshot.json`, `src/server/queries/finance-records.integration.test.ts`
- **À modifier** : `src/app/api/mcp/[domain]/route.integration.test.ts`, `src/server/mcp/record-labels.integration.test.ts`, `src/server/mcp/comptabilite/tools.integration.test.ts` (ajouts)
- **À créer** : `.claude/skills/verify/scripts/agents-finances.mjs` ; **à modifier** : `.claude/skills/verify/scripts/run_all.mjs`, `.claude/skills/verify/SKILL.md` (ligne de flux, effets)
- **À modifier** : `docs/PRODUCTION.md` (smoke test, domaines par clé), `docs/ARCHITECTURE.md` (domaine MCP `finances`), `docs/registre-traitements.md` (hors dépôt : destinataires)
- **Dépôt `agent-os`, PR croisée** : `src/agent_os/profiles/catalog.py` (`ASSISTANT_MCP_DOMAINS` gagne `finances`, `JOB_MCP_DOMAINS` inchangé), ses tests, sa recette `/verify` et ses docs qui listent les domaines de l'assistant
- **Dépôt freelance-toolkit** : `.claude/skills/finances-doc/SKILL.md` et ses `examples/` (créés), `.claude/skills/comptabilite-doc/SKILL.md` (plafond de la micro-entreprise demandé avec les taux), `.claude/CLAUDE.md` (l'app source des finances), `index.yaml` (renvoi)

## Architecture approach

- **Modèle de la comptabilité** (spec `domaine-freelance-comptabilite/05`, ADR-025, `.claude/rules/modelcontextprotocol-server/tools.md`) : un domaine = `/api/mcp/finances`, sept outils préfixés `finances_*`, entités déclarées par `defineEntity` et rangées par `entityTable`, descriptions assemblées par `docsOf`. Un outil n'écrit jamais Prisma : il appelle les fonctions de domaine des sub-projects 02 à 06 (`DomainResult`, verrous) ; un code de domaine devient un `toolError` qui dit quoi faire (`.claude/rules/modelcontextprotocol-server/tool-results.md`). L'invalidation des pages de finances passe à `writeRecord` et `deleteRecord`.
- **Modification** : les fonctions de domaine de 02 à 06 prennent la fiche entière et sa version. L'entité lit donc la fiche et sa version, y fusionne le patch reçu, valide la fiche fusionnée par son schéma complet, puis écrit avec cette version : une écriture survenue entre-temps rend `stale`, traduit en `toolError` qui demande de relire la fiche. Seul ajout au domaine : `deleteLoan`, `deletePlacement` et `deleteStatement` acceptent la version lue, comme `deletePurchase`, pour qu'un agent ne supprime pas une fiche qui vient de recevoir un fichier.
- **Jour de lecture** : les valeurs calculées d'une lecture (prochain prélèvement, mensualité du moment, date de fin, montants d'un scénario) se lisent au jour de l'appel (`zonedToday`), comme à l'écran ; les tests figent l'horloge.
- **Schémas d'entrée** (`.claude/rules/modelcontextprotocol-server/input-schema.md`, `.claude/rules/zod/schemas.md`) : Zod 4, `.describe()` sur chaque champ, racine plate, `.partial()` et `.nullable()` en modification. Unités d'un humain à la frontière (`fields.ts`) : montants en euros (`1250.5`), taux d'un prêt en pourcentage annuel (`3.45`), part cible en pourcentage entier, jours `AAAA-MM-JJ` ; conversion en centimes et points de base avant la fonction de domaine. Les schémas de `src/lib/schemas/` ne se reprennent pas tels quels (rule) : `fields.ts` redéclare les bornes que seuls les formulaires portent (date future, montant strictement positif, fin avant le début, jour de prélèvement de 1 à 31, part cible de 1 à 100, bornes d'un scénario, contrepartie d'un prêt selon son type), pour qu'une valeur hors borne soit refusée par l'outil et non par un `CHECK`.
- **Entités** (chacune avec `labelOf`, `null` pour un identifiant mal formé) :

| Entité | Libellé | Lectures | Écritures |
|---|---|---|---|
| `expense` | son nom | recherche sur le nom et l'entreprise ; `query` par usage, catégorie, active ; `fetch` avec coût par mois et par an, prochain prélèvement | `createExpense`, `updateExpense`, `deleteExpense` |
| `loan` | son nom | recherche sur le nom et la contrepartie ; `query` par sens et type ; `fetch` avec phases, restants dus, documents (nom et identifiant), mensualité du moment, date de fin calculée | `createLoan` avec sa situation de départ (restant dû daté, mensualité, assurance, taux), comme le formulaire ; `updateLoan` sur ses seuls champs propres (nom, type, sens, contrepartie, capital, début, jour de prélèvement, notes), la situation du jour étant renvoyée inchangée : elle se modifie par `loan-phase` et `loan-balance` ; `deleteLoan` |
| `loan-phase` | prêt, nature et début (« Prêt travaux · Suspension du 2027-01-05 ») | `query` par `loanId` ; `fetch` | `saveLoanPhase`, `deleteLoanPhase` |
| `loan-balance` | prêt et date (« Prêt travaux · 2027-03-12 ») | `query` par `loanId` ; `fetch` | `saveLoanBalance`, `deleteLoanBalance` |
| `loan-document` | prêt et nom de fichier (« Prêt travaux · offre.pdf ») | `query` par `loanId` ; `fetch` (nom, taille, prêt) | `create` et `update` refusés par un `toolError` qui renvoie à `finances_upload` ; pas de suppression |
| `placement` | son nom | recherche sur le nom et l'établissement ; `query` par catégorie et statut ; `fetch` avec ses relevés et, par année, valeur, versé et gain (`yearFigures`) | `createPlacement`, `updatePlacement`, `deletePlacement` |
| `placement-statement` | placement et date (« PEA Acme · 2026-12-31 ») | `query` par `placementId` et année ; `fetch` avec le gain de sa période (`statementGain`) | `saveStatement` (`paidIn` facultatif), `deleteStatement` |
| `bank-account` | son nom | recherche sur le nom et la banque ; `query` par type | `createBankAccount`, `updateBankAccount`, `deleteBankAccount` |
| `forecast-scenario` | son nom | recherche sur le nom ; `fetch` avec les montants calculés pour l'année suivante | `createForecastScenario`, `updateForecastScenario`, `deleteForecastScenario` |

  Une entité sans recherche propre (phase, restant dû, document, relevé) rend `[]` à `finances_search` : elle se trouve par `finances_query` ou par la lecture de sa fiche parente, dont chaque ligne porte `label`, le libellé exact que la suppression attend ; son texte de suppression (`docs.delete`) le dit. Un gain inconnu sort à `null` (« Inconnu » à l'écran, `unknown` de `04`). Aucune lecture ne rend une clé d'objet ni une version.
- **Versé d'un relevé** : `paidIn` se donne à l'écriture, jamais recalculé par le serveur (`04`). Omis, il reste absent et le gain de la période est inconnu ; la description de l'outil le dit, pour qu'un agent ne l'estime pas. Sur un premier relevé il est refusé.
- **Entreprise liée** : `companyId` s'écrit par l'identifiant d'une entreprise du CRM, que l'agent cherche par `crm_search`. Une lecture rend l'identifiant et le nom de l'entreprise. Une clé qui porte `finances` sans `crm` lit ces noms : ils ne sortent pas du périmètre du propriétaire.
- **Données interdites** : aucun champ ne reçoit d'identifiant de connexion, de code ni de numéro de compte ou de contrat entier (BRAINSTORM, Feature 7). La description des champs de notes le rappelle ; le skill réduit un numéro lu sur un document à ses quatre derniers caractères.
- **Suppressions** : par le libellé exact de la fiche. Un agent ne retire jamais un fichier de finances, l'admin gardant ce pouvoir : `loan-document` n'a pas de suppression, et `delete-refusals.ts` refuse à l'agent un prêt qui porte un document, un relevé qui porte un rapport et un placement dont un relevé en porte un ; le message renvoie à l'écran. Les refus de domaine (dernier restant dû, dernier relevé, phase sans fin qui n'est pas la dernière) deviennent des `toolError`. `cascade` nomme les phases, restants dus et relevés emportés, lus avant la suppression.
- **Dépôts** (`DomainUploads`, `src/server/mcp/finances/uploads.ts`, plafond de `src/lib/file-limits.ts`, extensions `[...IMAGE_UPLOAD_EXTENSIONS, "pdf"]` comme les missions) : cible `{ entity: "loan", id, slot: "document", name }` ajoute un document au prêt sous ce nom (`addLoanDocument`), `name` obligatoire ; cible `{ entity: "placement-statement", id, slot: "report" }` pose ou remplace le rapport du relevé, `name` refusé : `store` relit le relevé et renvoie ses valeurs et sa version à `saveStatement` avec le fichier. `check` valide la cible à l'émission du ticket, `store` la relit au PUT (`target_gone`), un rattachement en échec retire l'objet. Un ticket ne sert qu'une fois : un second document demande un second ticket. `addLoanDocument` et `saveStatement` rendent `{ fileKey, previousFileKey }` (nul pour un ajout), ce que `stored()` attend ; leurs refus de dépôt (`MissionFileError`) passent par `rejection()`. Les plans `03` et `04` reçoivent ce retour. Les objets vont sous `freelance/finances/dettes` et `freelance/finances/placements`, clés privées, donc chiffrés par le module de `01` (ADR-029) sans rien changer à l'outil. Le domaine n'a pas de fichier fixe.
- **Accès** (`.claude/rules/better-auth/api-key.md`, `.claude/rules/modelcontextprotocol-server/http-handler.md`) : domaine cochable sur une clé d'API, ouvert à la clé du poste et à celle d'`agent-os` ; une clé sans lui reçoit `403`. Dans `agent-os`, `ASSISTANT_MCP_DOMAINS` gagne `finances`, `JOB_MCP_DOMAINS` ne change pas : aucun job ne déclare ce serveur. Les workers partageant une clé, « jamais aux jobs » tient au profil (`catalog.py`), pas à la clé : `PRODUCTION.md` et le registre le disent. Toute écriture d'un agent passe par une proposition acceptée (garde `app_write_guard.py` du poste, proposition de l'assistant relayée par l'admin).
- **Ordre de déploiement** : celui de `PRODUCTION.md` « Ouvrir un domaine à agent-os ». La PR du toolkit se prépare ici et se fusionne après la reprise (`08`).
- **Contexte de page et fil** : `src/lib/finances/record-links.ts` liste les entités et rend le lien de chacune par les routes de `src/lib/admin/routes.ts` : une dépense, un prêt, un placement et un compte vers leur vue détail (`expenseDetailHref`, `loanDetailHref`, `placementDetailHref`, `bankAccountDetailHref`), un scénario vers le Prévisionnel. Le lien d'une fiche se calcule sans lecture (`recordHref` est synchrone) : une phase, un restant dû, un document et un relevé pointent `/admin/finances/fiche/<entité>/<id>`, page qui lit leur parent (`src/server/queries/finance-records.ts`) et redirige vers sa vue détail, 404 pour un identifiant inconnu ou mal formé. `ASSISTANT_ENTITIES` les étale, `ENTITY_PATHS` nomme la fiche ouverte sur Budget, Dettes, Investissement et Trésorerie (`useRowDetail` publie déjà la vue détail). Le fil nomme le lieu « les finances », avec le glyphe `Wallet` de l'entrée Trésorerie du menu, et lie une fiche écrite par `record-href.ts`.
- **Achat pro** : l'entité `purchase` du domaine `comptabilite` reçoit `expenseId` en création et en modification (nullable). Sa lecture rend le seul identifiant de la dépense : son nom se lit par `finances_fetch`, une clé sans `finances` ne lisant aucun libellé des finances (même règle que le CRM, `02`). Les refus du domaine (dépense introuvable, dépense qui n'est pas d'usage Pro) deviennent des `toolError`.
- **Skill `finances-doc`** (playbook sur la forme de `missions-doc`, créé par le skill de création du toolkit) : aucun champ ni valeur recopié, ils vivent dans les descriptions des outils ; sections Entités, Vocabulaire, Procédures, règles propres ; écritures selon `.claude/CLAUDE.md` § Écritures dans l'app. Procédures :
  - enregistrer le relevé d'un placement depuis un rapport joint : lire la date d'arrêté, la valeur et les versements nets de la période, retrouver le placement, proposer le relevé, le créer, déposer le rapport ; versements illisibles : le demander, ne jamais l'estimer ;
  - enregistrer un prêt depuis une offre ou un tableau d'amortissement : capital, début, jour de prélèvement, taux, mensualité, assurance, restant dû daté ; une suspension ou un différé devient une phase ; déposer le document ;
  - relever un restant dû ou un solde de compte depuis un relevé joint ;
  - ajouter ou corriger une dépense du budget, rattacher un achat pro à sa ligne ;
  - règles : un montant ne se saisit qu'à un endroit (la mensualité d'un prêt et le versement d'un placement ne sont jamais des dépenses), aucun identifiant ni code, numéro réduit à quatre caractères, une proposition par flux.
- **Registre et docs** : `PRODUCTION.md` : smoke test (`POST /api/mcp/finances` sans clé → 401, `finances_query` authentifié), `finances` parmi les domaines de la clé du poste et de celle d'`agent-os`, jamais déclaré par un job. Registre : l'assistant d'`agent-os` et les clients MCP du propriétaire en destinataires des données de finances, nom d'un proche prêteur compris.
- **Tests** (`.claude/rules/modelcontextprotocol-server/tests.md`, `.claude/rules/vitest/setup.md`) : vrai handler par `StreamableHTTPClientTransport`, un `describe` par entité, instantané de `tools/list`, garde-fous croisés (chaque entité ouvrable depuis le fil, publiable à l'assistant, nommée par `record-labels`). Données fictives.

## Acceptance criteria

Lecture au 2027-03-15.

### Scénario 1 : relevé enregistré depuis le rapport joint
**GIVEN** un placement « PEA Acme » chez Globex Banque, versement de 500 € le 5, un relevé au 2025-12-31 de 12 000 €, et le rapport 2026 joint à l'assistant
**WHEN** la session lit le rapport (valeur 19 400 €, versements 6 000 €), appelle `finances_search` puis propose `finances_create` sur `placement-statement` et le propriétaire accepte
**THEN** le relevé du 2026-12-31 existe avec 19 400 € de valeur et 6 000 € de versé, le gain de la période vaut 1 400 €
**AND** `finances_upload` émet un ticket pour ce relevé, le PUT du PDF le rattache sous `freelance/finances/placements`

### Scénario 2 : prêt et suspension
**GIVEN** aucun prêt
**WHEN** l'agent crée par `finances_create` un prêt immobilier de 200 000 € chez Globex Banque (début 2024-06-05, prélèvement le 5, taux 3,45, mensualité 980 €, restant dû 187 500 € au 2026-12-05), puis une `loan-phase` de suspension du 2027-04-05 au 2027-10-04, mensualité nulle
**THEN** `finances_fetch` du prêt rend trois phases : l'amortissement jusqu'au 2027-04-04, la suspension, puis l'amortissement repris le 2027-10-05 aux mêmes conditions
**AND** sa date de fin calculée est postérieure à celle d'avant la suspension

### Scénario 3 : suppressions
**GIVEN** une dépense « Assurance habitation », un prêt « Prêt travaux » qui porte un document et un placement à un seul relevé, sans rapport
**WHEN** l'agent appelle `finances_delete` sur la dépense avec son nom exact, sur le prêt avec son nom exact, puis sur le relevé du placement
**THEN** la dépense est supprimée ; le prêt est refusé à l'agent avec renvoi à l'écran ; le dernier relevé est refusé par le domaine
**AND** `loan-document` n'est pas une entité de `finances_delete`

### Scénario 4 : accès
**GIVEN** une clé sans le domaine `finances` et une clé qui l'a
**WHEN** chacune appelle `POST /api/mcp/finances`
**THEN** la première reçoit 403, la seconde la liste des sept outils ; sans clé, 401

### Scénario 5 : versé jamais estimé
**GIVEN** un placement avec un relevé antérieur
**WHEN** l'agent crée un relevé sans `paidIn`
**THEN** le relevé s'enregistre sans versé et `finances_fetch` du relevé rend un gain `null`

### Scénario 6 : achat rattaché au budget
**GIVEN** un achat pro et deux dépenses, l'une Pro, l'autre Perso
**WHEN** l'agent appelle `comptabilite_update` sur l'achat avec l'`expenseId` de chacune
**THEN** la dépense Pro est rattachée, la dépense Perso refusée avec la raison
**AND** la lecture de l'achat rend l'identifiant de la dépense, sans son nom

## Tests à écrire

### Integration
- `src/server/mcp/finances/tools.integration.test.ts` :
  - `expense` : recherche, `fetch` avec ses coûts, `query` par usage, création, modification, refus de domaine en `toolError`, suppression au nom exact et mauvais libellé refusé
  - `loan` : création avec son premier restant dû et sa phase, `fetch` avec phases, restants dus et date de fin, prêt entre proches sans entreprise, suppression refusée à l'agent quand un document existe
  - `loan-phase` : suspension qui scinde l'amortissement, chevauchement refusé, suppression par son libellé
  - `loan-balance` : restant dû ajouté puis corrigé à la même date, dernier restant dû non supprimable
  - `loan-document` : `create` et `update` refusés avec renvoi à `finances_upload`, absent de l'enum de `finances_delete`
  - `placement` : création, modification d'un seul champ (patch fusionné), `fetch` avec valeur, versé et gain par année, suppression refusée à l'agent quand un relevé porte un rapport
  - `placement-statement` : création avec `paidIn` (gain rendu), sans `paidIn` (gain `null`), `paidIn` refusé sur un premier relevé, second relevé le même jour refusé, relevé futur refusé, suppression refusée à l'agent quand il porte un rapport
  - `bank-account` et `forecast-scenario` : création, modification, suppression, borne refusée par l'outil (solde daté dans le futur, congés au-delà des jours ouvrés)
  - modification concurrente : `stale` rendu en `toolError` qui demande de relire
  - garde-fous : chaque entité ouvrable depuis le fil, publiable à l'assistant, `labelOf` nul pour un identifiant mal formé ; instantané `tools/list`
- `src/server/mcp/finances/uploads.integration.test.ts` :
  - ticket pour un prêt avec `name`, document ajouté ; sans `name` refusé ; `name` refusé sur un relevé
  - rapport d'un relevé posé puis remplacé, ancien objet retiré
  - cible disparue (`target_gone`), type de fichier refusé
- `src/app/api/mcp/[domain]/route.integration.test.ts` (ajouts) :
  - `finances` : 401 sans clé, 403 sans le domaine, accès avec
- `src/server/mcp/record-labels.integration.test.ts` (ajouts, `FINANCE_TEST_TABLES` réinitialisées) :
  - libellé de chaque entité de finances, enfant préfixé du nom de son parent
- `src/server/mcp/comptabilite/tools.integration.test.ts` (ajouts) :
  - `purchase` : `expenseId` d'une dépense Pro accepté, d'une dépense Perso ou introuvable refusé, remis à nul ; lecture sans nom de dépense

### Unit
- `src/lib/finances/record-links.test.ts` :
  - lien de chaque entité, enfants vers la page de redirection, aucun lien pour un identifiant mal formé
- `src/lib/admin/record-href.test.ts` (ajouts) :
  - une fiche de finances rend son lien
- `src/lib/assistant/page-context.test.ts` (ajouts) :
  - dépense, prêt, placement et compte ouverts nommés dans la ligne de contexte

## Edge cases

- **Deux fiches du même nom** (deux dépenses « Assurance ») : la suppression vise l'identifiant, le libellé ne sert que de confirmation ; la recherche rend les deux avec leur entreprise en indice.
- **Clé sans le domaine `crm`** : l'agent ne peut pas chercher une entreprise. Une dépense s'écrit sans elle ; pour un placement, un compte ou un prêt hors proches, qui l'exigent, l'agent s'arrête et demande l'identifiant.
- **Rapport sans versements lisibles** : relevé créé sans `paidIn`, complété ensuite par `finances_update`.
- **Document de prêt d'un proche** : contrepartie en `counterpartyName`, sans `companyId` ; les deux ensemble, ou la contrepartie que le type exige absente, sont refusés par le schéma de l'entité, le domaine ne faisant qu'effacer l'autre champ au changement de type (`03`).
- **Dépôt sur un relevé supprimé entre le ticket et le PUT** : `target_gone`, aucun objet gardé.

## Architectural decisions

### Décision : enfants d'un prêt et d'un placement

**Options envisagées :**
- **A. Entités à part** (`loan-phase`, `loan-balance`, `loan-document`, `placement-statement`), comme les tâches et les points ouverts d'un chantier dans `missions`.
- **B. Tableaux imbriqués** dans l'écriture du prêt et du placement.

**Choix : A**

**Rationale :**
- Chaque écriture appelle une fonction de domaine existante, avec ses refus.
- Une proposition porte une ligne par écriture : un restant dû ajouté ne réécrit pas le prêt.
- La racine d'un schéma d'outil reste plate.

### Décision : suppression d'une fiche qui porte des fichiers

**Options envisagées :**
- **A. Un agent ne retire aucun fichier** : ni document de prêt, ni relevé à rapport, ni leur parent ; permis à l'écran.
- **B. Permise à l'agent**, fichiers listés dans `cascade`.

**Choix : A**

**Rationale :**
- Un rapport annuel ou une offre de prêt ne se retrouve pas toujours ailleurs.
- Même règle que le CRA envoyé et le chantier non vide des missions.
- Remplacer le rapport d'un relevé par un dépôt reste permis : la proposition nomme le fichier.

### Décision : périmètre des outils

**Options envisagées :**
- **A. Les fiches saisies** et leurs valeurs calculées au jour de l'appel, sans synthèse ni ajustement du prévisionnel.
- **B. Plus des outils de synthèse** (trésorerie, prévisionnel).

**Choix : A**

**Rationale :**
- La reprise (`08`) et la lecture d'un document n'écrivent que des fiches.
- Une synthèse croise quatre domaines (comptabilité, missions, budget, placements) : elle se lit à l'écran, un besoin réel d'agent la justifiera.
