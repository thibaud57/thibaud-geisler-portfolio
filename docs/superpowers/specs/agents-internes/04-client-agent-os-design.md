---
feature: "Feature 4 : Agents internes"
subproject: "client-agent-os"
goal: "Donner à l'app un client typé de l'API interne d'agent-os et un relais SSE authentifié vers le navigateur."
status: "implemented"
complexity: "L"
tdd_scope: "full"
execution: "subagent-driven"
model: "opus"
effort: "high"
depends_on: []
date: "2026-11-27"
---

# Client de l'API interne d'agent-os

## Scope

Pose les variables d'accès à `agent-os`, une copie versionnée de son contrat OpenAPI dont se génèrent types et schémas Zod, un client serveur aux erreurs typées pour les routes des runs, des conversations et de la santé, un lecteur du flux SSE d'un run avec reprise, une route de relais sous session admin qui traduit ce flux vers le format d'événements du portfolio, et un faux `agent-os` pour les tests. Exclut tout écran et tout lecteur côté navigateur (`05-jobs-fil-de-run-design.md`), l'envoi de pièces jointes (`07-assistant-interne-design.md`, une fois la route livrée par `agent-os`), les routes du kanban de développement et des findings d'audit.

### État livré

À la fin de ce sub-project, on peut : lancer les tests d'intégration du client et du relais contre le faux `agent-os` et les voir verts ; en production, ouvrir le relais d'un run réel depuis une session admin et lire ses événements traduits au fil de l'eau, la même adresse étant refusée sans session (redirection du proxy sans cookie, 401 de la garde avec un cookie forgé).

## Dependencies

Aucune : ce sub-project est autoporté.

## Files touched

- **À modifier** : `src/env.ts` (`AGENT_OS_URL`, `AGENT_OS_SERVICE_TOKEN`), `.env.example`
- **À créer** : `src/server/agent-os/openapi.json` (copie du contrat d'`agent-os`)
- **À créer** : `openapi-ts.config.ts` (génération vers `src/generated/agent-os/`, ignoré par git comme le client Prisma)
- **À modifier** : `package.json` (dépendances, génération dans `postinstall`), `Justfile` (recette de rafraîchissement du contrat)
- **À créer** : `src/server/agent-os/client.ts`, `src/server/agent-os/errors.ts`, `src/server/agent-os/events.ts` (lecteur du flux)
- **À créer** : `src/server/agent-os/client.integration.test.ts`, `src/server/agent-os/events.integration.test.ts`, `src/server/agent-os/errors.test.ts`
- **À créer** : `src/lib/agent-os/run-events.ts` (format d'événements du portfolio, partagé avec le navigateur), `src/lib/agent-os/run-events.test.ts`
- **À créer** : `src/app/admin/(protected)/api/runs/[id]/events/route.ts`, `src/app/admin/(protected)/api/runs/[id]/events/route.integration.test.ts`
- **À créer** : `src/testing/agent-os.ts` (faux `agent-os`), `src/testing/agent-os-fixtures.ts` (runs et événements fictifs partagés par les tests)
- **À modifier** : `eslint.config.mjs` (`src/generated/` ignoré, comme le client Prisma), `.claude/skills/verify/SKILL.md` (flux du relais)
- **À modifier** : `compose.yaml` (réseau `dokploy-network` externe), `compose.override.yaml` (même réseau, non externe, pour le Docker local)
- **À modifier** : `Dockerfile` (copie du contrat et configuration de génération dans l'étape d'installation, que le `postinstall` lit)
- **À modifier** : `docs/PRODUCTION.md` (variables, rotation du jeton, réseau, compression du flux), `docs/ARCHITECTURE.md` (client et contrat, § Backend > Services Externes), `docs/VERSIONS.md` (dépendances)
- **À créer** : `docs/knowledges/hey-api-openapi-ts.md`

## Architecture approach

- **Contrat** ([ADR-019](../../../adrs/019-communication-inter-services.md), ADR-006 d'`agent-os`) : `agent-os` ne versionne pas son schéma, il le sert par `GET /openapi.json` sous jeton. Le portfolio en garde une copie dans le dépôt, produite puis rafraîchie par une recette `just` contre l'instance locale d'`agent-os` du poste, lancée et configurée, avec le jeton de service de l'environnement local ; si la génération refuse la description du flux (OpenAPI 3.2), la recette retire de la copie le contenu `text/event-stream` de la route du flux et le dit ; tout changement du contrat passe par une PR qui met à jour cette copie. La génération tourne au `postinstall`, sans réseau, comme celle de Prisma : le build Docker la rejoue depuis la copie
- **Génération** : `@hey-api/openapi-ts` et son plugin Zod produisent types et schémas des routes ; le client valide chaque réponse par ces schémas avant de la rendre (`.claude/rules/zod/validation.md`). Versions, prise en charge d'OpenAPI 3.1 et de Zod 4 vérifiées à l'implémentation par `docs/tech-researcher`, puis écrites dans `docs/VERSIONS.md` et la fiche de connaissance
- **Événements du flux** : la génération type la route du flux en `unknown` (OpenAPI 3.2, `itemSchema`) mais produit les schémas de chaque événement, déclarés à part dans le contrat. `src/server/agent-os/events.ts` les réunit en une union discriminée par `kind` (`status`, `text`, `question`, `approval`, `finding`, `tool`, `entity`), sans l'union générée. `failure_reason` y est lu en texte, par le même schéma que la lecture des runs du client, pour qu'une raison d'échec ajoutée par `agent-os` ne casse ni le flux ni la relecture du run. Un `kind` inconnu (l'événement `image` des pièces jointes à venir) est ignoré et journalisé, jamais une erreur
- **Variables** (`.claude/rules/nextjs/configuration.md`) : `AGENT_OS_URL` (URL du service sur le réseau Docker) et `AGENT_OS_SERVICE_TOKEN` (32 caractères au moins, le `SERVICE_TOKEN` d'`agent-os`), serveur seul, obligatoires, déclarées dans `src/env.ts` et documentées dans `docs/PRODUCTION.md`
- **Client** (`src/server/agent-os/client.ts`, `server-only`) : une fonction par route utile, chacune en `Authorization: Bearer`, avec un délai par appel, rendant un `DomainResult` (`src/server/result.ts`) :
  - runs : créer (`request`, clé d'idempotence), lire, lister, arrêter, répondre à une question, décider d'un accord, relancer, envoyer un message
  - conversations : ouvrir, envoyer un message
  - santé
- **Erreurs** (`src/server/agent-os/errors.ts`), union discriminée que les écrans traduisent, lue par un schéma Zod écrit ici (le schéma généré refuserait un code inconnu) :
  - refus du service : statut et code (`ErrorOut`) ; un code absent de la copie du contrat vaut « inconnu » sans casser, `agent-os` élargissant ses codes par PR
  - quota (429) : fenêtre et heure de reprise
  - requête invalide (422 et son détail)
  - service injoignable ou délai dépassé
  - réponse illisible (schéma non respecté)
- **Lecteur du flux** (`src/server/agent-os/events.ts`) : ouvre `GET /runs/{id}/events` avec `Last-Event-ID` facultatif, découpe le flux en événements (`eventsource-parser`, version vérifiée à l'implémentation), ignore les commentaires de maintien, rend un itérable asynchrone d'événements validés avec leur identifiant, s'arrête quand `agent-os` ferme le flux (il le fait après un statut final) ou sur le signal d'abandon
- **Format du portfolio** ([ADR-027](../../../adrs/027-composants-chat.md), `src/lib/agent-os/run-events.ts`) : union Zod partagée avec le navigateur, en camelCase : `status` (statut, raison d'échec), `text`, `question` (questions, options, choix multiple), `approval` (identifiant, outil, arguments en texte comme le contrat les donne, raison, chemin bloqué), `tool` (identifiant d'appel, nom, phase, erreur), `entity` (entité, identifiant, action), chacun daté, plus `end`, qui dit au navigateur de ne plus reprendre. Les findings, réservés aux audits de développement, ne passent pas
- **Relais** (`/admin/api/runs/[id]/events`, `.claude/rules/nextjs/api-routes.md`) :
  - `getCurrentUser()` en tête, `connection()` pour rester dynamique ; sans cookie, le proxy redirige déjà vers la connexion, comme pour les autres routes de `/admin/api`
  - reprise : `Last-Event-ID` du navigateur transmis à `agent-os`, l'identifiant de chaque événement repris tel quel
  - chaque événement traduit puis écrit en `event`, `data`, `id` ; le relais écrit son propre commentaire de maintien toutes les 15 secondes, le lecteur ignorant ceux d'`agent-os`
  - fin du flux amont : le relais relit le run ; hors des statuts actifs du contrat (`queued`, `running`, `waiting`), il écrit `end` puis ferme ; sinon il ferme sans `end` et le navigateur reprend par `Last-Event-ID` (redémarrage d'`agent-os`, retry qui rouvre un run)
  - l'abandon du navigateur (`request.signal`) coupe l'appel amont
  - avant le flux : run inconnu en 404, service injoignable ou jeton refusé en 502, journalisé en `error` sans le jeton
  - en-têtes `Cache-Control: no-cache` et `X-Accel-Buffering: no`
- **Journal** (`.claude/rules/pino/usage.md`) : `logger.child({ route })` dans le relais, événements préfixés `agent_os:`, jamais le jeton, le texte d'un message ou les arguments d'un outil
- **Faux `agent-os`** (`src/testing/agent-os.ts`) : serveur HTTP en mémoire sur un port libre, qui vérifie le jeton, sert les routes du client avec des réponses programmées par test et un flux d'événements scripté (maintien, reprise, fermeture au statut final)
- **Réseau** (`.claude/rules/docker-compose/compose.md`, `docs/knowledges/dokploy.md`) : le service du portfolio garde le réseau `default` et rejoint `dokploy-network` en réseau externe, la validation locale n'en dépendant pas ; le nom d'hôte du service `api` d'`agent-os` sur ce réseau se relève au déploiement et s'écrit dans l'URL
- **Compression** : le middleware de compression de Traefik compresse aussi un flux par défaut et le livrerait par paquets ; `text/event-stream` s'ajoute à ses types exclus, réglage du VPS documenté dans `docs/PRODUCTION.md`
- **Rules** : `.claude/rules/nextjs/api-routes.md`, `.claude/rules/nextjs/configuration.md`, `.claude/rules/nextjs/server-client-components.md`, `.claude/rules/zod/schemas.md`, `.claude/rules/zod/validation.md`, `.claude/rules/typescript/conventions.md`, `.claude/rules/pino/logger.md`, `.claude/rules/pino/usage.md`, `.claude/rules/vitest/setup.md`, `.claude/rules/vitest/mocks-assertions.md`, `.claude/rules/docker-compose/compose.md`, `.claude/rules/sentry/instrumentation.md`

## Acceptance criteria

### Scénario 1 : lancement d'un job
**GIVEN** le faux `agent-os` qui accepte un job `enrich_company`
**WHEN** le client crée le run avec une clé d'idempotence
**THEN** il rend le run validé, statut `queued`
**AND** la même clé rejouée rend le même run sans en créer un second

### Scénario 2 : erreurs typées
**GIVEN** le faux `agent-os` qui répond tour à tour 404 `run_not_found`, 409 avec un code absent de la copie du contrat, 429 avec fenêtre et heure de reprise, puis plus rien
**WHEN** le client lit un run
**THEN** il rend un refus `run_not_found`, un refus au code inconnu, un quota avec son heure de reprise, puis un service injoignable
**AND** aucune de ces réponses ne lève d'exception

### Scénario 3 : flux repris
**GIVEN** un run dont le faux `agent-os` a émis cinq événements
**WHEN** le lecteur reprend avec `Last-Event-ID: 3`
**THEN** il rend les événements 4 et 5, puis s'arrête au statut final
**AND** un commentaire de maintien et un événement de type inconnu ne rendent rien

### Scénario 4 : relais sous session
**GIVEN** un run en cours
**WHEN** un admin connecté ouvre `/admin/api/runs/<id>/events`
**THEN** il reçoit les événements traduits au format du portfolio, chacun avec son identifiant, puis `end` une fois le run terminé
**AND** avec un cookie forgé, la garde répond 401 sans jamais appeler `agent-os`

### Scénario 5 : onglet fermé
**GIVEN** un relais ouvert
**WHEN** le navigateur ferme la connexion
**THEN** l'appel au flux d'`agent-os` est coupé

### Scénario 6 : run réel en production
**GIVEN** l'app déployée avec ses deux variables et `agent-os` joignable sur le réseau Docker
**WHEN** le propriétaire ouvre le relais d'un run lancé par `agent-os`
**THEN** les événements arrivent au fil de l'eau, sans paquet retenu par la compression

## Tests à écrire

### Unit
- `src/lib/agent-os/run-events.test.ts` :
  - traduction de chaque type d'événement d'`agent-os` vers le format du portfolio
  - un finding et un type inconnu ne donnent aucun événement
- `src/server/agent-os/errors.test.ts` :
  - refus à code connu, à code inconnu, quota avec heure de reprise, 422 et son détail, corps illisible

### Integration
- `src/server/agent-os/client.integration.test.ts` :
  - jeton envoyé ; jeton refusé rendu en refus `unauthorized`
  - création d'un run puis rejeu de la clé ; lecture, arrêt (`interrupted`, `already_finished`), réponse à une question, décision d'un accord
  - ouverture d'une conversation et message suivant
  - réponse hors schéma rendue illisible ; délai dépassé rendu injoignable
- `src/server/agent-os/events.integration.test.ts` :
  - historique complet sans `Last-Event-ID`, reprise après l'identifiant donné, arrêt au statut final
  - maintien et type inconnu ignorés ; abandon par signal
- `src/app/admin/(protected)/api/runs/[id]/events/route.integration.test.ts` :
  - 401 quand la garde refuse la session, aucun appel amont
  - fin du flux amont : `end` pour un run terminé, fermeture sans `end` pour un run encore actif
  - événements traduits avec leur identifiant ; `Last-Event-ID` transmis
  - run inconnu en 404, service injoignable en 502
  - abandon du navigateur qui coupe l'appel amont

## Edge cases

- **Run qui attend une réponse** : le flux reste ouvert pendant l'attente, seul un statut final le ferme
- **Flux coupé sans statut final** (redémarrage d'`agent-os`) : le relais se ferme, le navigateur reprend par `Last-Event-ID`
- **Identifiant d'événement** : entier jusqu'à 2^63, gardé en chaîne de bout en bout
- **Contrat élargi par `agent-os`** : un champ inconnu d'une réponse est ignoré par le schéma, un code ou un type d'événement inconnu ne casse rien

## Architectural decisions

### Décision : source des types du client

**Options envisagées :**
- **A. Copie versionnée du contrat, types et schémas Zod générés** : génération hors réseau, validation des réponses sans schéma écrit à la main
- **B. Génération contre `agent-os` lancé** : aucune copie, mais un build qui dépend du service et de son jeton
- **C. Schémas Zod écrits à la main** : aucun outil, au prix d'une seconde source du contrat qui diverge

**Choix : A**

**Rationale :**
- L'ADR-019 veut un client dérivé du contrat, la copie en garde la trace dans chaque PR
- Le build Docker et la CI génèrent sans joindre `agent-os`

### Décision : format des événements envoyés au navigateur

**Options envisagées :**
- **A. Format propre au portfolio**, traduit par le relais
- **B. Événements d'`agent-os` relayés tels quels**

**Choix : A**

**Rationale :**
- L'ADR-027 l'a acté : les écrans ne dépendent que du portfolio, un changement d'`agent-os` se corrige dans le relais
- Les findings et les types à venir restent côté serveur jusqu'à ce qu'un écran les lise
