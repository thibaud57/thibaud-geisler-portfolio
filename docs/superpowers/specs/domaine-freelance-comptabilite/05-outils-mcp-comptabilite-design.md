---
feature: "Feature 6 : Domaine freelance Comptabilité"
subproject: "outils-mcp-comptabilite"
goal: "Exposer le domaine comptabilite aux agents par les outils MCP génériques (factures, taux de la société, déclarations URSSAF et TVA), l'ouvrir à l'assistant d'agent-os et rebrancher le skill comptabilite-doc du freelance-toolkit de Notion sur ces outils."
status: "implemented"
complexity: "L"
tdd_scope: "partial"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: ["02-ecran-facturation-design.md", "04-ecran-declarations-design.md"]
date: "2026-12-22"
---

# Outils MCP de la comptabilité et bascule du skill

## Scope

Couvre le serveur `/api/mcp/comptabilite` et ses sept outils génériques sur quatre entités (facture, taux de la société, déclaration URSSAF, déclaration TVA), suppression et dépôt compris, le contexte de page de l'assistant, le fil de l'admin, l'ouverture du domaine à l'assistant d'`agent-os` (PR croisée), la réécriture du skill `comptabilite-doc` du freelance-toolkit en playbook sur ces outils et la mise à jour du registre et de `PRODUCTION.md`. Exclut tout job comptable (aucun bouton de lancement), la reprise des données Notion et le gel des bases (06) et l'exposition des champs du régime daté dans l'entité `company` du CRM (03).

### État livré

À la fin de ce sub-project, on peut : dans l'assistant de l'admin, joindre le PDF Indy d'une facture et voir la session retrouver le CRA du mois, proposer l'enregistrement de la facture, l'écrire par `comptabilite_create` après « Accepter » puis y déposer le PDF par `comptabilite_upload` ; la PR du toolkit qui bascule le skill `comptabilite-doc` est prête, fusionnée après le chargement de la reprise (06).

## Dependencies

- `02-ecran-facturation-design.md` (statut: implemented) : pages et chemins de Facturation, que le contexte de page et le fil de l'admin désignent.
- `04-ecran-declarations-design.md` (statut: implemented) : pages des déclarations et par elles les données du 01 et du 03.

## Files touched

- **À modifier** : `src/lib/mcp-domains.ts` (`comptabilite` dans `MCP_DOMAINS`, `MCP_DOMAIN_LABELS` « Comptabilité », `MCP_DOMAIN_OPTIONS`)
- **À modifier** : `src/server/mcp/server.ts` (`DOMAINS` : domaine et phrase d'instructions)
- **À créer** : `src/server/mcp/comptabilite/domain.ts`, `registry.ts`, `uploads.ts`, `delete-refusals.ts`, `declaration-tools.ts` (commun aux deux déclarations), `fields.ts` (unités), `views.ts`
- **À modifier** : `src/app/api/mcp/[domain]/route.ts` (handler du domaine, exigé par son `Record<McpDomain, …>`)
- **À créer** : `src/server/mcp/comptabilite/entities/invoice.ts`, `accounting-rate.ts`, `urssaf-declaration.ts`, `vat-declaration.ts`
- **À modifier** : `src/server/mcp/upload/registry.ts` (`UPLOADS.comptabilite`)
- **À créer** : `src/server/mcp/upload/stored-file.ts` (fichier, refus et réponse d'un dépôt, partagés avec les missions), `src/lib/comptabilite/revalidate.ts` (`invalidateAccountingCaches`, commun aux actions et aux outils)
- **À modifier** : `src/server/mcp/missions/entities/phase.ts`, `src/server/mcp/crm/entities/company.ts`, `src/server/mcp/crm/delete-refusals.ts` (une facture se supprime aussi par `comptabilite_delete`)
- **À créer** : `src/server/mcp/comptabilite/tools.integration.test.ts`, `declarations.integration.test.ts`, `uploads.integration.test.ts`, `tools-list.snapshot.json`
- **À modifier** : `src/app/api/mcp/[domain]/route.integration.test.ts` (401, 403, accès du domaine)
- **À modifier** : `src/lib/schemas/assistant.ts` (`ASSISTANT_ENTITIES` : entités comptables), `src/lib/assistant/page-context.ts` (`ENTITY_PATHS`)
- **À modifier** : `src/lib/agent-jobs/tool-labels.ts` (lieu « Comptabilité »), `src/components/features/admin/agents/tool-icons.ts` (`BillingIcon`), `src/components/features/admin/agents/ThreadContentItem.tsx` (lien d'une fiche écrite)
- **À créer** : `src/lib/comptabilite/record-links.ts`, `src/app/admin/(protected)/facturation/taux/page.tsx` (redirection d'un taux vers la fiche de l'entreprise de l'éditeur) et son `loading.tsx`
- **À créer** : `.claude/skills/verify/scripts/agents-comptabilite.mjs` et sa ligne dans la recette
- **À modifier** : `docs/PRODUCTION.md` (smoke test, table de rotation des clés, ouverture du domaine à `agent-os`), `docs/registre-traitements.md` (Traitement 7 : destinataires et domaines), `docs/ARCHITECTURE.md` (domaine MCP `comptabilite`)
- **Dépôt `agent-os`, PR croisée** : `src/agent_os/profiles/catalog.py` (`ASSISTANT_MCP_DOMAINS` gagne `comptabilite`, `JOB_MCP_DOMAINS` inchangé) et les tests, recette `/verify` et docs qui listent les domaines de l'assistant (relevé par grep sur `"crm", "missions"`)
- **Dépôt freelance-toolkit** : `.claude/skills/comptabilite-doc/SKILL.md` (réécrit), `references/{facturation,declarations-urssaf,declarations-tva}.json` (supprimés), `examples/` (exemples de propositions), `.claude/rules/ecritures-app.md` (`paths` : le skill), `.claude/CLAUDE.md` (l'app source de la comptabilité)

## Architecture approach

- **Modèle des missions** (spec `domaine-freelance-missions/07`, ADR-025, `.claude/rules/modelcontextprotocol-server/tools.md`) : un domaine = `/api/mcp/comptabilite`, sept outils préfixés `comptabilite_*`, entités déclarées par `defineEntity` et rangées par `entityTable`, descriptions assemblées par `docsOf`. Un outil n'écrit jamais Prisma : il appelle les fonctions de domaine du 01 et du 03 (`DomainResult`, verrous), en patch sans version ; un code de domaine devient un `toolError` qui dit quoi faire (`.claude/rules/modelcontextprotocol-server/tool-results.md`). Invalidation par `invalidateAccountingCaches` (01) passée à `writeRecord` et `deleteRecord`.
- **Schémas d'entrée** (`.claude/rules/modelcontextprotocol-server/input-schema.md`, `.claude/rules/zod/schemas.md`) : Zod 4, `.describe()` sur chaque champ, racine plate, `.partial()` et `.nullable()` en modification. Unités d'un humain à la frontière : taux en pourcentage (`20`), montants en euros (`5000.5`), jours `AAAA-MM-JJ` par le codec de dates ; conversion en points de base et centimes avant la fonction de domaine.
- **Entités** :
  - `invoice` : recherche sur le numéro, le cocontractant et le client final ; `fetch` rend `AdminInvoice` (montants, échéance, statut, cocontractant, client) ; `query` filtre par statut, année, mission, impayées ; `create` depuis `activityReportId` (valeurs par défaut du 01), taux de TVA exigé, `null` en franchise : omis, il enregistrerait une facture sans TVA ; `update` par patch ; `delete` avec le numéro exact ; dépôt du PDF.
  - `accounting-rate` : lecture, création et modification des taux de la société de l'éditeur, sans `delete` (absente de l'enum de `comptabilite_delete`).
  - `urssaf-declaration` et `vat-declaration` : une fiche par période. L'identifiant d'une période est sa clé, stable même sans fiche stockée (`src/lib/comptabilite/period-ids.ts`) : `urssaf:AAAA-MM` et `vat:<kind>:AAAA-MM-JJ`. Le socle accepte un identifiant non uuid (`recordIdField` est une chaîne). `query` et `search` rendent les périodes déduites du 03 (libellé de période en `label`, clé en `id` ; montants, statut, factures liées, fiche ou rien) ; `update` par clé crée ou modifie la fiche (`saveUrssafDeclaration`, `saveVatDeclaration`) ; `delete` efface la fiche, le libellé exact étant celui de la période (« février 2027 », « Acompte juillet 2027 », libellés de `vatPeriodLabel`). `defineEntity` exigeant un `create` : celui des deux déclarations rend un `toolError` qui renvoie à `comptabilite_update` avec la clé, sans toucher au socle partagé (aucun acompte 3514 ne s'ajoute, cf. 03).
- **Suppressions permises** (décision du propriétaire) : facture, fiche d'une déclaration, acompte ; jamais un taux. Refus d'agent dans `delete-refusals.ts` : effacer une déclaration « Prélevée » ou vider sa date de prélèvement, ce qui la rendrait effaçable, est refusé à l'agent (l'admin garde ce pouvoir), comme les refus fixés des missions.
- **Dépôts** (`DomainUploads` du socle, `MAX_FILE_BYTES`, SVG refusé) : cible `invoice` (PDF seul, par l'écriture du PDF du 01) et cibles `urssaf-declaration`, `vat-declaration` (justificatif PDF ou image, par celle du 03) ; `check` valide la cible à l'émission du ticket (une période sans fiche est refusée, avec un message qui renvoie d'abord à `comptabilite_update`), `store` la relit au PUT (`target_gone`), un rattachement en échec retire l'objet.
- **Accès** : domaine cochable sur une clé d'API (`MCP_DOMAIN_OPTIONS`, `.claude/rules/better-auth/api-key.md`), ouvert à la clé du poste et à celle d'`agent-os` ; une clé sans lui reçoit `403` (`.claude/rules/modelcontextprotocol-server/http-handler.md`). Dans `agent-os`, `ASSISTANT_MCP_DOMAINS` gagne `comptabilite`, `JOB_MCP_DOMAINS` reste `("crm", "missions")` : aucun job comptable. Toute écriture d'un agent passe par une proposition acceptée (garde globale `app_write_guard.py` du poste, qui reconnaît déjà tout `mcp__<d>__<d>_<verbe>` ; proposition de l'assistant relayée par l'admin). Les workers d'`agent-os` partageant une seule clé, « aucun job comptable » tient à la déclaration du serveur dans le profil (`catalog.py`), pas à la clé : le registre des traitements et l'ADR-004 d'`agent-os` le disent.
- **Ordre de déploiement** (`PRODUCTION.md` « ouvrir un domaine à agent-os ») : release du portfolio et smoke test, clé du poste puis clé d'`agent-os` élargies à `comptabilite`, `APP_MCP_API_KEY` mise à jour, release d'`agent-os` (sa parité de démarrage exige le serveur du domaine), ancienne clé supprimée. La PR du toolkit se prépare ici et ne se fusionne qu'après le chargement de la reprise (06) : d'ici là le skill reste celui de Notion et rien ne s'écrit dans les tables comptables de production hors des fiches d'essai, supprimées ensuite.
- **Contexte de page et fil** : l'assistant connaît la facture ouverte (détail du Journal) et la période ouverte (sa vue détail) par `ENTITY_PATHS` : `useRowDetail` publie déjà la vue détail ouverte. La garde de `src/lib/schemas/assistant.ts` (un `?detail=` forgé n'injecte aucun texte dans la ligne de contexte) accepte déjà une clé de période dans `detailId` (04) ; `pageRecord.id` reste en `z.uuid()`, aucune page ne présentant une période ; le fil de l'admin nomme le lieu « Comptabilité », glyphe `BillingIcon` et lie une facture écrite à `/admin/facturation?detail=<id>`, une déclaration à sa vue détail (`?detail=<clé>`). `agent-os` n'émet l'événement d'une fiche écrite que pour ses jobs : une écriture de l'assistant n'affiche pas ce lien.
- **Skill `comptabilite-doc` en playbook** (modèle `missions-doc`, spec `domaine-freelance-missions/08`) : aucun champ, valeur ni gabarit recopié (ils vivent dans les descriptions des outils) ; sections Entités, Vocabulaire, Procédures, règles métier propres au skill ; écritures selon `.claude/rules/ecritures-app.md` (recherche avant création, une proposition par flux et une ligne par écriture, suppression avec libellé et id). Procédures :
  - enregistrer une facture depuis le PDF Indy joint : lire numéro, date, quantité, TJM et TVA sur le PDF, résoudre la mission et le CRA du mois (`missions_*`), proposer, créer, déposer le PDF ;
  - passer une facture payée : date de paiement et note de virement ;
  - déclarer l'URSSAF d'un mois : lire la période, rappeler les montants à reporter, poser la date de déclaration, déposer l'accusé ;
  - déclarer une CA3 ou une CA12 : TVA déductible, montants à reporter, date, accusé ;
  - vérifier la cohérence : trous de numérotation, écarts après déclaration, taux manquant ;
  - réviser les taux : en janvier et à la fin d'une période de taux réduit, ajouter la ligne de taux datée (`accounting-rate`), le taux précédent s'appliquant jusque-là.

  Règles gardées de l'ancien skill : base encaissée et non facturée, une facture encaissée alimente l'URSSAF toujours et la TVA si elle est soumise, arrondir une seule fois, la mention 293 B sort avec l'assujettissement. `references/*.json` et les conventions du MCP Notion disparaissent.
- **Registre et docs** : Traitement 7, destinataires (sessions d'`agent-os` et assistant qui lisent, écrivent, suppriment et déposent par `comptabilite_*`) et domaines de la ligne Sécurité ; `PRODUCTION.md` : smoke test (`POST /api/mcp/comptabilite` sans clé → 401, `comptabilite_query` et `comptabilite_fetch` authentifiés), domaines par clé dans la table de rotation.
- **Tests** (`.claude/rules/modelcontextprotocol-server/tests.md`, `.claude/rules/vitest/setup.md`) : vrai handler par `StreamableHTTPClientTransport`, un `describe` par entité, instantané de `tools/list`, refus et garde-fous croisés (entités ouvrables depuis le fil, publiables à l'assistant). Données fictives.

## Acceptance criteria

### Scénario 1 : facture enregistrée depuis le PDF joint
**GIVEN** une mission chez Acme via Globex, son CRA de janvier 2027 à 19,5 jours et un PDF de facture `F202701-1` joint à l'assistant
**WHEN** la session lit le PDF, appelle `missions_query` puis propose `comptabilite_create` sur `invoice` et le propriétaire accepte
**THEN** la facture existe avec 19,5 jours, un TJM de 600 et Globex pour cocontractant
**AND** `comptabilite_upload` émet un ticket pour la facture, le PUT du PDF le rattache sous `freelance/comptabilite/factures/`

### Scénario 2 : déclarer un mois URSSAF
**GIVEN** février 2027 « À déclarer », sans fiche
**WHEN** l'agent appelle `comptabilite_update` sur `urssaf-declaration` d'identifiant `urssaf:2027-02` avec la date de déclaration
**THEN** la fiche est créée, la période passe « Déclarée » et ses montants sont figés

### Scénario 3 : suppressions
**GIVEN** une facture `F202701-1`, une fiche URSSAF de février 2027 « Prélevée » et un taux de la société
**WHEN** l'agent appelle `comptabilite_delete` sur la facture avec « F202701-1 », sur la fiche avec « février 2027 », puis cherche à supprimer le taux
**THEN** la facture et son PDF sont supprimés ; la fiche « Prélevée » est refusée à l'agent ; le taux n'est pas une entité de `comptabilite_delete`

### Scénario 4 : accès
**GIVEN** une clé sans le domaine `comptabilite` et une clé qui l'a
**WHEN** chacune appelle `POST /api/mcp/comptabilite`
**THEN** la première reçoit 403, la seconde la liste des outils ; sans clé, 401

### Scénario 5 : skill basculé
**GIVEN** le freelance-toolkit sur le poste
**WHEN** le propriétaire demande d'enregistrer une facture
**THEN** le skill suit sa procédure sur `comptabilite_*` et `missions_*`, propose avant d'écrire et n'appelle aucun outil Notion

## Tests à écrire

### Integration
- `src/server/mcp/comptabilite/tools.integration.test.ts` :
  - `invoice` : recherche, `fetch`, `query` (impayées, année), création depuis un CRA avec valeurs par défaut, modification, refus de domaine en `toolError` (`number_taken`, `invoice_exists`), suppression avec le numéro exact et mauvais libellé refusé
  - `accounting-rate` : lecture, création, modification ; absent de l'enum de `comptabilite_delete`
  - `urssaf-declaration` : `query` des périodes déduites avec leur clé, `update` qui crée puis modifie la fiche, clé hors période refusée, effacement d'une fiche « Déclarée », refus d'effacer une « Prélevée »
  - `vat-declaration` : `create` refusé avec renvoi à `comptabilite_update`, `update` d'une CA3 (TVA déductible), effacement d'un acompte
  - dépôts : ticket pour une facture et pour une période, PDF rattaché, image refusée sur une facture, cible disparue (`target_gone`)
  - garde-fous : chaque entité ouvrable depuis le fil, publiable à l'assistant ; instantané `tools/list`
- `src/app/api/mcp/[domain]/route.integration.test.ts` (ajouts) :
  - `comptabilite` : 401 sans clé, 403 sans le domaine, accès avec

### Unit
- `src/lib/assistant/page-context.test.ts` (ajouts) :
  - facture et périodes ouvertes nommées dans la ligne de contexte
- `src/lib/comptabilite/record-links.test.ts` :
  - lien de chaque entité, aucun lien pour un identifiant mal formé

## Edge cases

- **PDF illisible ou numéro absent** : la session demande la valeur manquante avant toute proposition (procédure du skill).
- **Mois sans CRA** : la session le signale et ne propose rien ; la facture se crée depuis un CRA.
- **Taux manquant** : `fetch` et `query` rendent `rate_missing` sur les montants concernés, la session le dit au lieu d'inventer un taux.
- **Deux sessions sur une même période** : le verrou de période du 03 sérialise, la seconde voit la fiche créée.
- **Worker d'`agent-os` démarré avant l'élargissement de sa clé** : `403` au démarrage, d'où l'ordre de déploiement.

## Architectural decisions

### Décision : accès au domaine

**Options envisagées :**
- **A. Poste et assistant d'`agent-os`** : le skill sur le poste et l'aide à la saisie depuis l'admin, écritures sous proposition acceptée.
- **B. Poste seulement** : pas de PR `agent-os`, pas d'aide à la saisie dans l'admin.

**Choix : A**

**Rationale :**
- Le PDF Indy se joint dans l'admin ; même logique que le CRM et les missions.
- Aucun job comptable : le domaine ne rejoint que la liste de l'assistant.
- Décidé par le propriétaire le 2026-12-22.

### Décision : identifiant d'une déclaration

**Options envisagées :**
- **A. Clé de période** (`urssaf:AAAA-MM`, `vat:<kind>:AAAA-MM-JJ`) : stable avant comme après la création de la fiche, une période se désigne toujours de la même façon.
- **B. Id de la fiche stockée** : une période sans fiche n'a pas d'identifiant, il faudrait un outil propre pour la créer.

**Choix : A**

**Rationale :**
- Les périodes sont déduites (03) : la clé suit le modèle des données.
- Les outils génériques suffisent, sans outil propre à la tâche.
