---
title: "Hey API openapi-ts : génération de types et de schémas Zod"
version: "0.99.0"
description: "Référence technique pour @hey-api/openapi-ts 0.99 : configuration types + Zod seuls, fichiers produits, rafraîchissement du contrat agent-os et génération dans l'image Docker."
date: "2026-11-29"
keywords: ["openapi-ts", "hey-api", "openapi", "zod", "codegen", "agent-os", "eventsource-parser"]
scope: ["docs"]
technologies: ["TypeScript", "Zod", "pnpm", "Docker", "Next.js"]
---

# Description

`@hey-api/openapi-ts` génère du code TypeScript depuis une description OpenAPI. Le projet n'en tire que les types et les schémas Zod du contrat d'`agent-os` : les appels HTTP restent écrits à la main dans `src/server/agent-os/client.ts`, pour garder la main sur l'authentification, les erreurs typées et le flux SSE (découpé par `eventsource-parser`, `EventSourceParserStream` importé de `eventsource-parser/stream`). Encore en 0.x : les breaking changes tombent en mineure, la version est épinglée sans `^`.

---

# Concepts Clés

## Configuration (`openapi-ts.config.ts`)

### Description

Un tableau `plugins` explicite remplace les plugins par défaut (types + SDK). Avec `["@hey-api/typescript", "zod"]`, ni `sdk.gen.ts`, ni `client.gen.ts`, ni dossiers `client/` ou `core/` ne sont produits (vérifié le 2026-11-29 sur 0.99.0).

### Exemple

```ts
import { defineConfig } from "@hey-api/openapi-ts"

export default defineConfig({
  input: "src/server/agent-os/openapi.json",
  output: { path: "src/generated/agent-os" },
  plugins: ["@hey-api/typescript", "zod"],
})
```

### Points Importants

- **Sans fichier de configuration, `openapi-ts` plante** (`Cannot read properties of undefined (reading 'importFileExtension')`, constaté le 2026-11-29) : le binaire doit toujours voir `openapi-ts.config.ts` et l'entrée
- Le plugin `zod` suit le `zod` installé (Zod 4 ici) et importe `import * as z from 'zod'`
- Le fichier `index.ts` produit en plus réexporte les types : les consommateurs importent `types.gen` et `zod.gen` directement

---

## Fichiers produits et noms

### Description

Sortie dans `src/generated/agent-os/`, ignorée par git comme le client Prisma (`/src/generated/` dans `.gitignore`, `.prettierignore` et `.dockerignore`, `src/generated/**` dans les ignores ESLint).

### Exemple

```ts
import type { RunOut, RunStatus } from "@/generated/agent-os/types.gen"
import { zRunOut, zRunPage } from "@/generated/agent-os/zod.gen"

const run: RunOut = zRunOut.parse(payload)
```

### Points Importants

- `types.gen.ts` : un type par schéma OpenAPI (`RunOut`, `RunCreate`, `RunPage`, `StopOut`, `AnswerIn`, `DecisionIn`, `FollowUpIn`, `MessageIn`, `ConversationRunOut`, `RunStatus`, `ErrorCode`, `RunEventOut`, etc.), plus un `…Data` / `…Responses` / `…Errors` par opération
- `zod.gen.ts` : un schéma `z<NomDuSchéma>` par schéma (`zRunOut`, `zRunPage`, `zStopOut`, `zConversationRunOut`, `zRunStatus`, `zErrorCode`, `zRunEventOut`, etc.). Un schéma qui diffère en lecture et en écriture reçoit un suffixe `Writable` (`zGithubTokenOutWritable`)
- Le flux `GET /runs/{run_id}/events` sort en `unknown` : OpenAPI 3.1 ne décrit pas les évènements d'un `text/event-stream`, le contrat porte `itemSchema` (3.2) qu'openapi-ts ignore (issue hey-api #4332, doublon de #2921, relevé le 2026-11-29). Le type des évènements se prend dans `RunEventOut` / `zRunEventOut`
- Le contrat d'`agent-os` est servi en OpenAPI 3.1.0 : la génération l'accepte tel quel, `itemSchema` compris, aucun filtre à poser sur la copie (relevé le 2026-11-29)

---

## Rafraîchir le contrat

### Description

Le contrat est versionné dans `src/server/agent-os/openapi.json`, copié depuis l'`agent-os` local lancé (prérequis : `AGENT_OS_URL` et `AGENT_OS_SERVICE_TOKEN` dans l'environnement local). La recette fait la copie, puis régénère.

### Exemple

```bash
just agent-os-contract   # curl authentifié, réindentation par Prettier, puis pnpm generate:agent-os
pnpm generate:agent-os   # régénère sans refetch (ce que fait aussi le postinstall)
```

### Points Importants

- La copie passe par `prettier --stdin-filepath` : sans cela, `pnpm format:check` rejette le fichier (Prettier réécrit les tableaux courts sur une ligne)
- Écriture dans un `.tmp` puis `mv` : un `curl` en échec ne tronque pas la copie versionnée
- Un diff de `openapi.json` est la trace d'un changement de contrat côté `agent-os` : le relire avant de committer
- Jamais d'édition à la main de la copie : elle vient d'un `agent-os` réel ou de rien

---

## Génération à l'install et dans l'image Docker

### Description

`postinstall` vaut `prisma generate && openapi-ts` : un `pnpm install` produit les deux dossiers de `src/generated/`.

### Exemple

```dockerfile
# stage deps : la config et la copie du contrat précèdent l'install, comme prisma.config.ts
COPY openapi-ts.config.ts ./
COPY src/server/agent-os/openapi.json ./src/server/agent-os/openapi.json
RUN pnpm install --frozen-lockfile
```

### Points Importants

- Stage `deps` : génère, le stage `builder` ramène `src/generated/` par `COPY --from=deps`
- **Stage `deploy-prisma` : `pnpm deploy --legacy --prod` rejoue le `postinstall` du projet** (constaté le 2026-11-29 : build en échec sans les deux `COPY`). Le stage copie donc aussi `openapi-ts.config.ts` et le contrat ; la génération y est inutile mais inoffensive, rien n'en est repris
- `@hey-api/openapi-ts` est une devDependency : elle n'existe pas dans `/prod/node_modules`, l'image `runner` ne la porte pas
- Toute nouvelle dépendance de génération doit être copiée dans `deps` ET `deploy-prisma`

---

# Bonnes Pratiques

## ✅ Recommandations

- Épingler la version exacte (`-D -E`) et lire le changelog à chaque mineure : le 0.x casse en mineure
- Valider les réponses d'`agent-os` par les `z*` générés à la frontière du client, jamais par un type écrit à la main
- Dériver les types du domaine des types générés (`Pick`, `Extract` sur `RunStatus` / `ErrorCode`) plutôt que de les redéclarer
- Après un rafraîchissement du contrat, lancer `pnpm typecheck` : un champ renommé casse le typage

## ❌ Anti-Patterns

- Ajouter le plugin `@hey-api/sdk` ou un `@hey-api/client-*` : les appels HTTP sont ceux de `client.ts`
- Committer `src/generated/agent-os/` : le postinstall le reproduit
- Écrire ou corriger `openapi.json` à la main
- Lancer `openapi-ts` sans `openapi-ts.config.ts` (plantage, cf. Configuration)

---

# 🔗 Ressources

## Documentation Officielle

- [Hey API : configuration d'openapi-ts](https://heyapi.dev/docs/openapi/typescript/configuration)
- [eventsource-parser : dépôt](https://github.com/rexxars/eventsource-parser)

## Ressources Complémentaires

- [hey-api/openapi-ts #4332 : `itemSchema` ignoré, réponse SSE en `unknown`](https://github.com/hey-api/openapi-ts/issues/4332)
- [hey-api/openapi-ts #2921 : réponses `text/event-stream`](https://github.com/hey-api/openapi-ts/issues/2921)
