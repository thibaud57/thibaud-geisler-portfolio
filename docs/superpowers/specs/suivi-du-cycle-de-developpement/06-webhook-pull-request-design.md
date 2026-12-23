---
feature: "Feature 9 : Suivi du cycle de développement"
subproject: "webhook-pull-request"
goal: "Recevoir de la GitHub App l'état des pull requests des dépôts suivis, le montrer sur les cartes concernées et passer celles-ci à « Fait » au merge."
status: "implemented"
complexity: "M"
tdd_scope: "full"
execution: "inline"
model: "opus"
effort: "high"
depends_on: ["01-projets-fiche-journal-design.md", "02-cartes-donnees-mcp-design.md", "03-ecran-kanban-design.md", "04-runs-de-carte-design.md", "05-fil-run-dev-design.md"]
date: "2026-12-22"
---

# Cartes et pull requests

## Scope

Couvre la route qui reçoit l'événement `pull_request` de la GitHub App, le contrôle de sa signature, l'enregistrement de la pull request, son rattachement aux cartes, l'avancée de ces cartes et l'affichage du lien. Exclus : tout autre événement GitHub (CI, revue, push), toute écriture vers GitHub, les pull requests des sessions de specs (`createur-specs-session`, qui étend le rattachement).

### État livré

À la fin de ce sub-project, on peut : ouvrir sur un dépôt suivi une pull request depuis la branche d'une feature, voir les cartes de cette feature passer « En revue » avec leur lien vers elle, puis la merger et retrouver les cartes « Fait ».

## Dependencies

- `01-projets-fiche-journal-design.md` (statut: approved) : projet et son dépôt, verrou de sa ligne
- `02-cartes-donnees-mcp-design.md` (statut: approved) : cartes, projet et dépôt, référence d'un sub-project
- `03-ecran-kanban-design.md` (statut: approved) : board, journal et fiche
- `04-runs-de-carte-design.md` (statut: approved) : branche et pull request d'un run
- `05-fil-run-dev-design.md` (statut: approved) : fil d'un run et panneau des runs actifs

Hors de ce dépôt, geste du propriétaire dans la GitHub App d'`agent-os` : URL du webhook, secret et abonnement à l'événement « Pull request ».

## Références de design

- **Maquette** : colonne « PR » du journal, ligne « Pull request » de la fiche `kbDetail`
- **Design system** : `Kanban`, `DataTable`, `DetailDialog`
- **Règle de lecture** : `.claude/rules/design/claude-design.md`, `.claude/rules/shadcn-ui/admin.md`

## Files touched

- **À modifier** : `prisma/schema.prisma` (enum `DevPullRequestState`, modèle `DevPullRequest`, `DevCard.pullRequestId`) ; **à créer** : sa migration
- **À créer** : `src/app/api/webhooks/github/route.ts`, `route.test.ts`
- **À créer** : `src/server/github/webhook-signature.ts`, `webhook-signature.test.ts`, `src/server/github/pull-request-event.ts` (lecture de l'événement)
- **À créer** : `src/lib/dev/pull-requests.ts`, `pull-requests.test.ts` (branche vers cartes, statut qui suit)
- **À créer** : `src/server/dev/pull-requests.ts`, `pull-requests.integration.test.ts`
- **À modifier** : `src/server/dev/card-runs.ts`, `card-runs.integration.test.ts` (pull request d'un run terminé)
- **À modifier** : `src/env.ts`, `compose.yaml` et le fichier d'exemple des variables (`GITHUB_WEBHOOK_SECRET`)
- **À modifier** : `src/server/queries/dev-cards.ts`, `src/server/mcp/dev/entities/dev-card.ts`, `src/server/mcp/dev/tools.integration.test.ts`, `src/components/features/admin/dev/cards/DevCardsTable.tsx`, `dev-card-columns.tsx`, `dev-card-table-widths.ts`, `dev-card-detail.tsx`, `use-dev-card-run.tsx`
- **À modifier** (carte engagée) : `src/server/dev/dev-cards.ts`, `dev-cards.integration.test.ts`, `src/server/mcp/dev/delete-refusals.ts`, `src/server/actions/dev-cards.ts`, `dev-cards.types.ts`, `dev-cards.test.ts`
- **À modifier** (lien dans le fil) : `src/server/queries/active-runs.ts`, `src/lib/agent-jobs/active-runs.ts`, `active-runs.test.ts`, `src/lib/schemas/active-runs.ts`, `src/components/features/admin/agents/ActiveRunsPanel.tsx`
- **À créer** : `src/server/http/capped-body.ts` ; **à modifier** : `src/app/api/mcp/uploads/[ticket]/route.ts`
- **À modifier** : `src/testing/prisma.ts`, `src/testing/test-tables.ts`
- **À modifier** : `docs/PRODUCTION.md` (variable, secret et rotation, rate limit, livraison manquée), `docs/ARCHITECTURE.md` (route entrante), `.claude/skills/verify/SKILL.md` ; **à créer** : `.claude/skills/verify/scripts/_github-event.mjs` (événement signé fictif)
- **À modifier** (`agent-os`) : `docs/PRODUCTION.md` (case du webhook)

## Architecture approach

- **Route** `POST /api/webhooks/github`, hors du proxy comme toute route `/api`. Contrôles du moins coûteux au plus coûteux : débit par IP, taille annoncée puis lue (1 Mio), signature, type d'événement, forme du corps
- **Signature** : HMAC-SHA256 du corps brut avec `GITHUB_WEBHOOK_SECRET`, comparé à `X-Hub-Signature-256` en temps constant. Le corps ne se lit en JSON qu'ensuite
- **Réponses** : 401 sans signature valide, 413 trop grand, 429 au-delà du débit, 400 pour un corps signé illisible, 204 dans tous les autres cas, événement ignoré compris. Aucun détail dans la réponse
- **`DevPullRequest`** : projet (`Cascade`), dépôt et numéro (uniques dans le projet, qui peut changer de dépôt), adresse, branche, état (`OPEN`, `MERGED`, `CLOSED`), date de l'événement. Une carte porte au plus une pull request, la dernière ; une pull request porte plusieurs cartes
- **De la branche aux cartes**, dans le projet du dépôt, comparé sans la casse :

| Branche | Cartes |
|---|---|
| `feat/<feature>` | celles de cette feature, « En cours » ou « En revue » |
| branche d'un run de correction | la carte de ce run |
| autre, ou dépôt non suivi | aucune, événement ignoré |
| toute branche d'un fork | aucune, événement ignoré : n'importe qui peut en ouvrir une sur un dépôt public |
| toute branche vers une autre que `develop` ou `main` | aucune, événement ignoré : la merger ne livre rien |

- **La carte suit la pull request** :

| Pull request | Carte |
|---|---|
| ouverte, rouverte | « En cours » devient « En revue » |
| mergée | « Fait » |
| fermée sans merge | inchangée, lien marqué « fermée » |

  Une carte en « Backlog » ou « Prêt » n'a rien dans la pull request : elle ne bouge pas
- **Deux sources, une écriture** : le webhook et la fin d'un run, qui rend l'adresse de sa pull request, passent par la même fonction. La fin d'un run ne fait que créer la pull request, elle ne change jamais un état déjà enregistré : une retouche finie après le merge la rouvrirait. L'ordre d'arrivée ne compte pas : un événement plus ancien que l'état enregistré est ignoré, le même événement reçu deux fois ne change rien
- **Travail fait sur le poste** : une pull request ouverte à la main depuis `feat/<feature>` avance les cartes comme celle d'un run
- **Carte engagée** : comme avec un run, son projet et sa référence ne changent plus tant que sa pull request est ouverte. Un agent ne supprime pas une carte qui en a une
- **Affichage** : dans le fil d'un run, lien vers la pull request ; « #148 » dans la colonne « PR » du journal, « PR #148 » dans les liens de la fiche. Rien sur le board, où l'état du run doit rester lisible. `dev_fetch` la rend aussi
- **Logs** (`.claude/rules/pino/usage.md`) : `github_webhook:received`, `ignored`, `rejected`, avec dépôt, numéro et raison, jamais le corps ni la signature ; un dépassement du débit se logue `rate_limit:exceeded`

## Acceptance criteria

### Scénario 1 : pull request d'une feature
**GIVEN** le projet sur `acme/agent-veille`, C-22 et C-23 de la feature `alertes` « En revue », C-24 de la même feature en « Backlog »
**WHEN** GitHub envoie l'ouverture de la pull request 148 depuis `feat/alertes`
**THEN** C-22 et C-23 portent « #148 » au journal, C-24 ne change pas

### Scénario 2 : merge
**GIVEN** la pull request 148 rattachée à C-22 et C-23
**WHEN** elle est mergée
**THEN** les deux cartes passent « Fait »

### Scénario 3 : fermée sans merge
**GIVEN** la même pull request, fermée sans merge
**WHEN** le propriétaire ouvre C-22
**THEN** la carte est toujours « En revue » et sa fiche montre « PR #148 · fermée »

### Scénario 4 : signature fausse
**GIVEN** un corps signé avec un autre secret, ou sans signature
**WHEN** il arrive sur la route
**THEN** elle répond 401 et rien n'est écrit

### Scénario 5 : événements dans le désordre
**GIVEN** le merge de la 148 déjà enregistré
**WHEN** son ouverture arrive en retard
**THEN** la pull request reste mergée et les cartes « Fait »

### Scénario 6 : correction
**GIVEN** un run de correction terminé sur `fix/alerte-envoyee-deux-fois`
**WHEN** le propriétaire ouvre la carte avant l'arrivée du webhook
**THEN** sa fiche montre déjà la pull request que le run a rendue

### Scénario 7 : dépôt non suivi
**GIVEN** une pull request d'un dépôt de la GitHub App sans projet dans l'app
**WHEN** l'événement arrive
**THEN** la route répond 204 et rien n'est écrit

## Tests à écrire

### Unit
- `src/server/github/webhook-signature.test.ts` : accepte l'exemple publié par GitHub, refuse un corps modifié d'un octet, un en-tête absent ou mal formé
- `src/lib/dev/pull-requests.test.ts` : une ligne par cas des deux tableaux
- `src/app/api/webhooks/github/route.test.ts` : 401, 413, 429, 400 et 204, sans écriture hors du dernier cas utile

### Integration
- `src/server/dev/pull-requests.integration.test.ts` :
  - rattache et avance les cartes de la feature, laisse celles pas commencées
  - merge, fermeture et réouverture
  - événement rejoué ou en retard sans effet
  - dépôt en casse différente reconnu
  - pull request d'un fork ignorée, même nom de branche
  - seconde pull request d'une feature : seules les cartes pas encore faites la reçoivent
- `src/server/dev/card-runs.integration.test.ts` : la pull request d'un run terminé est rattachée à sa carte, une clôture à toutes celles de la feature
- carte engagée (`dev-cards.integration.test.ts`, `tools.integration.test.ts`, `dev-cards.test.ts`) : projet et référence gardés tant que la pull request est ouverte, avec sa raison ; suppression refusée à un agent
- `src/lib/agent-jobs/active-runs.test.ts` : la signature change quand une pull request arrive

## Edge cases

- **App arrêtée pendant l'envoi** : GitHub ne renvoie pas seul une livraison perdue. L'ouverture est rattrapée par la fin du run ; un merge manqué se renvoie depuis la page de l'App ou la carte se déplace à la main, ce que PRODUCTION.md décrit
- **Pull request de `develop` vers `main`** : branche sans carte, ignorée
- **Carte déplacée à la main après l'ouverture** : seul le merge la bouge encore, sauf remise en « Backlog » ou « Prêt », où son travail reste à faire
- **Projet dont le dépôt change** : les pull requests enregistrées restent, les nouvelles suivent le nouveau dépôt
- **Pull request en brouillon** : traitée comme ouverte
- **Secret absent au démarrage** : l'app ne démarre pas, comme pour tout secret. Il se pose donc en production avant le merge vers `main`

## Architectural decisions

### Décision : comment l'app apprend l'état d'une pull request

**Options envisagées :**
- **A. Webhook de la GitHub App** : immédiat, un seul réglage pour tous les dépôts, mais une route publique à protéger
- **B. Lecture par `agent-os` à l'affichage** : aucune route entrante, mais un appel à GitHub par carte ouverte et une route de plus à écrire chez `agent-os`

**Choix : A** (déjà acté, ADR-009 d'`agent-os`)

**Rationale :**
- La GitHub App existe et couvre les dépôts pilotés
- Le travail fait sur le poste avance les cartes au même titre que celui d'un run
