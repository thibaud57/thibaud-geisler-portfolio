---
title: "PRODUCTION : Thibaud Geisler Portfolio"
description: "Documentation opérationnelle : release strategy, déploiement, monitoring, incidents et backup pour thibaud-geisler.com."
date: "2026-12-11"
keywords: ["production", "deployment", "monitoring", "incidents", "release", "dokploy", "docker"]
scope: ["docs", "ops"]
technologies: ["Next.js", "TypeScript", "PostgreSQL", "Prisma", "Docker", "Dokploy", "Pino", "Sentry"]
---

# 🚀 Release Strategy

## Versioning

**Schéma** : SemVer, `MAJOR.MINOR.PATCH`

- `MAJOR` : rupture de l'interface publique du site ou du schéma de base de données
- `MINOR` : nouvelle fonctionnalité rétrocompatible (nouvelle page, nouvelle section)
- `PATCH` : correction de bug ou ajustement mineur

> **Régime `2.x` actif depuis le 25 septembre 2026** (`v2.0.0`, back-office single-user et base multi-schéma, cf. [CHANGELOG.md](../CHANGELOG.md)) : une rupture de l'interface publique du site ou du schéma de base de données impose un MAJOR. Les bumps sont calculés par release-please depuis les commits Conventional (`feat:` → MINOR, `fix:` → PATCH, `feat!:` ou `BREAKING CHANGE` → MAJOR) ; la version courante vit dans le CHANGELOG, jamais dans cette prose.

## Workflow Release

### Flow

```
<type>/<slug> → develop → main → tag vX.Y.Z   (flux normal, fin d'epic)
hotfix/<slug> → main → tag vX.Y.Z             (flux hotfix, bug critique prod)

Types et nommage des branches : convention Git commune (CLAUDE.md user § Git & intégration).
```

### Flux Release

| Étape | Branch | Environnement | Déclencheur |
|-------|--------|---------------|-------------|
| Développement | `<type>/<slug>` | Local | - |
| Intégration | `develop` | Local | Merge `<type>/<slug>` → develop |
| Mise en production | `main` | Production (Dokploy) | Merge develop → main (epic terminé) |
| PR release (CHANGELOG + bump version) | `release-please--branches--main--*` | - | Auto à chaque merge sur `main` (release-please) |
| Tag release | - | - | Auto au merge de la PR release-please |
| Resync develop | `develop` | Local | Après tag, depuis `develop` : `git pull origin main` puis `git push origin develop` |

### Flux Hotfix (bug critique prod)

| Étape | Branch | Environnement | Déclencheur |
|-------|--------|---------------|-------------|
| Fix | `hotfix/<slug>` depuis `main` | Local | - |
| Mise en production | `main` | Production (Dokploy) | Merge `hotfix/<slug>` → main (PR titrée `fix:`) |
| Tag release | - | - | Auto au merge de la PR release-please |
| Resync develop | `develop` | Local | Après tag, depuis `develop` : `git pull origin main` puis `git push origin develop` |

## Convention Commits

**Format** : `type(scope optionnel): description`

| Type | Usage | release-please |
|------|-------|----------------|
| `feat` | Nouvelle fonctionnalité (`feat(projets): add case study page`) | **MINOR bump** |
| `feat!` | Breaking change ou refonte majeure (footer `BREAKING CHANGE:` accepté aussi) | **MAJOR bump** |
| `fix` | Correction de bug (`fix(contact): handle SMTP timeout`) | **PATCH bump** |
| `docs` | Documentation uniquement | skip |
| `refactor` | Refactoring sans changement fonctionnel | skip |
| `test` | Ajout ou modification de tests | skip |
| `chore` | Maintenance, dépendances, configuration Docker/Dokploy | skip |
| `ci` | Workflows GitHub Actions | skip |

> **PR vers `main`** (promotion `develop → main` ou hotfix) : le squash-merge crée 1 commit sur `main` dont le titre est le **titre de la PR**. Titre obligatoirement `feat:` / `fix:` / `feat!:` sinon release-please skip → pas de PR de release → pas de tag → pas de deploy. Dépôt en squash seul, commit = titre de la PR, corps vide. Forcer une version : `gh pr merge <n> --squash --body "Release-As: X.Y.Z"`.

> **Suppression de branche** : `delete_branch_on_merge` est désactivé, GitHub supprimerait `develop` au merge de la promotion. Une PR de travail se merge avec `--delete-branch`, jamais la promotion `develop → main`.

## Checklist Release

**Automatisé par GitHub Actions (vérifier le statut CI avant de merger) :**
- [ ] Tests passent (lint, typecheck, tests unitaires/intégration)
- [ ] Build sans erreurs TypeScript
- [ ] `just audit` lu, même s'il ne bloque pas (§ Dépendances)

> ℹ️ Le job `quality` est **sauté** sur un diff purement documentaire (`**/*.md`, `docs/**`) et sur la PR de release : le check `ci` passe quand même, rien n'a été exécuté, c'est normal. Le code a été testé par la PR qui l'a amené, la promotion `develop → main` comprise.

**Manuel :**
Dans l'ordre où ils s'exécutent, la création de la release déclenchant le déploiement :

- [ ] Variables d'environnement à jour dans l'Environment du Compose Dokploy, `NEXT_PUBLIC_*` et secret de build compris : le build les lit
- [ ] Si la release embarque une migration qui déplace ou transforme des données existantes : dernière sauvegarde réussie et datée du jour dans Dokploy (Database `portfolio-db` → Backups), le rollback du code ne défaisant pas une migration (§ Rollback)
- [ ] Merge vers `main` validé (develop → main fin d'epic, ou `hotfix/<slug>` → main pour bug critique)
- [ ] PR release-please mergée → release et tag `vX.Y.Z` auto-créés → job `deploy` de `release-please.yml` déclenché
- [ ] Déploiement confirmé (Compose `Portfolio-app` → Deployments → statut ✅, logs de build sans erreur)
- [ ] Migrations Prisma appliquées, à vérifier dans les logs au démarrage du container
- [ ] Smoke test : accueil, `/projets`, formulaire contact, `POST /api/mcp/crm`, `POST /api/mcp/portfolio`, `POST /api/mcp/missions` et `POST /api/mcp/dev` sans clé → `401`
- [ ] Smoke test MCP authentifié, sans écriture, avec la clé d'API du poste (jamais écrite dans une commande) : `tools/list`, `crm_query` et `crm_fetch` sur chaque entité, `portfolio_query` sur `tag` et `project`, `portfolio_fetch` d'un projet publié (client et tags dans l'ordre), `missions_query` sur `phase` d'une mission puis `missions_fetch` d'une mission, `dev_query` sur `dev-project` puis `dev_fetch` d'un projet dès qu'il en existe un, refus sans écriture, ce contrôle servant aussi à vérifier une clé neuve avant de la poser, `keyId` de la clé dans les `mcp:request` des logs (§ Logging), `curl -T <fichier>` vers `PUT /api/mcp/uploads/<jeton inconnu>` → `404` (route de dépôt joignable, rien écrit ; derrière le reverse proxy, un PUT sans corps répond aussi `404`). Détail : recette `verify`
- [ ] Security headers vérifiés si `next.config.ts` a changé (`curl -I https://thibaud-geisler.com/fr`)

> **Politique de tagging** : les tags sont générés par release-please au merge de la PR de release sur `main` (fin d'epic ou hotfix critique) ; les merges `<type>/<slug> → develop` ne déclenchent rien. **La release précède la validation prod** : sa création déclenche le déploiement, rien n'est en ligne avant. Le tag atteste donc qu'une version est *mise* en production, pas qu'elle y est *validée*. Smoke test rouge → `hotfix/<slug>` → `main` → nouveau tag, jamais de suppression du tag fautif : elle fausserait le CHANGELOG sans rien redéployer.

---

# 🌍 Environnements

## Liste Environnements

| Env | URL | Branch | Auto-deploy |
|-----|-----|--------|-------------|
| development | `http://localhost:3000` (`just dev`) | - | Non |
| production | `https://thibaud-geisler.com` | `main` (tag `v*` créé par release-please) | Oui (GHA → API Dokploy deploy → build sur le VPS) |

### Accès Dashboard Dokploy

- **URL** : `<domaine privé du dashboard Dokploy>`, en HTTPS avec certificat Let's Encrypt. Volontairement non écrite ici, ce dépôt est public
- **Chemin vers le service** : projet `Portfolio` → Compose `Portfolio-app` (l'application) ou Database `portfolio-db` (Postgres)
- **Onglets essentiels du Compose** :
  - `Environment` : variables et secrets du service, valeurs de build comprises
  - `Deployments` : historique des déploiements et leurs logs
  - `Logs` : sortie stdout en temps réel (JSON Pino)

## Variables d'Environnement

> **Validation runtime** : toutes les vars typées et validées via `src/env.ts` (`@t3-oss/env-nextjs` + Zod), server vs client séparés. Bypass par `SKIP_ENV_VALIDATION` pour le build CI/Docker et les tests Vitest : **toute valeur non vide suffit**, la variable n'est pas comparée à `true`.

> ⚠️ **Une variable requise manquante ne fait pas tomber le container** (constaté le 2026-09-25) : les migrations s'appliquent, puis chaque requête répond 500, `/api/health` compris, et le domaine passe en 404. Correctif : poser la variable, puis Redeploy.

> **Une variable ne se configure pas** : `NEXT_PUBLIC_BUILD_YEAR` est injectée au build par `next.config.ts`, calculée automatiquement, jamais posée dans l'Environment Dokploy.

### Variables Communes

```bash
# Application
NODE_ENV=                           # development | production
NEXT_PUBLIC_SITE_URL=               # URL canonique du site (requis : metadata, sitemap, JSON-LD, OG)
                                    # Dev local : http://localhost:3000 | Prod : https://thibaud-geisler.com
                                    # ⚠️ Inlinée dans le bundle JS au build → passée par `build.args` de `compose.yaml`, valeur lue dans l'Environment du Compose
LOG_LEVEL=                          # Optionnel : niveau de log Pino (fatal|error|warn|info|debug|trace|silent). Défaut : debug en dev, info en prod

# Calendly (widget inline /contact, exposé au navigateur, une URL par locale, event types FR/EN distincts)
# ⚠️ Inlinées dans le bundle JS au build → passées par `build.args` de `compose.yaml`, valeurs lues dans l'Environment du Compose
NEXT_PUBLIC_CALENDLY_URL_FR=        # URL Calendly FR (ex: https://calendly.com/<slug>/<event-type-fr>)
NEXT_PUBLIC_CALENDLY_URL_EN=        # URL Calendly EN (ex: https://calendly.com/<slug>/<event-type-en>)

# Sentry (monitoring d'erreurs et tracing, DSN exposé au navigateur)
# ⚠️ Inlinée dans le bundle JS au build → passée par `build.args` de `compose.yaml`, valeur lue dans l'Environment du Compose
NEXT_PUBLIC_SENTRY_DSN=             # DSN du projet Sentry (Project Settings → SDK Setup → Client Keys). Fiche : knowledges/sentry.md

# agent-os (API interne, jamais exposée, ADR-019)
AGENT_OS_URL=                       # URL complète (schéma et port, validée par `z.url()`) du service `api` d'agent-os : `http://<service>:<port>`, nom de service et port d'agent-os sur `dokploy-network`, à définir au déploiement. Requis, comme toute variable de `src/env.ts`
                                    # Dev local : l'agent-os local, valeur dans `.env.example`
```

> **Dev local uniquement (`POSTGRES_*`)** : `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` sont consommés par `compose.override.yaml` pour initialiser le Postgres local et ne sont pas utilisés en prod (Dokploy gère sa propre Database avec ses credentials). Voir `.env.example` pour les valeurs par défaut dev.

### Variables Secrets

```bash
# Via Dokploy → projet Portfolio → Compose Portfolio-app → onglet Environment

# Base de données (Postgres séparée Dokploy Database, DNS interne au réseau Dokploy)
DATABASE_URL=                       # ex prod : postgresql://portfolio:<pass>@portfolio-db-<suffix>:5432/portfolio
                                    # ex dev local : postgresql://portfolio:portfolio@localhost:5432/portfolio
                                    # ⚠️ Le host change selon le contexte : `localhost` en `just dev` natif, `postgres` pour le service nextjs du compose local
                                    # ⚠️ En prod, le host est le `appName` Dokploy de la Database (visible dans Dokploy UI), pas "localhost"
                                    # ⚠️ Prisma 7 : la CLI ne charge plus .env automatiquement. En prod Dokploy, aucun impact (var injectée par Docker). En dev local : `@next/env` dans `prisma.config.ts` charge le .env.

# SMTP IONOS (formulaire contact)
SMTP_HOST=                         # Hôte SMTP IONOS (ex: smtp.ionos.fr)
SMTP_PORT=                         # Port SMTP (587 TLS ou 465 SSL)
SMTP_USER=                         # Compte SMTP (ex: contact@thibaud-geisler.com)
SMTP_PASS=                         # Mot de passe SMTP IONOS
SMTP_FROM=                         # Adresse expéditeur affichée
MAIL_TO=                           # Adresse destinataire des messages du formulaire de contact

# Sécurité (hachage des IP dans les logs, pseudonymisation)
IP_HASH_SALT=                      # Sel secret du hash SHA-256 des IP loggées. 16+ caractères. Générer : openssl rand -hex 32

# Cloudflare R2 (assets servis via /api/assets/[...path] et /admin/api/assets/[...path], SDK S3, ADR-011)
R2_ACCOUNT_ID=                     # Identifiant de compte Cloudflare, compose l'endpoint https://<R2_ACCOUNT_ID>.eu.r2.cloudflarestorage.com
R2_ASSETS_ACCESS_KEY_ID=           # Clé du token R2 "Object Read & Write", restreint au bucket portfolio-assets
R2_ASSETS_SECRET_ACCESS_KEY=       # Secret du même token
R2_ASSETS_BUCKET=                  # Nom du bucket lu par la route : portfolio-assets en prod, portfolio-assets-dev en dev
R2_ADMIN_ACCESS_KEY_ID=            # Clé du token R2 "Object Read & Write", restreint au bucket portfolio-admin
R2_ADMIN_SECRET_ACCESS_KEY=        # Secret du même token
R2_ADMIN_BUCKET=                   # Nom du bucket lu par la route admin : portfolio-admin en prod, portfolio-admin-dev en dev

# Better Auth (authentification de l'espace admin, Google OAuth unique provider, ADR-002)
BETTER_AUTH_URL=                   # URL de base des redirect URIs. Dev : http://localhost:3000 | Prod : https://thibaud-geisler.com
GOOGLE_CLIENT_ID=                  # Identifiant du client OAuth (Google Cloud Console → APIs & Services → Credentials)
GOOGLE_CLIENT_SECRET=              # Secret du client OAuth
BETTER_AUTH_SECRET=                # Secret de signature des sessions et jetons. Générer : openssl rand -base64 32
ADMIN_EMAIL=                       # Seule adresse de compte Google autorisée à créer un compte, comparée dans le hook databaseHooks.user.create.before

# agent-os (client HTTP interne, src/server/agent-os/)
AGENT_OS_SERVICE_TOKEN=            # Le `SERVICE_TOKEN` d'agent-os, 32+ caractères, porté en Bearer sur chaque appel. Même valeur des deux côtés

# GitHub App d'agent-os (webhook reçu sur /api/webhooks/github)
GITHUB_WEBHOOK_SECRET=             # Secret de webhook de l'App, 32+ caractères. Générer : openssl rand -hex 32. Même valeur des deux côtés. Dev local : une valeur propre au poste

# Secret de build, lu par `compose.yaml` (`secrets:`) et jamais par le container
SENTRY_AUTH_TOKEN=                 # Organization Auth Token de portée minimale, upload des source maps. Fiche : knowledges/sentry.md
```

### Règles

- ✅ **Les secrets vivent dans l'Environment du Compose Dokploy**, jamais dans le dépôt
- ✅ **Toute variable ajoutée est documentée ici** et déclarée dans `src/env.ts`, sinon l'app répond 500 à chaque requête
- ✅ **Toute variable serveur est listée dans `environment:` de `compose.yaml`** : le service ne charge pas l'onglet Environment entier (pas d'`env_file`), une variable saisie dans Dokploy sans y figurer n'atteint jamais le container
- ✅ **`NEXT_PUBLIC_` uniquement pour ce qui est exposé au navigateur**, et à déclarer en `build.args` de `compose.yaml` puisque la valeur est inlinée au build
- ✅ **`SENTRY_AUTH_TOKEN` reste un secret de build** : déclaré dans `secrets:` de `compose.yaml` et monté par BuildKit, jamais dans `environment:` ni en `ARG`

### Anti-Patterns

- ❌ **Ne pas mettre `DATABASE_URL` avec host `localhost`** en production : le host est le `appName` Dokploy de la Database, résolu par le DNS interne du réseau Dokploy
- ❌ **Ne pas préfixer `NEXT_PUBLIC_` un secret** : la valeur part dans le bundle JS servi au navigateur et devient publique et irrévocable, une rotation est alors la seule issue

---

# 🔄 CI/CD & Déploiement

## Pipelines

| Trigger | Étapes | Cible |
|---------|--------|-------|
| PR vers `main` ou `develop` (la promotion `develop → main` teste l'état combiné de `develop`) | lint (ESLint, Prettier, `prisma validate`, `actionlint`, zizmor), typecheck, tests, build (avec cache `.next/cache`, clé sur le lockfile et les sources), `pnpm audit` non bloquant ; tout sauté sur une PR de doc seule et sur la PR de release (versions seules), `ci` agrégé (workflow `ci.yml`) | - |
| Push sur `main` | job `caches` : réinstalle les dépendances pour écrire les caches que lisent les PR, sans rien tester (le code a passé la CI de sa PR) | - |
| Merge sur `main` | release-please ouvre/maj la PR de release (CHANGELOG + bump) | - |
| Merge de la PR release-please | release-please crée le tag `vX.Y.Z` et la release (GitHub App de release) | - |
| Même run, une fois la release créée | trigger Dokploy deploy (job `deploy` de `release-please.yml`), puis release Sentry (job `sentry-release`) | Production |

> Dokploy builde l'image sur le VPS depuis `main`, sans registre : GitHub Actions ne construit ni ne publie rien. Le déploiement est strictement piloté par les releases release-please, jamais par un merge direct sur `main` : l'Autodeploy du Compose reste coupé, l'appel API du job `deploy` est le seul déclencheur.

> ⚠️ **release-please s'authentifie par le token de la GitHub App `thibaud57-release`**, jamais par `GITHUB_TOKEN` : la CI de la PR de release tourne sans approbation.

## Étapes de Déploiement (Automatiques)

**Côté GHA (job `deploy` de `release-please.yml`)** : release créée → curl POST `api/compose.deploy` Dokploy avec retry 3×. Aucune image n'est buildée ni publiée par GitHub.

**Côté Dokploy** : clone de `main`, dont HEAD est le commit de la release tant qu'aucun autre merge n'atterrit sur `main` avant le clone → build de l'image `thibaud-geisler-portfolio` sur le VPS d'après `compose.yaml` (`build:`, `NEXT_PUBLIC_*` en `build.args` et `SENTRY_AUTH_TOKEN` en secret de build, lus dans l'Environment du Compose) → recreate du container → CMD `prisma migrate deploy && exec node server.js`. Le `exec` fait de Node le destinataire du `SIGTERM` de l'arrêt du container : il s'arrête en moins d'une seconde au lieu d'être tué au bout de 10 s. Le build ne touche aucune base : le site public ne cuit pas de contenu au prerender ([ADR-022](adrs/022-rendu-public-sans-donnee-au-build.md)).

> ⚠️ **Le build prend CPU et RAM du VPS partagé, sans plafond mémoire** : le service qui tourne et les autres services de la machine en subissent la pression. Coût mesuré le 2026-12-03 (relevé SSH, 4 vCPU, 7,9 Go) sur un build partiel de 4 min 40, coupé avant `next build` : CPU en pic à 99 %, RAM disponible minimale 1,4 Go contre 3,3 Go au repos. Le build complet n'a pas encore été mesuré.

> ⚠️ **Le déploiement coupe brièvement le service, en `404`** : un Compose recrée le container, il n'y a pas de rolling update, et Traefik ne route que vers un container `healthy` ([knowledges/dokploy.md](knowledges/dokploy.md#traefik-et-lets-encrypt)). Le temps du `prisma migrate deploy` puis du démarrage Next, le domaine répond `404` : c'est une protection, pas une panne (moins de 10 s mesurées au redeploy du 2026-09-21, sans migration). Une migration lourde (`ALTER TABLE` sur table volumineuse) allonge d'autant la fenêtre : dans ce cas, l'appliquer manuellement avant le déploiement.

> ℹ️ **Healthcheck** : `compose.yaml` interroge `/api/health` toutes les 30 s, et toutes les 5 s (défaut Docker) pendant le `start_period` de 60 s qui couvre les migrations. Il conditionne le routage Traefik et rend l'état du container observable : `docker ps` le montre `unhealthy`, et c'est ce que sonde le monitoring externe (§ Observabilité).

> ℹ️ **Réseau** : le service `nextjs` de `compose.yaml` rejoint `dokploy-network` (externe, créé par Dokploy) en plus du réseau par défaut du Compose, pour joindre l'`api` d'`agent-os` par son nom de service ([ADR-019](adrs/019-communication-inter-services.md)). L'API d'`agent-os` n'est jamais exposée par Traefik. `compose.override.yaml` déclare le réseau non externe pour le dev local.

> ⚠️ **`/api/health` est un contrôle de vie, pas de disponibilité** : la route retourne `{ status: 'ok' }` sans interroger la base, exécutée à chaque requête par `await connection()` (sans lui, `cacheComponents` la prérendait au build et le healthcheck lisait un fichier figé). Postgres injoignable pendant que le process Node tient, et le container reste `healthy`, la sonde externe ne voit rien. Une panne BDD se détecte donc dans les logs (§ Incident Response), jamais par le healthcheck. L'y ajouter un `SELECT 1` reviendrait à faire redémarrer l'app à chaque hoquet réseau de la base : c'est un arbitrage, pas un oubli.

> ℹ️ **Provider Dokploy** : Provider `GitHub`, branche `main`, Autodeploy coupé. Sans cela, chaque merge sur `main` lancerait un build sur le VPS, hors release.

## Rollback

**Déclencheur** : déploiement cassé, app ne démarre plus, régression critique détectée.

**Procédure** : Dokploy ne build que HEAD de `main` et, sans registre, l'onglet Deployments ne rejoue aucun déploiement passé. Le retour arrière est donc un roll-*forward* :
1. Identifier le dernier tag sain (`gh release list`, ou [CHANGELOG.md](../CHANGELOG.md))
2. `git revert` des commits fautifs sur `hotfix/<slug>` depuis `main` → PR titrée `fix:` vers `main` → merge de la PR release-please → nouveau tag `PATCH` → le job `deploy` déclenche le build et le redeploy
3. Vérifier le statut dans Dokploy → Compose `Portfolio-app` → onglet Deployments, puis smoke test
4. Corriger la cause à la racine sur `<type>/<slug>`, puis release normale. Jamais de suppression du tag fautif, jamais de commit direct sur `main`

> ℹ️ **« Deploy » dans Dokploy** (`dokploy compose deploy --composeId <id>`) reclone `main` puis builde : geste de reprise quand le `curl` du job `deploy` a échoué, ou après un build tombé pour une cause externe (registre npm injoignable, variable de build absente).

> ⚠️ **« Rebuild » (`compose.redeploy` de l'API) ne reclone pas** : il reconstruit le code du déploiement précédent, `compose.yaml` compris. Il ne sert qu'à relancer le container sur la même version, jamais à livrer un merge (constaté le 2026-12-04).

> ⚠️ **Attention BDD** : le rollback du code ne défait pas les migrations Prisma déjà appliquées. Si la migration contenait un changement destructeur (`DROP COLUMN`, etc.), restaurer la BDD depuis le dernier backup (voir § Backup & Recovery) avant ou après le rollback.

## Checklist Pré-MEP

Items validés une première fois avant le tout premier merge `develop → main`, celui qui a déclenché le premier déploiement et ouvert le régime `1.x` (mai 2026), puis revalidés lors des audits de septembre 2026 (`v1.6.0`). Conservés comme trace de ce qui a été vérifié ; les vérifications récurrentes vivent dans la Checklist Release.

### Bootstrap technique

- [x] **Dockerfile `output: 'standalone'`** : activé dans `next.config.ts`, le stage `runner` copie `.next/standalone`, `.next/static` et `public/`.
- [x] **Build Docker en Turbopack** : aucun `--webpack` (opt-out retiré le 2026-09-03), à revalider par un build d'image à chaque montée de Next ou de Prisma. Détail : [VERSIONS.md § Prisma ORM](VERSIONS.md).
- [x] **Migrations auto au startup container** : stage `deploy-prisma` (pnpm deploy --legacy --prod) + CMD `node node_modules/prisma/build/index.js migrate deploy && exec node server.js`. `prisma migrate deploy` s'exécute atomiquement au démarrage de chaque container.
- [x] **Favicon & icônes app** : favicon custom installé dans `src/app/` (convention Next.js App Router) : `favicon.ico` (legacy), `icon.svg` (vectoriel moderne), `apple-icon.png` (180x180 iOS). Next.js génère automatiquement les `<link rel="icon">` correspondants.

> Items techniques et assets de bootstrap, implémentés et validés empiriquement. Pas d'ADR : pas de décision architecturale structurelle, juste des optimisations, workarounds Docker/Next.js et assets de branding.

> **Port 5432 et overrides dev** : l'exposition du port Postgres et l'override `DATABASE_URL` sont isolés dans `compose.override.yaml`, auto-chargé en local et ignoré par Dokploy. Rien à désactiver manuellement avant un déploiement, et le port `5432` n'est pas joignable depuis l'extérieur en production (vérifié le 2026-09-03) : l'y voir ouvert un jour serait une anomalie.

### Revue globale de l'app

- [x] **`/simplify`** : passe qualité sur toute la branche
- [x] **`/code-review`** + **`Agent(code-reviewer)`** : correctness et conventions du projet
- [x] **Appliquer les findings retenus** : écartés justifiés en commentaire de PR
- [x] **`/security-review`** : passé le 2026-09-04 sur l'état gelé de `develop` (identique à `main`, tag `v1.6.0`), périmètre porté à l'application entière faute de diff de branche. Aucune vulnérabilité exploitable ; l'unique dette relevée (trois `href` alimentés par la BDD sans allowlist de scheme) est close, les schémas Zod de l'espace admin n'y acceptant que `http` et `https`

> Points de vigilance connus, sans que la revue s'y limite : Server Actions, upload d'assets, surface Prisma exposée.

### Conformité légale & RGPD

- [x] **Pages légales `/mentions-legales` + `/confidentialite`** : publiées (RGPD art. 13/14, base légale intérêt légitime pour le formulaire de contact)
- [x] **Bandeau de consentement cookies** : actif (bandeau c15t, qui conditionne le montage du widget Calendly)
- [x] **Registre des traitements (RGPD art. 30)** : [registre-traitements.md](registre-traitements.md) créé, recense les traitements de données personnelles

### Cohérence documentaire

- [x] **BRAINSTORM.md** : audité (verdict OK pour MEP, écarts mineurs doc-only, deps non listées, à compléter post-MEP)
- [x] **ARCHITECTURE.md** : audité (verdict OK, corrections doc-only reportées après la MEP)
- [x] **DESIGN.md** : audité (verdict à corriger, non bloquant)
- [x] **VERSIONS.md** : audité (périmètre limité à ce que le dépôt déclare, la plateforme d'hébergement est documentée ici)
- [x] **PRODUCTION.md** : audité (procédures opérationnelles en place, mises à jour pour refléter le passage à une Postgres Dokploy externe). Ré-audité le 2026-09-03, chaque valeur recoupée avec l'infrastructure réelle
- [x] **README.md** : réécrit (stack, prérequis, getting started, scripts `just *`, vars d'env, archi, i18n, assets, déploiement, docs, workflow git)

### Validation technique finale

- [x] **`just check`** : diagnostics env (Node, pnpm, Docker, `.env`, Postgres)
- [x] **`just lint`** + **`just typecheck`** : code sain (déjà couverts en CI, sécu finale en local)
- [x] **`just test`** : tous les tests passent en local
- [x] **`just build`** : build Next.js standalone passe sans erreur
- [x] **Smoke test du livrable** : construire l'image localement (`docker build`, en passant les build-args `NEXT_PUBLIC_*`), puis `just docker-up` avec un `DATABASE_URL` joignable et une requête sur `localhost:3000/api/health`. Le build n'exige aucune base depuis [ADR-022](adrs/022-rendu-public-sans-donnee-au-build.md) : un `DATABASE_URL` joignable n'est nécessaire qu'au `just docker-up` qui suit. Pattern de data-fetching : [ARCHITECTURE.md § Patterns Utilisés](ARCHITECTURE.md#patterns-utilisés).
- [x] **Réglages du dépôt** : appliqués, rulesets `main`, `develop` et tags compris, relevé du 2026-11-17

## Checklist Post-MEP

Items effectués une fois, après le premier déploiement validé : ils exigeaient pour la plupart que le site soit accessible publiquement. Comme la Pré-MEP, cette liste est une trace, pas une procédure à rejouer.

- [x] **Seed BDD initial** : effectué au premier déploiement (mai 2026) par le Schedule Dokploy `manual-seed`. Plus de seed de production ni de Schedule depuis le sub-project `14` de l'espace admin (septembre 2026) : le contenu vient de l'espace admin, `just db-seed` ne sert qu'à une base de dev
- [x] **Assets en ligne** : les images projets et les documents répondent via `/api/assets/[...path]` (objets dans les buckets R2, [ADR-011](adrs/011-stockage-assets.md))
- [x] **Search Console + Bing Webmaster** : vérifier propriété (DNS TXT) + soumettre `sitemap.xml`
- [x] **Validation rich results JSON-LD** : [Google Rich Results Test](https://search.google.com/test/rich-results) sur `/a-propos` (Profile page) et pages internes (Breadcrumbs), FR + EN, 0 erreur
- [x] **Accessibilité `/llms.txt`** : `curl` sur l'URL prod retourne le markdown attendu
- [x] **Baseline Core Web Vitals** : [PageSpeed Insights](https://pagespeed.web.dev/) sur 4 pages clés × 2 locales, noter LCP/INP/CLS comme baseline (cf. [baselines/](baselines/))

---

# 🔧 Mises à jour

## Composants applicatifs

| Composant | Fréquence | Procédure | Responsable |
|-----------|-----------|-----------|-------------|
| Dépendances npm | Mensuelle | PRs Dependabot sur `develop` (cf. § Dépendances) → CI verte → merge | Dev |
| Next.js, Prisma (major) | Sur release majeure | PR dédiée, jamais groupée : suivre le guide de migration → build de l'image → smoke test prod | Dev |
| Image Docker Node | Au fil des PRs Dependabot | Le `FROM` du `Dockerfile` est surveillé par l'écosystème `docker` de Dependabot → pris en compte au prochain build de release par Dokploy. `devEngines.runtime` n'est pas monté par Dependabot (dependabot-core#13722) : monter les deux ensemble à la main | Dev |
| Contrat OpenAPI d'`agent-os` | À chaque PR de contrat d'`agent-os` | Rafraîchir la copie hors ligne selon [VERSIONS.md](VERSIONS.md) (ligne agent-os), relire le diff de `src/server/agent-os/openapi.json`, puis PR dans ce dépôt. Les types sont régénérés au `postinstall` et dans l'image. Un nouveau type de run (ex. jobs de mission) se déploie dans `agent-os` avant l'app, qui sinon reçoit un `422` au lancement | Dev |
| Image Docker Postgres | Trimestrielle | **Production** : image de la Database Dokploy, déclarée dans Dokploy et non dans le dépôt, donc hors de portée de Dependabot : changer `dockerImage` sur la Database → redeploy. **Dev local et CI** : `postgres:18-alpine`, déclarée dans `compose.override.yaml` et `ci.yml`, versionnée dans le dépôt (cf. [VERSIONS.md § PostgreSQL](VERSIONS.md)) | Dev |

> ✅ **Toujours vérifier le build et les tests avant de merger une mise à jour de dépendances**
> ❌ **Ne jamais mettre à jour Next.js et Prisma simultanément** : isoler les mises à jour critiques

## Plateforme d'hébergement

Docker Engine, Docker Compose, Dokploy et Traefik tournent sur le VPS, **aucun fichier du dépôt ne les déclare** : rien ne signale quand ils périment.

| Composant | Rôle pour le projet | Relever la version |
|-----------|---------------------|--------------------|
| Docker Engine | builde l'image de l'app et exécute les conteneurs de l'app et de la Database | SSH, `docker version --format '{{.Server.Version}}'` |
| Docker Compose | builde et lance le Compose `Portfolio-app` | SSH, `docker compose version --short` |
| Dokploy | builde et redéploie le Compose à l'appel du job `deploy` de `release-please.yml`, porte la Database et ses backups | UI Dokploy |
| Traefik (embarqué par Dokploy) | TLS et routage du domaine | SSH, `docker ps --filter name=traefik --format '{{.Image}}'` |
| Cloudflare R2 | assets et sauvegardes | managed service, sans version |

> ⚠️ **Relever la version réelle avant toute montée** : ce tableau n'en porte aucune.

**Pièges de montée**, à lire avant d'y toucher :

- **Dokploy** : depuis la v0.26 les rollbacks sont registry-based, sans objet ici faute de registre : le retour arrière est un roll-forward (cf. § Rollback). L'auto-update par l'UI est parfois défaillant, préférer le script d'update officiel.
- **Traefik** : Dokploy ne monte jamais son image, mais peut recréer le container sur une version plus ancienne lors de ses propres mises à jour. Relever l'image après chaque montée de Dokploy ([knowledges/dokploy.md](knowledges/dokploy.md#traefik-et-lets-encrypt)).
- **Docker Engine 29** : API minimale v1.44, un client antérieur à la v25 ne parle plus au daemon. `ulimit nofile` par défaut tombé de 1048576 à 1024, sans avertissement : `compose.yaml` ne déclare aucun `ulimits` et la valeur du `daemon.json` du VPS n'est pas relevée (2026-11-10), à régler par `ulimits.nofile` du service ou `daemon.json` si une erreur `EMFILE` apparaît.
- **Docker Compose v5** : le build passe par Docker Bake, le builder interne a disparu ; le champ `version:` du YAML est ignoré.
- **Cloudflare R2** : service managé, aucune version à suivre, donc aucune montée à préparer. Ses limites structurelles (pas de versioning, Bucket Locks ≠ Object Lock WORM, facturation arrondie) conditionnent la stratégie de sauvegarde et sont documentées dans [knowledges/cloudflare-r2.md](knowledges/cloudflare-r2.md).

---

# 🔐 Sécurité & Configuration

## Secrets & Configuration

### Gestion des Secrets

| Type | Stockage | Accès |
|------|----------|-------|
| Credentials SMTP | Dokploy : Environment du Compose | Via `env`, côté serveur uniquement (transporter Nodemailer) |
| `DATABASE_URL` | Dokploy : Environment du Compose | Via `env` (client Prisma) |
| `IP_HASH_SALT` | Dokploy : Environment du Compose | Via `env`, côté serveur uniquement (hachage des IP dans les logs) |
| `DOKPLOY_URL` / `DOKPLOY_TOKEN` / `DOKPLOY_COMPOSE_ID` | GitHub : Repository Secrets | Job `deploy` de `release-please.yml` (curl trigger deploy via API Dokploy) |
| `SENTRY_AUTH_TOKEN` | Dokploy : Environment du Compose (build) et GitHub : Repository Secrets (job) | Secret de **build** : lu par `compose.yaml` (`secrets:`), monté via BuildKit (`--mount=type=secret`) dans `Dockerfile` pour l'upload des source maps. Lu aussi par le job `sentry-release` de `release-please.yml` (commits et déploiement `production` rattachés à la release, après la demande de redéploiement). Absent de `environment:` : le container n'en a pas besoin |
| `RELEASE_APP_CLIENT_ID` (Variable) + `RELEASE_APP_PRIVATE_KEY` (Secret) | GitHub : Repository Variables et Secrets | Workflow `release-please.yml` via `actions/create-github-app-token`, appelée par SHA. L'App `thibaud57-release` porte Contents / Issues / Pull requests en read-write et Metadata en read, bornées aux dépôts où elle est installée (le portfolio en fait partie). Token d'installation frappé à chaque run, restreint par les inputs `permission-*` aux trois droits de release-please. Indispensable pour que la CI de la PR de release tourne sans approbation |
| `BETTER_AUTH_URL` / `BETTER_AUTH_SECRET` | Dokploy : Environment du Compose | Via `env` (`src/lib/auth.ts`), construction des redirect URIs OAuth ; `BETTER_AUTH_SECRET` côté serveur uniquement (signature des sessions et jetons) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Dokploy : Environment du Compose | Via `env`, provider Google OAuth ; `GOOGLE_CLIENT_SECRET` côté serveur uniquement |
| `ADMIN_EMAIL` | Dokploy : Environment du Compose | Via `env`, côté serveur uniquement (hook de whitelist `databaseHooks.user.create.before`) |
| `AGENT_OS_SERVICE_TOKEN` | Dokploy : Environment du Compose (et celui d'`agent-os`, sous le nom `SERVICE_TOKEN`) | Via `env`, côté serveur uniquement (Bearer du client `src/server/agent-os/`) |
| `GITHUB_WEBHOOK_SECRET` | Dokploy : Environment du Compose (et champ « Webhook secret » de la GitHub App d'`agent-os`) | Via `env`, côté serveur uniquement (signature des événements reçus, `src/server/github/webhook-signature.ts`) |

> **Lecture des secrets dans le code** : toujours via `env` (`src/env.ts`, `@t3-oss/env-nextjs`), jamais `process.env` : la validation Zod est ce qui garantit le typage et une erreur explicite dès le démarrage quand une variable manque. Deux exceptions : `prisma.config.ts`, exécuté par la CLI Prisma hors du runtime Next, qui lit `process.env.DATABASE_URL`, et `src/instrumentation-client.ts`, chargé par le navigateur sur toutes les pages publiques, où `@/env` embarquerait Zod. Détail de la convention : [.claude/rules/zod/validation.md](../.claude/rules/zod/validation.md).

> ℹ️ **Secrets dans un `run:`** : toujours par `env:` du step (`$DOKPLOY_TOKEN`), jamais par `${{ secrets.X }}` interpolé dans le script, qui l'écrirait dans le script avant que le shell ne le lise.

### Rotation

| Secret | Fréquence | Procédure |
|--------|-----------|-----------|
| `SMTP_PASS` | En cas de compromission ou changement de mot de passe IONOS | Mettre à jour dans Dokploy → redéploiement automatique |
| `DATABASE_URL` (mot de passe) | En cas de compromission | Régénérer le password sur la Database `portfolio-db` → **recopier la nouvelle URL** dans l'Environment du Compose → Redeploy. Rien ne propage automatiquement : Database et Compose sont deux services distincts, l'URL y est un littéral. Sans la recopie, l'app redémarre avec l'ancienne et ne se connecte plus |
| `IP_HASH_SALT` | En cas de compromission | Régénérer (`openssl rand -hex 32`) → Dokploy → les nouveaux logs utilisent le nouveau sel, les hashs déjà écrits restent inchangés |
| Clé privée de la GitHub App de release | **Aucune expiration, donc aucune échéance à surveiller.** Rotation sur compromission uniquement | Settings → Developer settings → GitHub Apps → `thibaud57-release` → Credentials → Key pairs → New key, puis remplacer `RELEASE_APP_PRIVATE_KEY` par le contenu intégral du `.pem` (lignes `BEGIN`/`END` incluses) dans chaque dépôt où l'App est installée. Supprimer l'ancienne clé dans l'App et le `.pem` du disque. Dernière rotation : 27 octobre 2026 |
| `DOKPLOY_TOKEN` | En cas de compromission | Régénérer dans Dokploy UI (Settings → API tokens) → mettre à jour le secret repo GitHub |
| `SENTRY_AUTH_TOKEN` | En cas de compromission | Sentry → Settings → Auth Tokens → nouveau Organization Token → Environment du Compose Dokploy **et** secret repo GitHub → révoquer l'ancien |
| `BETTER_AUTH_SECRET` | En cas de compromission | Régénérer (`openssl rand -base64 32`) → Dokploy → Redeploy. Invalide toutes les sessions actives, la prochaine connexion les recrée |
| `GOOGLE_CLIENT_SECRET` | En cas de compromission | Google Cloud Console → Credentials → régénérer le secret du client OAuth → recopier dans Dokploy → Redeploy |
| `ADMIN_EMAIL` | En cas de changement du compte administrateur | Mettre à jour dans Dokploy → Redeploy. Le hook de whitelist n'autorise plus le précédent compte qu'à la prochaine tentative de création |
| `AGENT_OS_SERVICE_TOKEN` | En cas de compromission | Générer la nouvelle valeur, la poser des deux côtés (Environment du Compose `Portfolio-app` et `SERVICE_TOKEN` d'`agent-os`), puis redéployer les deux : l'appariement n'est vérifié qu'à l'appel, un seul côté changé fait refuser les appels |
| `GITHUB_WEBHOOK_SECRET` | En cas de compromission | Générer la nouvelle valeur (`openssl rand -hex 32`), la poser dans l'Environment du Compose puis Redeploy, et dans la GitHub App d'`agent-os`. Entre les deux, chaque livraison est refusée en `401` : la renvoyer (§ Webhook GitHub) |
| Clé d'API d'un client MCP (poste, `agent-os`) | En cas de compromission, ou à l'expiration choisie à la création | Créer la nouvelle clé depuis `/admin/cles-api` (valeur affichée une seule fois), la poser dans la configuration MCP du client, puis supprimer l'ancienne depuis la même page : la suppression la rend aussitôt invalide (`401`). Aucune variable d'environnement n'est en jeu. Domaines par clé : `crm`, `portfolio`, `missions` et `dev` sur la clé du poste. La clé d'`agent-os` porte les domaines que ses workers déclarent (`crm`, puis `missions` une fois ouvert selon l'ordre ci-dessous), `portfolio` et `dev` jamais. Le domaine `missions` (outils `missions_*`, dont la suppression et le dépôt de fichiers vers le bucket admin par la route de dépôt) ne s'ouvre aux jobs d'`agent-os` que par cet ordre |

> ℹ️ **Ouvrir un domaine à `agent-os`** : les workers se connectent à chaque domaine de leur clé, sans ce domaine côté portfolio ils resteraient vivants sans écouter. Ordre :
> 1. Garde globale des écritures (hook `app_write_guard.py` et son entrée de `settings.json` dans la configuration globale de Claude Code) commitée et servie aux workers d'`agent-os` (ADR-009 d'`agent-os`) avant que le domaine leur soit ouvert et avant le merge de la PR du dépôt des skills : les jobs tournent sans demande de permission, sans la garde une écriture passe sans proposition.
> 2. Release du portfolio qui porte le domaine, smoke test MCP authentifié vert (§ Checklist Release).
> 3. Serveur MCP du domaine ajouté sur le poste, nommé comme son domaine (`mcp__<domaine>__<domaine>_*`) : sous un autre nom la garde ne reconnaît pas ses outils.
> 4. Nouvelle clé d'`agent-os` avec le domaine créée dans `/admin/cles-api`, essayée par ce smoke test sur chaque domaine qu'elle porte avant d'être posée.
> 5. `APP_MCP_API_KEY` mise à jour dans l'Environment Dokploy d'`agent-os` avant la release : le worker déjà déployé accepte une clé qui porte plus de domaines que ceux qu'il déclare.
> 6. Release d'`agent-os` selon le `docs/PRODUCTION.md` d'`agent-os` : workers recréés et à l'écoute.
> 7. Ancienne clé d'`agent-os` supprimée.

## Demandes RGPD

Procédure pour une demande reçue sur une personne du Traitement 7, prospection et réseau professionnel ([registre-traitements.md](registre-traitements.md)).

| Droit | Procédure |
|-------|-----------|
| **Accès** (réponse sous 1 mois, exigence CNIL) | Aucun écran dédié : réunir à la main tout ce qui concerne la personne (fiche, actions de prospection, opportunités, entretiens, signaux, conversations de l'assistant qui la citent, nom et poste de contact d'un candidat du sourcing) |
| **Rectification** | Corriger la fiche depuis l'espace admin |
| **Opposition** (art. 21) | Bouton « Ne plus contacter » sur la fiche du lead, à tout moment et sans justification. La fiche est réduite à ce qui identifie la personne et figée, ses signaux sont supprimés, son rôle Contact retiré ; la date d'opposition est posée une seule fois (`Person.optedOutAt`). Une fiche opposée ne se modifie plus et ne se supprime, depuis l'admin comme par un agent (`crm_delete`, sur Proposition acceptée), qu'au terme de ses 3 ans, sous le libellé générique des personnes opposées. Comportement exact : specs `domaine-freelance-crm` 01, 08 et 13 |
| **Effacement** des échanges (art. 17.1.c) | Après l'opposition, bouton « Effacer les échanges » sur la ligne de la fiche dans Leads > Tous : retire les actions de prospection et la place de correspondant d'entretien, date posée une seule fois (`Person.exchangesErasedAt`) |
| **Fin de conservation** | Leads > Tous, filtre « Échéance : Dépassée » : 3 ans après la création ou la dernière réponse hors refus d'un lead actif (à relancer, puis à supprimer sans réponse positive ; un lead dont le dernier échange est un refus se supprime sans relance), 3 ans après `optedOutAt` pour une fiche opposée (bouton Supprimer). Aucune purge automatique : le filtre se consulte à la main. Un agent liste les leads actifs échus par `crm_query` (entité `lead`, filtre `retentionOver`) ; les fiches opposées n'y figurent jamais, elles se suppriment par id une fois les 3 ans échus. Il supprime par `crm_delete`, sur Proposition acceptée, qui dit si une relance est tracée (action de prospection envoyée après la fin de conservation, sans réponse), sauf si le dernier échange est un refus : le registre la demande (Traitement 7, Conservation), l'app ne la vérifie pas. Pendant la conservation il refuse la suppression en donnant le jour de fin, tant que la fiche est opposée, PERDU ou HORS_ICP, ou qu'elle porte une action de prospection, un entretien ou une opportunité apportée (causes dans `src/server/mcp/crm/delete-refusals.ts`) ; l'admin garde la suppression avant terme, sauf d'une fiche opposée. Un contact sans rôle Lead n'a pas d'échéance, il se supprime à sa demande |
| **Sessions d'`agent-os`** | Texte des sessions qui cite la personne (runs, transcripts, questions relayées) : purgé au plus tard 30 jours après la dernière activité de sa conversation ou de sa chaîne de runs, sans suppression ciblée (registre, Traitement 7, Conservation). Messages Telegram qui la citent : à supprimer à la main dans le chat du propriétaire |
| **Conversations de l'assistant** | Messages et réponses (`AssistantConversation`, `AssistantTurn`) qui citent la personne : supprimés à la première lecture de la liste ou d'une conversation qui suit l'échéance `CONVERSATION_RETENTION_DAYS` (`src/lib/assistant/conversations.ts`, durée au registre, Traitement 7, Conservation), sans tâche planifiée. Effacement plus tôt : supprimer la conversation depuis l'assistant |
| **Candidats du sourcing** | Nom et poste du contact (`SourcingCandidate`) : effacés au tri du candidat, gardé ou écarté. Le candidat lui-même, trié ou non, est supprimé à la première création ou au premier tri de candidat qui suit l'échéance `CANDIDATE_RETENTION_MONTHS` (`src/lib/crm/sourcing-candidates.ts`), sans tâche planifiée ni suppression ciblée |
| **Journal des demandes** | Date de la demande, nature, réponse, date de l'effacement le cas échéant. Tenu hors de ce dépôt, dans une note privée, parce qu'il contient des noms |

## Security Headers

Configurés dans `next.config.ts` (`poweredByHeader: false` activé, retire `X-Powered-By: Next.js`).

| Header | Valeur | Rôle |
|--------|--------|------|
| `X-Frame-Options` | `DENY` | Protection clickjacking |
| `X-Content-Type-Options` | `nosniff` | Empêche le MIME sniffing |
| `X-XSS-Protection` | `0` | Désactivé, CSP prend le relais (le filtre natif peut introduire des failles) |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Limite la fuite d'URL vers les sites externes |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()`, `microphone=(self)` sous `/admin` | Désactive les APIs navigateur inutilisées, sauf le micro de la dictée de l'admin |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` | Force HTTPS sur 1 an |
| `Content-Security-Policy` | Politique complète ci-dessous | Whitelist des origines autorisées, protection XSS |

```
default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';
img-src 'self' data: https:; frame-src https://calendly.com https://*.calendly.com;
connect-src 'self' https://*.calendly.com https://o<org-id>.ingest.de.sentry.io;
font-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'
```

> ℹ️ **Ce que la politique concède, et à qui** : `frame-src` n'ouvre que Calendly, dont le widget est embarqué sur `/contact` et n'est chargé qu'après consentement. `connect-src` ouvre Calendly et l'ingestion Sentry (organisation `<org>`, région européenne `de.sentry.io`). `'unsafe-inline'` sur `script-src` et `style-src` est la contrepartie du rendu Next sans nonce. `img-src https:` reste large pour les images distantes. En dev seulement, `script-src` gagne `'unsafe-eval'` (HMR). Toute origine tierce ajoutée plus tard (Umami) doit être déclarée explicitement, sans quoi elle est bloquée en silence côté navigateur.

> ⚠️ **En production, Traefik réécrit `Strict-Transport-Security`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy` et `Permissions-Policy`** (middleware `security-headers@file` du point d'entrée, relevé du 2026-09-21). `next.config.ts` porte les mêmes valeurs, en fallback, sauf `Permissions-Policy` : il pose `microphone=()` sur le site et `microphone=(self)` sous `/admin` seulement (tableau ci-dessus), là où Traefik sort `geolocation=(), microphone=(self), camera=()` sur toutes les pages, dans cet ordre. Repassé à `microphone=()` par Traefik, il couperait la dictée de l'admin.

> ✅ **Vérifier après chaque modification de `next.config.ts` ou du middleware Traefik** : `curl -I https://thibaud-geisler.com/fr` et comparer aux valeurs de ce tableau, sauf `Permissions-Policy` : en production, elle se compare à la valeur de Traefik ci-dessus
> ❌ **Ne pas désactiver HSTS ou CSP en production**, même temporairement

## CORS

Aucune politique CORS : le site sert ses propres pages et ses Server Actions, la route MCP (`/api/mcp/<domaine>`) et la route de dépôt de fichiers (`PUT /api/mcp/uploads/<jeton>`) des agents hors navigateur. Next.js protège déjà les Server Actions en comparant `Origin` et `Host`. Les deux routes valident elles-mêmes `Origin` contre l'hôte de `NEXT_PUBLIC_SITE_URL` : présent et étranger, ou `null`, il reçoit `403`, absent il est servi. À définir le jour où un client navigateur externe apparaîtrait.

## Rate Limiting

| Endpoint / Scope | Limite | Fenêtre | Mécanisme |
|-----------------|--------|---------|-----------|
| Formulaire contact (Server Action) | 5 requêtes | 10 min | Fenêtre glissante par IP, en mémoire (`src/lib/rate-limiter.ts`, cap 1000 clés). Dépassement → event `rate_limit:exceeded` en `warn` |
| Route MCP (`/api/mcp/<domaine>`), par IP | 120 requêtes | 1 min | Fenêtre glissante par IP, en mémoire (`src/lib/rate-limiter.ts`), avant toute lecture en base. IP = première entrée de `X-Forwarded-For`, fiable derrière Traefik ; sans cet en-tête (réseau Docker interne d'`agent-os`), toutes les requêtes partagent le seau `unknown`. Remis à zéro à chaque redéploiement. Dépassement → `429` avec `Retry-After`, event `rate_limit:exceeded` (`limit: "ip"`) |
| Route MCP, par clé d'API | 1000 requêtes acceptées | Cumul remis à zéro après 1 h sans requête acceptée | Plugin `@better-auth/api-key` (`src/lib/auth.ts`), réglage copié dans chaque clé à sa création : une clé existante garde le sien. Dépassement → `429` avec `Retry-After` (`src/server/mcp/authenticate.ts`), event `rate_limit:exceeded` (`limit: "key"`). Mécanique du plugin (cumul, `tryAgainIn`) : [knowledges/better-auth.md](knowledges/better-auth.md) § Clés d'API |
| Route de dépôt (`PUT /api/mcp/uploads/<jeton>`), par IP | 30 requêtes | 1 min | Fenêtre glissante par IP, clé `mcp-upload:<ip>`, même mécanisme et mêmes réserves que la route MCP. Aucune clé d'API ne la précède : le jeton de l'adresse est le seul justificatif, d'où un seuil plus bas. Dépassement → `429` avec `Retry-After`, ticket intact |
| Webhook GitHub (`POST /api/webhooks/github`), par IP | 120 requêtes | 1 min | Fenêtre glissante par IP, clé `github-webhook:<ip>`, même mécanisme et mêmes réserves que la route MCP, avant toute lecture du corps. Dépassement → `429` avec `Retry-After`, livraison à renvoyer (§ Webhook GitHub) |
| Domaine, toutes routes | 600 requêtes, rafale 200 | 1 min | Middleware Traefik `rate-limit-strict@file`, posé sur le domaine, par IP source (IPv6 regroupées par `/64`). Dépassement → `429` |
| Défaut du VPS, tous sites | 3000 requêtes, rafale 1000 | 1 min | Middleware Traefik `rate-limit@file`, posé sur le point d'entrée `websecure` |

> ⚠️ **Ne jamais référencer `rate-limit@file` sur le domaine** : le point d'entrée l'applique déjà, traversé deux fois il compterait double. Les deux couches Traefik se cumulent, la plus stricte l'emporte. Repère de réglage : une page du site demande 49 requêtes (mesuré le 2026-09-20).

> **Chatbot (post-MVP)** : son quota ne se fixe pas ici. La route ne vivra pas dans ce dépôt mais dans le service `portfolio-chatbot`, c'est sa propre documentation d'exploitation qui la portera ([ADR-014](adrs/014-rate-limiting-chatbot.md) pour la décision).

## Webhook GitHub

La GitHub App d'`agent-os` envoie l'événement « Pull request » à `POST /api/webhooks/github`, en `application/json`. Réponses, sans corps : `204` (enregistré ou ignoré), `400` (corps signé illisible), `401` (signature absente ou fausse), `413` (corps au-delà de 1 Mio), `429`. La raison se lit au log (`github_webhook:*`).

**Livraison manquée** (site arrêté, `401`, `429`) : GitHub ne renvoie rien de lui-même et ne permet de renvoyer que les livraisons des 3 derniers jours ([documentation](https://docs.github.com/en/webhooks/testing-and-troubleshooting-webhooks/redelivering-webhooks), relevé le 2026-12-23).

1. GitHub → Settings → Developer settings → GitHub Apps → l'App d'`agent-os` → Edit → Advanced → livraison en échec → Redeliver. L'ordre des renvois ne compte pas : un événement plus ancien que l'état enregistré est ignoré.
2. Au-delà de 3 jours : déplacer les cartes à la main. Seule l'ouverture d'une pull request créée par un run se rattrape sans geste, à la fin de ce run.

## Taille des requêtes

Un seul plafond de fichier pour toute l'app : `MAX_FILE_BYTES` (**32 Mio**, `src/lib/file-limits.ts`), aligné sur celui de l'ADR-017 d'`agent-os`, lui-même sur la limite de 32 Mo d'une requête PDF de Claude (décision du 2026-12-15). Il vaut pour les assets admin, les pièces de mission, les pièces jointes de l'assistant et le dépôt des agents, seuls les formats acceptés varient par cible. Le corps HTTP brut d'une requête qui porte un fichier ajoute l'overhead multipart : `MAX_REQUEST_BODY_BYTES` (plafond plus 1 Mio) fixe `serverActions.bodySizeLimit` et `proxyClientMaxBodySize` dans `next.config.ts`, contre 1 Mo et 10 Mo par défaut. Sans cette marge, un fichier proche du plafond subirait le rejet générique du framework au lieu du message du plafond. Ces deux réglages sont globaux : une requête publique (formulaire de contact) peut donc porter ce plafond, mis en mémoire avant son refus. Risque accepté : site mono-utilisateur, contact limité en débit.

Les types de fichiers viennent d'un catalogue unique (`src/lib/file-types.ts`) : une entrée par extension (type MIME, preuve sur les octets, service `inline` ou `attachment`, lecture par Claude), chaque destination en déclare un sous-ensemble. Tout dépôt prouve les octets avant d'écrire (`src/server/file-proof.ts`) et refuse un fichier dont les octets ne sont pas ceux de son extension. Les pièces jointes de l'assistant font exception : relayées en flux, elles ne sont pas lues ici, `agent-os` en vérifie les octets. Le SVG n'est servi nulle part : absent des assets, il n'entre que dans le logo d'entreprise, rendu en PNG sans charger de ressource externe.

Les pièces jointes de l'assistant ne passent pas par une Server Action : `POST /admin/api/attachments` relaie le corps brut en flux vers `POST /attachments` d'`agent-os`, sans le lire en mémoire. Plafond `ATTACHMENT_LIMITS` (`src/lib/assistant/attachments.ts`, égal à `MAX_FILE_BYTES`), contrôlé par la saisie, refusé d'emblée par la route sur un `Content-Length` supérieur, borné aussi par `agent-os`. La route sort du matcher de `src/proxy.ts` : Next met en tampon en mémoire le corps de toute requête qui traverse le proxy (`proxyClientMaxBodySize`), là où la route le relaie en flux. Elle vérifie donc la session elle-même (`getCurrentUser()` en tête).

Le PDF d'un CRA se télécharge par `GET /admin/api/activity-reports/[id]/pdf`, fabriqué en mémoire à chaque appel : `@react-pdf/renderer` met le contenu en page avec les captures Présence et Temps dans le corps (`sharp` convertit une WebP et écarte une image qu'il ne décode pas), `@cantoo/pdf-lib` ajoute en annexe les autres relevés et pose le pied de page. Tous sont lus dans `portfolio-admin` (`MAX_FILE_BYTES` chacun). Rien n'est stocké ni mis en cache (`Cache-Control: no-store`). Les polices Geist (`src/lib/seo/fonts/`, Regular et SemiBold, droites et italiques) sont lues sur le disque de l'image et embarquées dans le PDF, aucun appel réseau. Pas de corps de requête : la route reste dans le matcher de `src/proxy.ts` et revérifie la session. Un relevé PDF chiffré ou corrompu, ou une capture illisible, devient une page d'avertissement en annexe (log `warn` `activity_report_pdf:attachment_unreadable` ou `activity_report_pdf:capture_unreadable`), jamais une erreur 500.

`PUT /api/mcp/uploads/<jeton>` (dépôt d'un fichier par un agent) sort aussi du matcher et lit le corps en flux, plafonné. Refus avant consommation du ticket, qui reste utilisable : `411` sans `Content-Length`, `413` au-delà de `MAX_FILE_BYTES`. Après consommation, tout refus brûle le ticket : `413` au-delà du maximum annoncé au ticket, ou d'un corps plus long que son `Content-Length`, `400` d'un corps plus court, `415` si le contenu réel n'est pas le type annoncé (l'en-tête `Content-Type` est ignoré), `422` si la cible refuse le fichier, `404` si elle a disparu. Un ticket inconnu, expiré ou déjà utilisé répond `404`.

## Domaine & Redirection

`www.thibaud-geisler.com` redirige vers `thibaud-geisler.com` via un middleware Traefik custom (`redirect-www-to-apex`, depuis le 2026-09-04), le domaine principal restant l'unique adresse indexée. Config et procédure : [knowledges/dokploy.md § Middleware Traefik custom](knowledges/dokploy.md#middleware-traefik-custom-redirection-www).

> ✅ **Vérifié le 2026-09-04** : `curl -IL https://www.thibaud-geisler.com/` → `308 Permanent Redirect` vers `https://thibaud-geisler.com/` (Traefik `permanent: true` répond 301 en GET, 308 sur les autres méthodes dont `HEAD`, celle utilisée par `curl -I`)

## Dépendances

| Outil | Scope | Fréquence | Config |
|-------|-------|-----------|--------|
| Dependabot | `npm`, `github-actions`, `docker` (le `FROM` du Dockerfile) | Mensuelle, sécurité à l'alerte | [.github/dependabot.yml](../.github/dependabot.yml) : PRs de version vers `develop`, mineures et patchs groupés en une PR `minor-patch`, majeures isolées ; PRs de sécurité vers `main`, retitrées `fix(deps):` pour livrer (`docker` exclu) |
| `pnpm audit` | Vulnérabilités des dépendances | À chaque CI complète (PR de code), et en local par `just audit` | Seuil `--audit-level=high`, **non bloquant** en CI (`continue-on-error`) : un step suivant émet un `::warning::` visible dans le résumé du run quand il échoue, il n'arrête pas le pipeline |

> ⚠️ **Les PRs Dependabot de version visent `develop`** : elles n'atteignent la production qu'au prochain merge d'epic. Les PRs de sécurité visent `main` directement.

> Hors Dependabot : `compose.override.yaml`, l'image PostgreSQL du service container de `ci.yml`, `devEngines.runtime`, les images de runner, le script actionlint de `ci.yml`, la version de zizmor et le `minimum-version` du Justfile.

> ⚠️ **pnpm refuse en install figée toute version plus jeune que le `minimumReleaseAge` de `pnpm-workspace.yaml`**, en CI comme dans le Dockerfile. Le cooldown de Dependabot, de même durée, en protège ses PRs de version, pas ses PRs de sécurité : une CI rouge se relance une fois le délai passé. Une montée manuelle trop récente laisse des `minimumReleaseAgeExclude` dans `pnpm-workspace.yaml`, à retirer avant de pousser (détail : [knowledges/pnpm.md](knowledges/pnpm.md)).

---

# 📊 Observabilité

## Stack Monitoring

| Outil | Usage | Accès |
|-------|-------|-------|
| Dokploy Logs | Logs applicatifs stdout (Pino) en temps réel | Compose `Portfolio-app` → onglet Logs |
| Dokploy Deployments | Historique des déploiements et de leurs logs | Compose `Portfolio-app` → onglet Deployments |
| UptimeRobot | Sonde HTTP sur `/api/health` toutes les 5 min, depuis l'extérieur du VPS | Alerte email à `contact@`, au changement d'état uniquement |
| Sentry | Erreurs applicatives (serveur, edge, navigateur) + tracing des routes, pages et queries Prisma. Spans des Server Actions absents sous Turbopack, non revalidé en `11.23.0` : [knowledges/sentry.md](knowledges/sentry.md#bundler-et-incidents-connus). Remontée vérifiable par `GET /admin/api/sentry-test`, connecté à l'espace admin : l'issue créée doit pointer sur `src/app/admin/(protected)/api/sentry-test/route.ts` | [sentry.io](https://sentry.io), organisation `<org>` |

## Métriques Clés

Seuils sur ce qui est réellement observable avec la stack actuelle : sonde externe et lecture des logs. Les cibles de performance (LCP, TTFB…) n'ont pas de seuil d'alerte et vivent en § Performance.

| Métrique | Seuil Warning | Seuil Critical | Mesure |
|----------|---------------|----------------|--------|
| Disponibilité du service | < 99% sur 24h | Service down | Sonde externe sur `/api/health` |
| Taux d'erreur applicative | > 1% des events | > 5% | Filtre `"level":"error"` dans les logs |
| Échecs envoi email (SMTP) | > 2 erreurs/heure | > 10 erreurs/heure | Event `email:failed` |
| Rate limit formulaire déclenché | > 5 fois/heure | > 20 fois/heure | Event `rate_limit:exceeded` |

> ⚠️ **Ces seuils ne sont comptés par personne** : aucun outil n'agrège les logs ni ne calcule de taux. Ils se vérifient à la lecture, dans l'onglet Logs, quand on a une raison de regarder.

> ℹ️ **Sentry, seconde source pour les routes/queries tracées** : `duration_ms` sur l'event `email:sent` reste la mesure de référence de la Server Action de contact (§ Logging). Sentry ajoute une transaction par requête pour les routes, pages et queries Prisma tracées, mais pas pour la Server Action elle-même : voir [knowledges/sentry.md](knowledges/sentry.md#instrumentation-des-server-actions).

## Alertes

| Alerte | Condition | Canal |
|--------|-----------|-------|
| Site injoignable | `/api/health` ne répond pas `200` depuis l'extérieur | Sonde externe (email) |
| Échec de build | Build de déploiement en erreur | Notification Dokploy (email), option `appBuildError` |
| Container `unhealthy` | Healthcheck en échec 3 fois de suite | Aucune notification : Dokploy n'émet rien sur l'état d'un container. Détecté par la sonde externe |
| Erreur BDD répétée | `PrismaClientInitializationError` ou code `P1001` dans les logs du container | Vérification manuelle : Database `portfolio-db` → onglet Logs |
| Échec SMTP répété | > 3 events `email:failed` consécutifs | Vérification manuelle : credentials SMTP IONOS |

> ⚠️ **Une alerte émise depuis le VPS ne survit pas à la panne du VPS** : les notifications Dokploy partent de la machine surveillée, par son propre SMTP. VPS éteint, réseau coupé ou Traefik cassé, aucun mail ne part et l'incident reste invisible. C'est la raison d'être de la sonde externe : elle seule observe le service depuis l'extérieur.

> ℹ️ **Un déploiement déclenche une alerte** s'il tombe sur un contrôle : le recreate du container coupe le service le temps du démarrage (§ CI/CD & Déploiement). Un « DOWN » suivi d'un « UP » peu après, autour d'une mise en production, n'est pas un faux positif : c'est la coupure réelle, mesurée.

---

# 📝 Logging

## Format

### Structure

JSON structuré via Pino (`src/lib/logger.ts`), une ligne par événement sur stdout, capturée par Docker et lisible dans l'onglet Logs du Compose. `pino-pretty` n'est actif qu'en dev : en production, le format ci-dessous est celui qu'on lit dans Dokploy.

```json
{"level":"info","time":"2026-09-03T18:09:24.189Z","service":"thibaud-geisler-portfolio","action":"submitContact","requestId":"b4c784fb-398b-44b9-aa06-34564c598fd7","ip_hash":"7a42ebba","event":"email:sent","has_company":true,"message_length":312,"duration_ms":1180}
```

> **Champs communs à toute ligne** : `level` en label texte (jamais le code numérique Pino), `time` en ISO 8601 UTC, `service` constant, puis les bindings du child logger créé par Server Action, par requête MCP (`action: "mcp"`) ou par événement GitHub (`action: "githubWebhook"`) : `action`, `requestId` (corrèle toutes les lignes d'une même soumission ou requête) et `ip_hash` (8 premiers hex du SHA-256 salé de l'IP, cf. `IP_HASH_SALT`). `event` nomme l'événement métier, préfixé par domaine.

> **Champs propres à l'event** (exemples, `grep "event":"<nom>"` pour la liste réelle) : `email:sent` → `has_company`, `message_length`, `duration_ms` (durée de l'appel SMTP) ; `rate_limit:exceeded` → `retryAfterSeconds`, et `limit` (`ip` ou `key`) sur la route MCP et le webhook GitHub ; `email:failed` → `err` ; `calendly:url_missing` → `locale` ; `mcp:request` → `domain`, `keyId`, `era` (`legacy` ou `modern`, révision MCP du client) ; `mcp:rejected` → `reason` (`origin`, `unknown_domain`, `no_key`, `invalid_key`, `forbidden`) ; `mcp:upload_ticket_issued` → `target` (cible du dépôt) ; `mcp:upload_stored` → `key` (clé R2 écrite) ; `mcp:upload_rejected` → `reason` (`origin`, `length_required`, `too_large`, `ticket_unusable`, `length_mismatch`, `type_mismatch`, `target_gone`, `file_rejected`) ; `github_webhook:received` → `repo`, `number` et `cards` (cartes rattachées) ; `github_webhook:ignored` → `reason` (`event`, `action`, `fork`, `base_branch`, puis avec `repo` et `number` : `repo_not_followed`, `no_card`, `outdated`) ; `github_webhook:rejected` → `reason` (`too_large`, `signature`, `unreadable`), jamais le corps ni la signature ; `agent_job:*` → `job` (valeur de l'enum `CrmJob`, `prisma/schema.prisma`) et `runId` (id du run d'`agent-os`) sur `launched` (plus `target` : `company`, `person`, `candidate`, `mission` ou `page`, jamais un id), `answered` (`job` à `null` quand le run n'a pas d'enregistrement `CrmJobRun`), `decided` (plus `decision` : `approve` ou `deny`, `job` à `null` de même), `stopped` (plus `outcome` : `interrupted`, `abort_requested` ou `already_finished`, `job` à `null` de même) et `followed_up` (`runId` : celui de la suite créée) ; `job` et `reason` (`run_active`, refus de la fiche ciblée ou code d'erreur d'`agent-os`) sur `launch_failed`, sans `runId` ; `job` et `reason` (mêmes valeurs que `launch_failed`) sur `follow_up_refused`, sans `runId` ; `reason` seul (code d'erreur du tri) sur `candidate_triage_failed` ; `launched` et `failed` (ajouts de lead lancés, refusés) sur `candidates_kept` ; `dropped` (candidats écartés) sur `candidates_dropped` ; `target` (`company`, `person`, `mission`, `page` ou `active-runs`, la lecture en cause), `failed` et `total` (runs illisibles, runs lus) sur `last_runs_unavailable`, sans `job` ni `runId` ; `assistant:message_sent` → `conversationId`, `runId` et `newSession` (`true` quand `agent-os` a ouvert une nouvelle session : l'assistant repart sans le contexte de la conversation) ; `assistant:turn_settled` → `runId` et `outcome` (valeur de l'enum `AssistantTurnOutcome`, `prisma/schema.prisma`) ; `assistant:turn_stopped` → `runId` et `outcome` (`interrupted`, `abort_requested` ou `already_finished`), émis aussi par la suppression d'une conversation dont un tour est actif ; `assistant:replay_interrupted` → `runId` et `err` (erreur réseau qui a coupé la relecture) ; `assistant:conversation_deleted` → `conversationId` ; `assistant:conversation_delete_failed` → `conversationId`, `runId` et `cause` (code d'erreur de l'arrêt) quand le tour actif ne peut pas être arrêté, `err` sur une erreur de suppression inconnue ; `assistant:conversations_expired` → `count` ; `agent_os:attachment_upload_failed` → `code` (code d'erreur du client `agent-os`) et `status` (statut HTTP d'`agent-os`, absent sans réponse), jamais le nom du fichier ; `agent_os:transcription_unavailable` → `requestId` (id de la requête chez `agent-os`) ; `agent_os:transcription_failed` → `code`, `status` et `reason` (code d'erreur d'`agent-os`, absent hors refus), jamais l'audio ni le texte ; `agent_os:relay_interrupted` → `cause` (nom de l'erreur réseau) ; `agent_os:relay_failed` → `err` ; `agent_os:relay_unavailable` → `code` et `status`, comme `attachment_upload_failed` ; `agent_os:unreachable` → `cause` (nom de l'erreur) et `path` (chemin appelé, sans query) ; `agent_os:event_skipped` → `reason` (`missing_id`, `invalid_json`, `unknown_kind` ou `invalid_event`), `eventId` et `kind`, jamais le `data` de l'événement.

> **Les events émis hors Server Action** (ex. `calendly:url_missing`, au rendu de la page contact quand `NEXT_PUBLIC_CALENDLY_URL_<LOCALE>` manque) ne portent ni `action`, ni `requestId`, ni `ip_hash` : inutile de chercher à les corréler à une soumission. C'est le cas de `agent_job:last_runs_unavailable`, émis par la lecture des derniers runs (listes des entreprises et des leads, bouton d'un job de page ou de mission, panneau des runs en cours), ainsi que de `agent_os:attachment_upload_failed`, `agent_os:transcription_unavailable`, `agent_os:transcription_failed`, `agent_os:relay_interrupted`, `agent_os:relay_failed` et `agent_os:relay_unavailable`, qui portent le binding `route`, de `assistant:turn_settled`, `assistant:replay_interrupted` et `assistant:conversations_expired`, écrits par le logger du module (règlement d'un tour, purge à la lecture des conversations) même quand une Server Action les déclenche, et de `agent_os:unreachable` et `agent_os:event_skipped`, écrits par le logger racine, sans aucun binding. Les events de la route MCP portent leurs propres bindings (`action: "mcp"`). La route de dépôt ajoute `domain` et `keyId` (la clé émettrice, lue dans le ticket) à toute ligne écrite après la consommation du ticket. Le jeton de l'adresse de dépôt ne figure dans aucune ligne ni aucun message d'erreur de l'application : avant la consommation, la ligne n'a pas de `keyId`. Il n'apparaît pas non plus dans Sentry : une exception non gérée de la route (`request:unhandled_error`) et tout event, transaction ou log Sentry le portent masqué en `[ticket]` (`redactUploadTicket`, `src/lib/sentry-scrub.ts`). Les logs d'accès du reverse proxy portent en revanche le chemin de la requête, jeton compris : il est à usage unique et vaut 10 minutes.

Un échec porte l'erreur sérialisée par Pino, et `msg` y reprend `err.message` recopié par le sérialiseur. Le seul autre event à porter un `msg` est `calendly:url_missing`, dont le message est passé explicitement à l'appel.

```json
{"level":"error","time":"2026-09-03T18:09:24.197Z","service":"thibaud-geisler-portfolio","action":"submitContact","requestId":"b4c784fb-398b-44b9-aa06-34564c598fd7","ip_hash":"7a42ebba","err":{"type":"Error","message":"connect ECONNREFUSED 10.0.0.5:587","stack":"…","code":"ECONNREFUSED"},"event":"email:failed","msg":"connect ECONNREFUSED 10.0.0.5:587"}
```

> ⚠️ **Prisma ne passe pas par Pino** : `src/lib/prisma.ts` active son propre `log: ['warn', 'error']`, qui sort en texte natif non JSON. Une erreur de connexion BDD ne se cherche donc pas avec un filtre `"level":"error"`.

> ⚠️ **Better Auth ne passe pas non plus par Pino** : chaque refus d'une clé MCP (inconnue, expirée, rate limit) écrit en texte natif une ligne « Failed to validate API key ». Elle ne signale donc pas une panne de base, qui répond elle aussi `401` (`mcp:rejected`, raison `invalid_key`) comme une clé fausse : la panne se lit sur `/api/health`.

## Niveaux

| Level | Usage |
|-------|-------|
| `debug` | Développement local uniquement (défaut en dev, jamais en production) |
| `info` | Événements normaux : `email:sent`, `honeypot:caught` (soumission piégée, réponse volontairement `ok`), `calendly:event_scheduled`, `mcp:request`, `mcp:upload_ticket_issued`, `mcp:upload_stored`, `github_webhook:received`, `github_webhook:ignored`, `agent_job:launched`, `agent_job:answered`, `agent_job:decided`, `agent_job:stopped`, `agent_job:followed_up` (actions du fil d'un job, chacune après l'accord d'`agent-os`), `agent_job:candidates_kept` (un event par action « Garder la sélection », avec le compte des ajouts de lead lancés et refusés), `agent_job:candidates_dropped` (un event par action « Écarter »), `assistant:message_sent`, `assistant:turn_stopped`, `assistant:conversation_deleted` (actions de l'assistant de l'admin), `assistant:turn_settled` (réponse d'un tour écrite en base, une seule fois par run), `assistant:conversations_expired` (conversations supprimées 30 jours après leur dernier message, à la lecture de la liste ou d'une conversation) |
| `warn` | Dégradé non bloquant : `rate_limit:exceeded`, `mcp:rejected` (requête MCP refusée avant le SDK), `mcp:upload_rejected` (dépôt refusé, avec sa `reason`), `github_webhook:rejected` (événement refusé ; répété avec la raison `signature` : le secret diffère de celui de la GitHub App), `asset:orphan_delete_failed` (nettoyage des fichiers orphelins d'une suppression ou d'un remplacement de couverture en échec, avec `err` : l'enregistrement est déjà modifié, le fichier reste dans R2), `calendly:url_missing` (variable d'environnement manquante, la page rend un placeholder), `agent_job:launch_failed` (lancement refusé : run déjà actif, fiche disparue ou en opposition, quota, `agent-os` injoignable), `agent_job:follow_up_refused` (suite d'un run refusée, mêmes causes que `launch_failed`), `agent_job:candidate_triage_failed` (ajout de lead lancé pour un candidat gardé mais tri vers « gardé » en échec : le candidat reste à trier), `agent_job:last_runs_unavailable` (état de run absent pour les cibles dont `agent-os` ne répond pas : glyphe d'état des listes, bouton d'un job de page ou de mission, panneau des runs en cours, dont la route répond alors `503` et qui garde sa dernière lecture ; un seul event par lecture), `assistant:replay_interrupted` (relecture du flux d'un run coupée par le réseau : le tour reste non réglé, la lecture suivante le réglera), `agent_os:transcription_unavailable` (transcription non configurée chez `agent-os` : `LLM_OPENROUTER_TRANSCRIPTION_MODEL` absent de son environnement Dokploy, clé OpenRouter refusée ou crédit épuisé ; le repli de la dictée reste coupé jusqu'au rechargement de la page), `agent_os:relay_interrupted` (flux d'un run coupé par le réseau pendant le relais vers le navigateur, qui reprend par `Last-Event-ID`), `agent_os:unreachable` (appel d'`agent-os` en échec réseau ou délai dépassé), `agent_os:event_skipped` (événement d'un flux d'`agent-os` ignoré parce qu'illisible ou de nature inconnue) |
| `error` | Échec bloquant : `email:failed` (SMTP injoignable ou refus), `request:unhandled_error` (exception non gérée d'un rendu serveur, captée par `onRequestError` dans `src/instrumentation.ts`), `mcp:handler_error` (erreur levée dans le handler MCP), `mcp:upload_failed` (émission d'un ticket de dépôt en échec interne), `assistant:conversation_delete_failed` (suppression d'une conversation en échec), `agent_os:attachment_upload_failed` (dépôt d'une pièce jointe refusé par `agent-os` pour une autre raison que la taille ou le format, ou réponse hors contrat ; une pièce retirée en cours d'envoi ne l'émet pas), `agent_os:transcription_failed` (transcription d'une dictée refusée ou en échec chez `agent-os`, réponse hors contrat ; une dictée annulée ne l'émet pas), `agent_os:relay_failed` (erreur inattendue pendant le relais du flux d'un run vers le navigateur, flux coupé en erreur), `agent_os:relay_unavailable` (ouverture du flux refusée ou impossible chez `agent-os`, réponse `502` ; ni un abandon du navigateur ni un run inconnu `404` ne l'émettent) |

## Rétention

| Env | Rétention | Gestion |
|-----|-----------|---------|
| development | Terminal local, pas de rétention | - |
| production (app) | Fenêtre glissante d'environ 100 Mo | En place dans `compose.yaml` : driver `json-file`, `max-size: "20m"`, `max-file: "5"` |
| production (Database) | Environ 30 Mo | Hérité du défaut posé dans `/etc/docker/daemon.json` du VPS (`json-file`, `max-size: "10m"`, `max-file: "3"`), qui s'applique à tout container sans config explicite. Relevé du 2026-09-04 |

> ℹ️ **Dokploy ne fait pas la rotation** : son cron de nettoyage quotidien ne touche qu'à ses propres logs de déploiement, pas aux logs Docker des services. Deux mécanismes bornent le reste : le `json-file` déclaré dans `compose.yaml` pour l'app, et le défaut de `/etc/docker/daemon.json` pour tout container qui n'en déclare aucun.

> ⚠️ **Le driver `json-file` ne borne que le volume** : ses options sont `max-size`, `max-file`, `compress`, `labels`, `labels-regex`, `env`, `env-regex`, il n'a pas de `max-age`. La borne temporelle est assurée par `/etc/logrotate.d/docker-containers` sur le VPS (quotidien, 180 archives, `copytruncate`, `dateext`), déclenché par `logrotate.timer`. **Cette configuration ne vit pas dans le dépôt** : la revérifier après toute réinstallation de la machine (§ Perte VPS Totale). Finalité RGPD : [registre-traitements.md](registre-traitements.md)

## Règles Logging

### Règles

- ✅ **Un child logger par Server Action** (`createActionLogger`) : toutes les lignes d'une soumission partagent `action`, `requestId` et `ip_hash`, seul moyen de reconstituer un parcours dans un flux Dokploy
- ✅ **Logger les appels SMTP** : succès et échec, avec des métadonnées non personnelles seulement (`has_company`, `message_length`). Le destinataire est `MAIL_TO`, constant, il n'apporte rien au log
- ✅ **`err` en premier argument** (`log.error({ err, event })`) : Pino sérialise `type`, `message`, `stack` et le code d'erreur
- ✅ **Redaction active** dans la config du logger : `*.password`, `*.pass`, `*.secret`, `*.token`, `*.key`, `req.headers.authorization`, `req.headers.cookie` remplacés par `[REDACTED]`. Filet de sécurité, pas une autorisation à logger des objets sensibles

### Anti-Patterns

- ❌ **Ne jamais logger de secrets** : `SMTP_PASS`, `DATABASE_URL`, `IP_HASH_SALT`, `SENTRY_AUTH_TOKEN`, `R2_ASSETS_SECRET_ACCESS_KEY`, `R2_ADMIN_SECRET_ACCESS_KEY`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_SECRET`
- ❌ **Ne jamais logger le contenu des messages de contact** ni l'identité de l'émetteur (nom, email, société), ni `ADMIN_EMAIL` (seul élément identifiant la cible d'une tentative d'accès) : données personnelles, RGPD
- ❌ **Ne jamais logger le texte d'une réponse ni d'une demande de suite à un job** : les events `agent_job:*` ne portent que le job, la nature de la cible, l'id du run, des comptes et un code, jamais le nom ni la société d'un lead, d'un candidat ou d'une entreprise. Ce texte peut citer une personne (registre, Traitement 7)
- ❌ **Ne jamais logger le texte d'un message ni d'une réponse de l'assistant, ni le nom d'une pièce jointe** : les events `assistant:*` ne portent que des ids (conversation, run), une issue et des comptes. Une conversation peut citer un lead (registre, Traitement 7)
- ❌ **Ne jamais logger une clé d'API ni le bearer d'une requête MCP** : seulement `keyId`. Une clé fuitée ouvre ses domaines jusqu'à sa révocation
- ❌ **Ne jamais logger une IP en clair** : toujours le hash salé tronqué (`hashIp`). Un hash d'IP non salé se casse par force brute, l'espace IPv4 étant fini

---

# 🚨 Incident Response

## Sévérités

| Sévérité | Définition | Exemples | Response Time | Action |
|----------|------------|----------|---------------|--------|
| 🔴 P1 : Critique | Site complètement indisponible ou fuite de données | Page 500 pour tous > 5 min, secrets exposés en logs | < 30 min | Intervention immédiate, rollback si nécessaire |
| 🟡 P2 : Majeur | Fonctionnalité critique dégradée | Formulaire contact KO, pages projets inaccessibles | < 4h | Correction prioritaire dans la journée |
| 🟢 P3 : Mineur | Dégradation cosmétique ou partielle | Typo, style cassé, feature non-critique inaccessible | < 48h | Inclure dans le prochain déploiement |

## Investigation Checklist

Avant de déployer un fix, diagnostiquer la cause. Tout se fait depuis le dashboard Dokploy, projet `Portfolio` :

1. **Logs applicatifs** → Compose `Portfolio-app` → onglet Logs → filtrer `"level":"error"` → lire autour du timestamp de l'incident
2. **État du service** → même écran : le Compose est-il up, a-t-il redémarré ? Un container qui crash-loop se voit dans les logs de démarrage
3. **Base de données** → Database `portfolio-db` → onglet Logs : Postgres et les erreurs Prisma d'initialisation y sortent en texte natif, pas en JSON Pino
4. **Dernier déploiement** → Compose `Portfolio-app` → onglet Deployments : quel tag a précédé l'incident ?
5. **Rollback** si la cause est la dernière version déployée → voir § CI/CD & Déploiement > Rollback

> ℹ️ **En SSH sur le VPS**, ne jamais écrire un nom de container en dur : le Compose suffixe ses services (`-nextjs-1`) et la Database Dokploy tourne en Swarm avec un identifiant de tâche qui change à chaque redémarrage. Résoudre par nom partiel : `docker ps -qf name=portfolio-`. Détail du fonctionnement Dokploy : [knowledges/dokploy.md](knowledges/dokploy.md).

## Contacts

| Rôle | Nom | Canal | Disponibilité |
|------|-----|-------|---------------|
| Owner & On-call | Thibaud Geisler | Email IONOS | P1 : immédiat, P2/P3 : heures ouvrées |

## Post-mortem Template

```markdown
## Incident: <titre>
**Date**: <date>
**Durée**: <durée>
**Sévérité**: <P1 | P2 | P3>

### Timeline
- HH:MM - Détection de l'incident
- HH:MM - Début de l'investigation
- HH:MM - Identification de la root cause
- HH:MM - Déploiement du fix
- HH:MM - Résolution confirmée

### Root Cause
<Description technique précise de la cause racine>

### Impact
<Pages/fonctionnalités impactées, durée, visiteurs potentiellement affectés>

### Actions
- [ ] <Action corrective immédiate>
- [ ] <Action préventive à long terme>
- [ ] <Amélioration du monitoring/alerting si applicable>
```

---

# 💾 Backup & Recovery

## Stratégie Backup

**En place**, mécanisme natif Dokploy (`pg_dump` puis transfert rclone), sans script ni cron sur le VPS, destination `r2 portfolio-backups` (nom relevé dans Dokploy le 2026-09-21). Une restauration d'essai a été réalisée et validée le 2026-09-20, et Healthchecks surveille le silence : une sauvegarde qui ne se signale pas déclenche une alerte. Marche à suivre pour recréer la configuration : [knowledges/dokploy.md](knowledges/dokploy.md).

| Ressource | Mécanisme | Fréquence | Rétention | Localisation |
|-----------|-----------|-----------|-----------|--------------|
| PostgreSQL | Backup natif Dokploy (Database → Backups) | Quotidien, à minuit (`0 0 * * *`) | 30 sauvegardes (`Keep the latest`) | Cloudflare R2, bucket `portfolio-backups` (juridiction `eu`) |

> ⚠️ **`Keep the latest` compte des sauvegardes, pas des jours.** Avec une planification quotidienne, 30 donne trente jours de profondeur ; changer la fréquence change la fenêtre réelle sans toucher au champ. Champ vide = tout est conservé.

> **Les buckets d'assets ne sont pas sauvegardés, par choix** : chaque bucket de production a son pendant de développement et les fichiers source sont conservés hors du dépôt. R2 n'ayant ni versioning ni corbeille (`knowledges/cloudflare-r2.md`), une suppression dans un bucket reste définitive, y compris celle qu'un agent déclenche (`portfolio_delete` d'une fiche et de ses fichiers, `portfolio_upload` qui écrase un fichier fixe).

> ⚠️ **Les pièces de mission (`portfolio-admin/freelance/missions/`) n'avaient pas de copie de secours au 2026-12-10** : contrairement aux assets du site, leur original peut n'exister que dans le bucket. La copie de secours est prévue par la Feature 13.

## Recovery

| Scénario | RTO | RPO | Procédure |
|----------|-----|-----|-----------|
| Corruption BDD / suppression accidentelle | < 2h | < 24h | Voir procédure ci-dessous |
| Perte du VPS (crash total) | < 4h | < 24h | Voir procédure ci-dessous |
| Déploiement cassé (app ne démarre plus) | < 30 min | N/A | Roll-forward par hotfix, voir § CI/CD & Déploiement > Rollback |

> **RTO** = Recovery Time Objective (temps max pour restaurer le service)
> **RPO** = Recovery Point Objective (perte de données max acceptable)

### Procédure : Restauration BDD

1. Suspendre les écritures le temps de la restauration, en SSH : `docker pause $(docker ps -qf name=nextjs)`
2. **Vérifier d'abord sur une base jetable** : `pg_restore` n'écrase pas la base cible, il exige qu'elle existe déjà. Créer une base de contrôle (`CREATE DATABASE`), restaurer dessus, comparer un comptage de référence, avant de toucher à `portfolio-db`
3. Database `portfolio-db` → onglet Backups → choisir la sauvegarde, **vérifier son horodatage**, lancer la restauration (détail du mécanisme : [knowledges/dokploy.md](knowledges/dokploy.md))
4. Relancer l'app : `docker unpause $(docker ps -qf name=nextjs)`
5. Smoke test : accueil, `/projets`, formulaire de contact
6. **Rejouer les demandes RGPD survenues depuis l'horodatage de la sauvegarde restaurée** (§ Demandes RGPD) : les oppositions et effacements à partir de `Person.optedOutAt` et `Person.exchangesErasedAt`, les rectifications à partir du journal des demandes. Les sauvegardes gardent 30 jours, une restauration peut ramener des données déjà traitées

> ⚠️ Tout ce qui a été écrit après la dernière sauvegarde est perdu, c'est le sens du RPO de 24 h. Lire l'horodatage avant de restaurer, et si la perte est inacceptable, chercher d'abord si les données récentes sont récupérables autrement.

### Procédure : Perte VPS Totale

1. Créer un nouveau VPS IONOS avec la même spec, installer Dokploy (procédure : [knowledges/dokploy.md](knowledges/dokploy.md) ; choix de la plateforme : [ADR-005](adrs/005-hebergement-dokploy-vs-vercel.md))
2. Recréer le projet `Portfolio` : la Database Postgres, puis le Compose `Portfolio-app` (provider GitHub, branche `main`, `compose.yaml`, Autodeploy coupé), enfin les domaines et leurs certificats
3. Reposer l'Environment du Compose (§ Environnements), valeurs de build comprises (`NEXT_PUBLIC_*`, `SENTRY_AUTH_TOKEN`) et `DATABASE_URL` pointant la nouvelle Database
4. **Recréer la Backup Destination** (`r2 portfolio-backups`) et la sauvegarde planifiée sur la nouvelle Database : les tokens R2 survivent à la perte du VPS, la destination Dokploy non
5. Générer un token API Dokploy, relever le `composeId` du Compose, mettre à jour les secrets GitHub `DOKPLOY_URL`, `DOKPLOY_TOKEN` et `DOKPLOY_COMPOSE_ID` : sans eux, le job `deploy` ne peut plus déclencher de redéploiement
6. Deploy du Compose depuis Dokploy (onglet General) : build sur le nouveau VPS depuis HEAD de `main`, qui porte le dernier tag, les migrations Prisma se jouent au démarrage du container
7. Restaurer la BDD depuis le dernier backup (voir procédure ci-dessus). Les buckets R2 ne vivent pas sur le VPS : rien à restaurer côté assets
8. Reposer `/etc/logrotate.d/docker-containers`, le défaut de log dans `/etc/docker/daemon.json` (§ Rétention) et la configuration Traefik du VPS, middlewares `security-headers`, `rate-limit`, `rate-limit-strict`, `redirect-www-to-apex`, `compress-br` et options TLS (§ Sécurité & Configuration) : aucun fichier du dépôt ne les porte
9. Smoke test complet

---

# ⚡ Performance

## Benchmarks

| Page/Feature | Target | Current |
|--------------|--------|---------|
| LCP `/fr` mobile | < 2,5 s | **3,8 à 4,4 s** sur 3 runs PSI (2026-09-25, `v2.0.1`), seul indicateur nettement hors cible |
| LCP `/fr/projets` mobile | < 2,5 s | **4,1 s** (PSI, 2026-09-25, `v2.0.1`), 2,8 s sur une page projet |
| LCP pages publiques desktop | < 2,5 s | **0,7 à 1,1 s** sur les 4 pages × 2 locales (PSI, 2026-09-25, `v2.0.1`) |
| CLS pages publiques | < 0,1 | **0,025 à 0,051 sur `/fr`, 0,046 sur `/en`, 0 ailleurs** (PSI, 2026-09-25, `v2.0.1`) |
| TBT (proxy INP en lab) | < 200 ms | **40 à 290 ms** en mobile, 60 à 210 ms en desktop (PSI, 2026-09-25, `v2.0.1`) |
| TTFB pages publiques | < 200 ms | **0,13 à 0,19 s** (2026-09-05, 3 runs × 4 pages), antivirus désactivé : `curl -o /dev/null -s -w "%{time_starttransfer}\n" https://thibaud-geisler.com/fr` (URL localisée, la racine ne renvoie qu'une redirection) |
| Envoi du formulaire de contact | < 3 s | `duration_ms` de l'event `email:sent` |

> Colonne `Current` : dernière baseline en date, [baselines/](baselines/). Données de laboratoire, à ne pas confondre avec du terrain : le champ CrUX de PSI affiche toujours « Aucune donnée », faute de trafic suffisant. Reprendre une mesure après chaque optimisation significative et déposer un nouveau fichier de baseline plutôt que d'écraser celui-ci.

> ⚠️ **Suspendre tout antivirus avec inspection TLS avant toute mesure, `curl` compris** : il s'interpose sur le TLS et gonfle le TTFB d'un facteur 3 à 5 (0,55-0,75 s actif contre 0,13-0,19 s désactivé, 2026-09-05). Il supprime aussi l'entrée LCP en émulation mobile. Seul PSI y échappe. Il injecte aussi environ 212 Ko de JS bloquant dans chaque page, au niveau réseau, donc dans tout navigateur : vérifier son absence des requêtes avant d'interpréter un chiffre.

> ⚠️ **Lighthouse simule le throttling, il ne l'applique pas** : jusqu'à 5× d'écart sur le LCP avec une mesure sous throttling réel. Chiffre opposable = [PageSpeed Insights](https://pagespeed.web.dev/) sur l'URL de production, via son interface web (l'API refuse l'accès anonyme).

> ⚠️ **Ne pas relever le TBT en pilotage CDP** : l'observer `longtask` sous CPU ×4 compte sa propre instrumentation et surestime d'un facteur 5 (295-444 ms contre 60-70 ms chez PSI, même build).

## Optimisations

- [x] Taille des bundles JS surveillée (`next analyze`, seul analyseur qui lise un build Turbopack) : chunk d'icônes éliminé par un registre de named imports ; `preload` sur les images LCP above-the-fold ([.claude/rules/nextjs/images.md](../.claude/rules/nextjs/images.md))
- [x] **CLS desktop** : `0,288 → 0,012` en prod au 2026-09-04 (`v1.6.1`). Cause : la coquille PPR ne contenait que navbar et footer, que `mt-auto` collait en bas de fenêtre, repoussés de plus de 2000 px par le contenu streamé. Corrigé en réservant la hauteur du contenu dans le layout racine
- [x] Police : fallback calibré (`Sansation` en `next/font/local`, `size-adjust` généré) et `Sansation-Bold` en woff2 pour le navigateur, 45 → 16 Ko ([.claude/rules/nextjs/fonts.md](../.claude/rules/nextjs/fonts.md))
- [x] Bandeau de consentement sorti du chemin critique : surfaces UI en `next/dynamic` (`ssr: false`), CSS importé dans `src/components/cookies/consent-ui.tsx` et non dans `providers.tsx` (un import CSS ne se conditionne pas, 71 Ko de feuille bloquaient le premier rendu)
- [x] **Brotli** servi depuis le 2026-09-05 : middleware Traefik `compress-br` sur l'apex + `compress: false` côté Next, HTML 68,3 → 39,7 Ko ([knowledges/dokploy.md](knowledges/dokploy.md#compression-brotli-via-traefik))
- [x] `will-change` et import `motion` inutiles retirés (`v1.6.4`) ; Zod sorti du bundle public (`v2.0.1`), JS inutilisé de `/fr` 102 → 42 Kio ([baselines/cwv-2026-09-25.md](baselines/cwv-2026-09-25.md))
- [x] Baseline Core Web Vitals reprise sur les pages clés × 2 locales ([baselines/](baselines/)). L'élément LCP est le `H1`, donc un texte. L'INP n'est pas mesurable ici : il demande du terrain, et CrUX reste vide
- [ ] **LCP mobile de l'accueil** : cible 2,5 s, mesure en § Benchmarks. Cause : le thread principal (hydratation `react-dom` 700 ms, `motion` 359 ms), non le réseau (TTFB 40 ms contre 2 310 ms de délai d'affichage du `H1`). Les 216 cellules de `BackgroundRippleEffect` ne pèsent que 55 ms : écartées. Détail et pistes : [baselines/cwv-2026-09-05.md](baselines/cwv-2026-09-05.md)

> ⚠️ **`compress-br` exclut `text/event-stream`** : le relais SSE de `/admin/api/runs/[id]/events` traverse l'apex, et un flux compressé arrive par paquets. Réglage du `dynamic/middlewares.yml` de Traefik sur le VPS (contexte du middleware : [knowledges/dokploy.md](knowledges/dokploy.md#compression-brotli-via-traefik)) :
>
> ```yaml
> http:
>   middlewares:
>     compress-br:
>       compress:
>         excludedContentTypes:
>           - text/event-stream
> ```
>
> Vérifier après toute modification du middleware : `curl -N` sur le relais avec le cookie de session admin et l'identifiant d'un run existant, les événements arrivent au fil de l'eau et la réponse ne porte pas de `Content-Encoding`.

> ℹ️ **Remplacer un asset fixe** (`branding/`, `documents/cv/`) : servi `no-cache` avec `ETag`, il se revalide à chaque visite, mais un visiteur qui l'a chargé quand il était encore servi avec le cache d'un an (`immutable`) garde cette copie jusqu'à un an. Les images servies par `/_next/image` (portrait, logos, favicons) suivent le TTL de l'optimiseur ([`images.minimumCacheTTL`](../.claude/rules/nextjs/images.md)) : une image de branding remplacée n'apparaît qu'après ce délai.

> Cache `'use cache'` en mémoire : une écriture faite hors de l'app (chargement SQL compris) n'invalide rien, un Redeploy le vide. Tags et invalidation : [ARCHITECTURE.md § Cache](ARCHITECTURE.md#cache).

---

# 🔗 Ressources

## Documentation Officielle

- [Dokploy](https://docs.dokploy.com/docs/core)
- [Docker Compose](https://docs.docker.com/compose/)
- [Next.js Deployment](https://nextjs.org/docs/app/getting-started/deploying)
- [Prisma Migrate Deploy](https://www.prisma.io/docs/orm/reference/prisma-cli-reference#migrate-deploy)
- [Pino](https://getpino.io)
- [Cloudflare R2](https://developers.cloudflare.com/r2/)

## Ressources Complémentaires

- [The Twelve-Factor App](https://12factor.net/)
- [SRE Book](https://sre.google/sre-book/table-of-contents/)
