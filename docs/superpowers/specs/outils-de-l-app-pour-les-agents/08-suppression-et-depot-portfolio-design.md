---
feature: "Feature 3 : Outils de l'app pour les agents"
subproject: "suppression-et-depot-portfolio"
goal: "Donner aux agents un outil de suppression et un outil de dépôt de fichier génériques par domaine, gardés par une proposition qui nomme la fiche, et les ouvrir sur le domaine portfolio."
status: "implemented"
complexity: "XL"
tdd_scope: "full"
execution: "subagent-driven"
model: "fable"
effort: "high"
depends_on: []
date: "2026-12-11"
---

# Suppression et dépôt de fichiers par les agents, domaine portfolio

## Scope

Couvre le socle générique `<domaine>_delete` (nom de la fiche vérifié, résumé et cascade rendus) et `<domaine>_upload` (ticket à usage unique, route `PUT /api/mcp/uploads/<ticket>`, contrôle du fichier, rattachement à la fiche), leur ouverture au domaine portfolio (projets, tags, CV, branding, images de projet), la revalidation des assets à clé fixe, l'écrasement réservé à ces clés dans l'admin, et la garde des écritures du dépôt des skills freelance (suppression et dépôt compris). Exclut le CRM (`09-suppression-et-depot-crm`), les missions (leurs specs 07 et 08) et tout dépôt de fichier depuis une URL distante.

### État livré

À la fin de ce sub-project, on peut, depuis Claude Code sur le poste dans le dépôt des skills : supprimer un tag inutilisé et un projet archivé après une Proposition qui les nomme (bloqué sans elle, refusé pour un projet publié), remplacer le CV FR par `curl` sur l'adresse rendue par `portfolio_upload`, puis constater qu'un navigateur qui avait l'ancien CV reçoit le nouveau.

## Dependencies

Aucune : ce sub-project est autoporté.

## Files touched

Portfolio, socle MCP :

- **À modifier** : `src/server/mcp/entity-definition.ts` (suppression optionnelle par entité : libellé de la fiche, fonction de suppression, `ToolDocs.delete`)
- **À modifier** : `src/server/mcp/domain-tools.ts` (`DomainToolTexts.delete` et `upload`, enregistrement de `_delete` si une entité du domaine se supprime, de `_upload` si le domaine déclare des cibles de dépôt)
- **À modifier** : `src/server/mcp/results.ts` (`writeTexts` étendu à `delete`, garde du libellé avant suppression)
- **À modifier** : `src/server/mcp/server.ts` (instructions du serveur : suppression et dépôt)
- **À créer** : `src/server/mcp/delete-input.ts` (schéma `{ entity, id, label }` d'une entité)
- **À créer** : `src/server/mcp/portfolio/uploads.ts` (cibles de dépôt du portfolio)
- **À créer** : `src/server/mcp/upload/tickets.integration.test.ts`
- **À créer** : `src/server/mcp/upload/tickets.ts` (émission, consommation atomique et purge des tickets)
- **À créer** : `src/server/mcp/upload/targets.ts` (contrat d'une cible de dépôt)
- **À créer** : `src/server/mcp/upload/registry.ts` (cibles par domaine, source unique de l'outil et de la route)
- **À créer** : `src/server/mcp/upload/file-check.ts` (type réel du fichier : `sharp` pour les images, en-tête `%PDF-` pour le PDF)
- **À créer** : `src/server/mcp/upload/upload-tool.ts` (outil `<domaine>_upload`)
- **À créer** : `src/app/api/mcp/uploads/[ticket]/route.ts` (PUT du fichier, refus de tout autre verbe)
- **À modifier** : `prisma/schema.prisma` (modèle `McpUploadTicket`, schema `public`)
- **À créer** : `prisma/migrations/<horodatage>_mcp_upload_tickets/migration.sql` (via `just db-migrate mcp_upload_tickets`)
- **À modifier** : `src/testing/test-tables.ts` (table des tickets dans la remise à zéro des tests)

Portfolio, domaine et assets :

- **À modifier** : `src/server/mcp/portfolio/domain.ts` (textes, cibles de dépôt du domaine)
- **À modifier** : `src/server/mcp/portfolio/entities/project.ts` (suppression d'un projet `DRAFT` ou `ARCHIVED`, libellé `titleFr`, description de `coverFilename` qui renvoie à `portfolio_upload`)
- **À modifier** : `src/server/mcp/portfolio/entities/tag.ts` (suppression d'un tag porté par aucun projet, libellé `nameFr`)
- **À modifier** : `src/server/mcp/portfolio/tools-list.snapshot.json` (deux outils de plus)
- **À modifier** : `src/server/portfolio/projects.ts` (`deleteProject` et `setProjectCover` en fonctions de domaine, renumérotation, fichiers orphelins)
- **À modifier** : `src/server/portfolio/tags.ts` (`deleteTag` et sa renumérotation par catégorie, sortis de l'action)
- **À modifier** : `src/server/actions/projects.ts`, `src/server/actions/tags.ts` (adaptateurs vers le domaine)
- **À créer** : `src/server/assets/buckets.ts` (`resolveBucket`, sorti de l'action d'upload)
- **À créer** : `src/server/assets/orphans.ts` (suppression R2 d'une clé que plus aucune fiche ne référence, après le commit)
- **À modifier** : `src/server/actions/assets.ts` (écrasement refusé hors clés fixes, `resolveBucket` importé)
- **À modifier** : `src/server/actions/assets.types.ts` (code `file_exists`)
- **À modifier** : `src/components/features/admin/assets/AssetUploadDialog.tsx` (confirmation d'écrasement réservée aux clés fixes, message `file_exists`)
- **À modifier** : `src/lib/assets.ts` (`FIXED_ASSETS` : clés fixes nommées, source unique du site et de l'outil)
- **À modifier** : `src/components/layout/BrandLogo.tsx`, `src/components/layout/BrandMark.tsx`, `src/components/features/public/about/AboutHero.tsx`, `src/app/[locale]/(public)/a-propos/page.tsx`, `src/app/[locale]/(public)/page.tsx` (clés lues dans `FIXED_ASSETS`)
- **À modifier** : `src/server/assets/serve-asset.ts` (`ETag` et réponse `304` sur `If-None-Match`)
- **À modifier** : `src/app/api/assets/[...path]/route.ts` (revalidation des clés fixes, cache d'un an ailleurs)

Portfolio, tests :

- **À modifier** : `src/server/mcp/portfolio/tools.integration.test.ts`
- **À créer** : `src/app/api/mcp/uploads/[ticket]/route.integration.test.ts`
- **À créer** : `src/server/mcp/upload/file-check.test.ts`
- **À modifier** : `src/server/portfolio/projects.integration.test.ts`, `src/server/portfolio/tags.integration.test.ts`
- **À modifier** : `src/server/actions/projects.test.ts`, `src/server/actions/tags.test.ts`, `src/server/actions/assets.test.ts`
- **À modifier** : `src/app/api/assets/[...path]/route.test.ts` (verrou du cache d'un an remplacé par la règle des deux familles de clés)

Portfolio, docs et recette :

- **À modifier** : `docs/PRODUCTION.md` (route de dépôt, rate limit, taille, événements de log, smoke test MCP, rappel de la suppression définitive dans R2)
- **À modifier** : `docs/ARCHITECTURE.md` (Protection API : route de dépôt ; Files / Assets Storage : tickets, revalidation des clés fixes)
- **À modifier** : `.claude/rules/nextjs/assets.md` (cache par famille de clé, écrasement réservé aux clés fixes)
- **À modifier** : `.claude/skills/verify/SKILL.md` (flux suppression et dépôt par MCP)

Dépôt des skills freelance (branche `feat/mcp-delete` créée dans le checkout depuis `main`, les modifications non commitées du propriétaire suivant dans le working tree sans être stagées, PR vers `main` limitée aux fichiers ci-dessous) :

- **À modifier** : `.claude/hooks/app-write-guard.py` (outil de l'app reconnu à son nom, lectures laissées passer, nom et identifiant exigés dans la proposition d'une suppression)
- **À modifier** : `.claude/settings.json` (matcher `mcp__.*`)
- **À créer** : `tests/hooks/test_app_write_guard.py`
- **À modifier** : `.claude/skills/crm-doc/SKILL.md` (§ Proposition d'écriture : ligne de suppression et ligne de dépôt ; procédure de dépôt), via `Skill[skill-creator]`

## Architecture approach

- **Suppression générique** : une entité qui se supprime fournit son libellé (celui que rend `<domaine>_search`) et sa fonction de domaine ; une entité qui ne fournit rien n'entre pas dans l'enum `entity` de `_delete`, et un domaine sans entité supprimable ne reçoit pas l'outil. Entrée `{ entity, id, label }` à racine plate, l'identifiant parsé par l'entité (`.claude/rules/modelcontextprotocol-server/input-schema.md`). Le socle relit la fiche, compare `label` au libellé tel quel après `trim` et refuse sans rien supprimer sur un écart, en rendant le libellé attendu ; puis appelle la fonction de domaine (`DomainResult`, codes d'erreur traités par `switch` exhaustif et `assertNever`) ; rend `{ deleted: { entity, id, label }, cascade }` (`.claude/rules/modelcontextprotocol-server/tool-results.md`, ADR-025)
- **Logique commune** : la suppression d'un projet et celle d'un tag sortent des Server Actions vers `src/server/portfolio/` ; l'action admin devient un adaptateur (`.claude/rules/nextjs/server-actions.md`, `.claude/rules/nextjs/tests.md`). Les gardes de structure (tag porté par un projet) vivent dans le domaine et valent pour l'admin ; les refus propres aux agents (projet `PUBLISHED`) vivent dans l'entité MCP, l'admin gardant la suppression de tout projet
- **Invalidation** : la fonction de domaine prend l'invalidateur en paramètre, `updateTag` côté action, `revalidateTagMax` côté outil et route de dépôt (`.claude/rules/nextjs/rendering-caching.md`)
- **Fichiers d'une fiche supprimée** : après le commit, chaque clé que la fiche référençait (couverture, clés citées dans l'étude de cas FR et EN) et que plus aucune fiche ne référence est supprimée de R2 ; un échec R2 se logge en `warn` et laisse un orphelin, la suppression en base n'étant pas défaite. Vaut pour l'admin comme pour l'outil. La définition des références reste `PROJECT_ASSET_REFERENCES` et `COMPANY_LOGO_FIELD` (`src/server/queries/assets.ts`)
- **Dépôt, première étape** : `<domaine>_upload` reçoit la cible et le fichier annoncé (`contentType` parmi `image/png`, `image/jpeg`, `image/webp`, `application/pdf` ; `size` en octets, 8 Mio au plus, `MAX_ASSET_BYTES`), vérifie que la cible existe et accepte ce type, puis crée un ticket et rend `{ uploadUrl, expiresAt, maxBytes, command }`, `command` étant la ligne `curl` prête à lancer sur le chemin local du fichier. L'adresse se construit sur `NEXT_PUBLIC_SITE_URL`
- **Ticket** : jeton de 32 octets aléatoires en base64url dans l'adresse, seul son SHA-256 stocké dans `McpUploadTicket` (domaine, cible, type annoncé, taille maximale, identifiant de la clé d'API émettrice, expiration à 10 minutes, date d'usage). Consommation atomique par une écriture conditionnelle (non utilisé, non expiré) au premier PUT, qu'il réussisse ou non ; tickets expirés purgés à chaque émission. Jamais loggé (`.claude/rules/pino/usage.md`), comme une clé d'API (`.claude/rules/better-auth/api-key.md`)
- **Dépôt, seconde étape** : la route `PUT /api/mcp/uploads/[ticket]`, déjà hors du matcher du proxy (`/api`), valide l'origine (`originValidationResponse`), limite par IP (30 requêtes par minute, `rateLimiter`), exige un `Content-Length` (411 sans lui, 413 au-delà de `MAX_ASSET_BYTES`), ces refus laissant le ticket intact ; puis consomme le ticket (404 inconnu, expiré ou déjà utilisé, avec la consigne de rappeler l'outil) et, ticket consommé, refuse 413 au-delà du maximum du ticket, lit le corps en flux plafonné (400 si les octets reçus diffèrent du `Content-Length`), contrôle le type réel (415 sur un écart avec le type annoncé ou l'extension de la cible), puis écrit dans R2 et rattache (422 si la cible refuse le fichier). Chaque ligne de log porte le `keyId` de la clé émettrice, rendu par le ticket. Le type annoncé par l'en-tête HTTP est ignoré : seul le contenu fait foi (`.claude/rules/nextjs/api-routes.md`, `.claude/rules/modelcontextprotocol-server/http-handler.md`)
- **Cibles du portfolio** :
  - `{ entity: "project", id, slot: "cover" }` : clé `projets/{client,personal}/<slug>/cover-<sha256 12>.<ext>`, `coverFilename` mis à jour, ancienne couverture supprimée si orpheline ; un projet publié change en ligne aussitôt
  - `{ entity: "project", id, slot: "image", name }` : clé `projets/{client,personal}/<slug>/<name normalisé>-<sha256 12>.<ext>`, aucune colonne écrite ; la réponse rend le chemin `buildAssetUrl(key)` à citer dans l'étude de cas par `portfolio_update`
  - `{ file }` parmi les clés nommées de `FIXED_ASSETS` (`cv-fr`, `cv-en`, `portrait`, `logo-light`, `logo-dark`, `favicon-light`, `favicon-dark`) : objet remplacé sur sa clé fixe, type imposé par son extension
  - Entrée à racine plate, `entity`/`id`/`slot` et `file` exclusifs, refus nommé par le schéma de l'outil (`.claude/rules/modelcontextprotocol-server/input-schema.md`). SVG refusé pour un agent (script embarqué)
- **Noms tirés du contenu** : une couverture ou une image prend le hash de son contenu dans son nom, comme les logos d'entreprise : le cache d'un an reste juste, et un même fichier redéposé retombe sur la même clé
- **Cache des assets publics** : les clés fixes (`isHardcodedAssetKey` : `branding/`, `documents/cv/`) sont servies avec `Cache-Control: no-cache` et l'`ETag` de R2, `If-None-Match` donnant `304` ; toutes les autres gardent `public, max-age=31536000, immutable` (`.claude/rules/nextjs/assets.md`, ADR-011)
- **Écrasement dans l'admin** : `uploadAsset` vérifie l'existence de la clé (`HeadObject`) et refuse `file_exists` hors clés fixes ; le dialogue ne propose « Écraser » que pour une clé fixe
- **Deux notions distinctes** : « clé fixe » désigne tout fichier des dossiers `branding/` et `documents/cv/` (`isHardcodedAssetKey`, déjà le prédicat de `deleteAsset`), pour le cache et l'écrasement dans l'admin ; `FIXED_ASSETS` ne nomme que les sept fichiers que le code du site cite, seules cibles `{ file }` d'un agent
- **Garde du dépôt des skills** : matcher `mcp__.*` ; le script reconnaît un outil de l'app à son nom `mcp__<domaine>__<domaine>_<verbe>` et sort aussitôt sur tout autre outil MCP ou sur `search`, `fetch` et `query`. Toute autre écriture exige la dernière Proposition répondue `Accepter` depuis le dernier message tapé (logique actuelle, exception du dépôt d'un `sourcing-candidate` gardée) ; une suppression exige en plus que le texte de cette question contienne le `label` et l'`id` de l'appel. Le message de blocage donne la forme attendue : `- <Entité> : supprimer « <label> » (<id>)`
- **Contrat de la Proposition** (`crm-doc` § Proposition d'écriture, ADR-027 pour le rendu en carte) : une ligne par suppression au format ci-dessus, une ligne par dépôt (`- <Entité> : <emplacement> depuis <nom du fichier local>`) ; procédure de dépôt : appeler `_upload` après Accepter, lancer la commande rendue, rapporter la réponse JSON du PUT
- **Base** : modèle et migration selon `.claude/rules/prisma/data-modeling.md` et `.claude/rules/prisma/schema-migrations.md` ; consommation du ticket sans verrou explicite, l'écriture conditionnelle suffisant (`.claude/rules/prisma/locking.md`)
- **Types et schémas** : `.claude/rules/typescript/conventions.md`, `.claude/rules/zod/schemas.md`, `.claude/rules/zod/validation.md` ; tests selon `.claude/rules/vitest/setup.md` et `.claude/rules/modelcontextprotocol-server/tests.md` (client MCP réel sur le handler)

## Acceptance criteria

### Scénario 1 : supprimer un tag inutilisé
**GIVEN** un tag « Rust » porté par aucun projet
**WHEN** l'agent appelle `portfolio_delete { entity: "tag", id, label: "Rust" }`
**THEN** le tag est supprimé, les tags de sa catégorie sont renumérotés sans trou
**AND** la réponse rend `{ deleted: { entity: "tag", id, label: "Rust" }, cascade: [] }` et les caches `tags` et `projects` sont invalidés

### Scénario 2 : refuser un tag porté
**GIVEN** un tag porté par deux projets, dont un archivé
**WHEN** l'agent demande sa suppression
**THEN** rien n'est supprimé
**AND** le message liste les deux projets (titre, statut) et dit de les détacher par `portfolio_update` avant de réessayer

### Scénario 3 : refuser un projet publié
**GIVEN** un projet `PUBLISHED`
**WHEN** l'agent demande sa suppression
**THEN** rien n'est supprimé et le message dit de l'archiver d'abord par `portfolio_update`
**AND** l'admin, lui, supprime toujours ce projet

### Scénario 4 : supprimer un projet archivé et ses fichiers
**GIVEN** un projet `ARCHIVED` dont la couverture et une image citée dans l'étude de cas ne sont référencées par aucune autre fiche, et une seconde image citée aussi par un autre projet
**WHEN** l'agent le supprime avec son libellé exact
**THEN** le projet est supprimé, les projets suivants sont renumérotés
**AND** la couverture et la première image sont supprimées de R2, la seconde reste
**AND** la cascade rendue nomme les deux fichiers supprimés

### Scénario 5 : libellé qui ne correspond pas
**GIVEN** un tag « Rust »
**WHEN** l'agent appelle `portfolio_delete` avec `label: "Go"`
**THEN** rien n'est supprimé
**AND** le message rend le libellé de la fiche et demande de vérifier l'identifiant

### Scénario 6 : remplacer le CV FR
**GIVEN** une clé d'API du domaine portfolio
**WHEN** l'agent appelle `portfolio_upload { file: "cv-fr", contentType: "application/pdf", size }` puis lance la commande rendue sur un PDF de 2 Mo
**THEN** `documents/cv/<nom fixe du CV FR>` est remplacé et le PUT répond `200` avec la clé
**AND** un second PUT sur la même adresse répond `404`

### Scénario 7 : couverture déposée
**GIVEN** un projet avec une couverture que lui seul référence
**WHEN** l'agent dépose une image JPEG sur `{ entity: "project", id, slot: "cover" }`
**THEN** une clé `cover-<hash>.jpg` est écrite dans le dossier du projet et `coverFilename` pointe sur elle
**AND** l'ancienne couverture est supprimée de R2 et le cache `projects` invalidé

### Scénario 8 : fichier refusé
**GIVEN** un ticket émis pour `application/pdf` et 2 Mo
**WHEN** le PUT envoie un PNG, ou 3 Mo, ou un corps coupé avant son `Content-Length`, ou aucun `Content-Length`, ou 9 Mo annoncés, ou arrive après 10 minutes
**THEN** la route répond respectivement `415`, `413`, `400`, `411`, `413` et `404`
**AND** aucun objet R2 ni aucune colonne de fiche n'est écrit ; le ticket reste utilisable après `411` et le `413` de 9 Mo, il est consommé dans les autres cas

### Scénario 9 : revalidation du CV
**GIVEN** un navigateur qui a téléchargé le CV FR et garde son `ETag`
**WHEN** il le redemande avant puis après un remplacement
**THEN** il reçoit `304` avant, puis `200` avec le nouveau fichier après
**AND** une image de projet reste servie avec `public, max-age=31536000, immutable`

### Scénario 10 : écrasement dans l'admin
**GIVEN** une image existante dans le dossier d'un projet
**WHEN** le propriétaire dépose un fichier du même nom depuis l'écran Assets
**THEN** le dépôt est refusé avec le message `file_exists`
**AND** le même geste sur le CV FR propose « Écraser » et remplace le fichier

### Scénario 11 : garde de la suppression
**GIVEN** une session Claude Code dans le dépôt des skills
**WHEN** l'agent appelle `mcp__portfolio__portfolio_delete` sans proposition, puis après une Proposition acceptée qui omet l'identifiant, puis après une Proposition acceptée contenant `- Tag : supprimer « Rust » (<id>)`
**THEN** les deux premiers appels sont bloqués (code 2, message qui donne la forme attendue), le troisième passe
**AND** `portfolio_search` et tout outil MCP étranger à l'app passent sans proposition

## Tests à écrire

### Unit
- `src/server/mcp/upload/file-check.test.ts` :
  - un PNG, un JPEG et un WebP valides sont reconnus à leur type
  - un PDF est reconnu à son en-tête `%PDF-`
  - un fichier renommé (PNG annoncé PDF) est refusé
  - un SVG est refusé

### Integration
- `src/server/mcp/portfolio/tools.integration.test.ts` :
  - `tools/list` montre `portfolio_delete` et `portfolio_upload` (snapshot)
  - scénarios 1 à 5 par le client MCP réel, base de test
  - `portfolio_upload` refuse une cible inconnue (projet absent, clé fixe inconnue, slot `image` sans `name`) et un type non accepté par la cible, sans créer de ticket
  - `portfolio_upload` crée un ticket et rend une adresse sur `NEXT_PUBLIC_SITE_URL` avec la commande `curl`
- `src/app/api/mcp/uploads/[ticket]/route.integration.test.ts` (R2 simulé à la frontière du client S3) :
  - scénarios 6, 7 et 8
  - un ticket est consommé au premier PUT même quand le fichier est refusé
  - une image d'étude de cas rend son chemin `buildAssetUrl` et n'écrit aucune colonne
  - un projet supprimé entre l'émission et le PUT donne une erreur et aucun objet écrit
  - `Origin` étranger refusé en 403, dépassement du rate limit en 429
- `src/server/portfolio/projects.integration.test.ts` :
  - `deleteProject` supprime tout statut, renumérote, supprime les fichiers orphelins et garde ceux d'un autre projet
  - `setProjectCover` remplace la couverture et supprime l'ancienne si orpheline
- `src/server/portfolio/tags.integration.test.ts` :
  - `deleteTag` renumérote la catégorie, refuse un tag porté en rendant ses projets
- `src/server/actions/projects.test.ts`, `src/server/actions/tags.test.ts` : l'action appelle le domaine et traduit son résultat (domaine simulé)
- `src/server/actions/assets.test.ts` : scénario 10 (`file_exists` hors clés fixes, écrasement d'une clé fixe)
- `src/app/api/assets/[...path]/route.test.ts` : scénario 9 (`no-cache` et `ETag` sur une clé fixe, `304` sur `If-None-Match`, cache d'un an sur une clé de projet)
- Dépôt des skills, `tests/hooks/test_app_write_guard.py` (pytest par `uv run --with pytest`, script lancé en sous-processus sur une entrée et un transcript construits dans `tmp_path`) :
  - lecture de l'app et outil MCP étranger passent sans proposition
  - écriture refusée sans proposition, acceptée après `Accepter`, refusée après un message tapé ou un `Refuser` qui suit l'accord
  - suppression refusée quand la proposition acceptée omet le libellé ou l'identifiant, acceptée quand elle contient les deux
  - dépôt d'un `sourcing-candidate` par `crm_create` toujours libre

## Edge cases

- **Ticket consommé par un fichier refusé** : l'agent rappelle `_upload` pour un nouveau ticket, le message du PUT le dit
- **Corps sans `Content-Length` (chunked)** : refusé en 411, la lecture en flux restant plafonnée au maximum du ticket
- **Fiche disparue entre l'émission et le PUT** : la cible se revalide au PUT ; un rattachement en échec après l'écriture R2 supprime l'objet écrit
- **Deux dépôts de couverture concurrents** : le dernier rattachement gagne, la couverture remplacée devient orpheline et part au nettoyage de celui qui la remplace
- **Même fichier redéposé** : même hash, même clé, aucun orphelin créé
- **Clé fixe déposée avec le mauvais type** (PNG pour `portrait`, dont la clé est en `.jpg`) : 415
- **Libellé avec espaces autour** : comparé après `trim`, la casse et les accents comptant
- **Tag porté seulement par un projet archivé ou brouillon** : refusé comme les autres, la contrainte de base ne distinguant pas les statuts
- **Proposition de plusieurs écritures** : une suppression passe si le texte de la question contient son libellé et son identifiant, quelles que soient les autres lignes

## Architectural decisions

### Décision : stockage du ticket de dépôt

**Options envisagées :**
- **A. Table en base** : usage unique par écriture conditionnelle, survit à un redéploiement, partagé sans ambiguïté entre la route MCP et la route de dépôt ; coûte une migration
- **B. Mémoire du serveur** : aucune migration, mais perdu à chaque redéploiement et exposé au cloisonnement des modules entre routes Next.js
- **C. Jeton signé (HMAC)** : sans stockage, mais rejouable jusqu'à son expiration et un secret de plus à gérer

**Choix : A**

**Rationale :**
- L'usage unique doit être garanti, ce que seule une écriture conditionnelle partagée assure
- Les clés d'API vivent déjà en base ; un compteur perdu est sans conséquence, un ticket perdu casse un dépôt

### Décision : cache des assets publics

**Options envisagées :**
- **A. Revalidation des seules clés fixes, écrasement réservé à elles** : le cache d'un an reste juste pour tout fichier dont le nom change avec son contenu
- **B. Revalidation de tous les assets** : écrasement possible partout, au prix d'une requête conditionnelle par image à chaque visite d'un ancien visiteur
- **C. Statu quo** : un fichier écrasé reste ancien jusqu'à un an chez un visiteur déjà venu

**Choix : A**

**Rationale :**
- Prolonge la convention du projet, « changer le nom pour invalider, pas le cache » (`.claude/rules/nextjs/assets.md`), que suivent déjà les logos et que suivront les dépôts par agent
- Seuls le CV et le branding gardent un nom imposé par le code du site : eux seuls ont besoin d'être revalidés

### Décision : rattachement du fichier

**Options envisagées :**
- **A. Ticket réservé sur la cible, rattachement au PUT** : un seul outil, aucune clé à manipuler par l'agent, la Proposition acceptée couvre le dépôt entier
- **B. Dépôt en attente puis `_update`** : deux appels et une zone d'attente à purger, le rattachement passant par l'outil connu

**Choix : A**

**Rationale :**
- Décision du propriétaire du 2026-12-11 : un appel, l'agent n'écrit jamais de clé à la main
