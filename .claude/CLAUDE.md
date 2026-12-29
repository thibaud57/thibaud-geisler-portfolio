# Thibaud Geisler Portfolio

Plateforme personnelle servant de vitrine professionnelle et de hub central (services, projets, démos externes) en IA, développement full-stack et formation. Monolithe Next.js single-user, avec un espace admin interne (CRM freelance) et un serveur MCP par lequel les agents agissent sur l'app.

## Stack

Backend : Node.js + TypeScript strict (Next.js App Router, Server Actions) | Frontend : React + Tailwind + shadcn/ui (Magic UI, Aceternity UI) + next-intl (FR/EN) | DB : PostgreSQL + Prisma | Infra : Docker Compose + Dokploy self-hosted (VPS IONOS)

## Documentation

| Doc | Rôle | Lire pour... |
|-----|------|-------------|
| [BRAINSTORM.md](../docs/BRAINSTORM.md) | Vision, features, roadmap MVP | Comprendre le projet et son périmètre |
| [ARCHITECTURE.md](../docs/ARCHITECTURE.md) | Architecture, ADRs, patterns | Décisions techniques et structure du code |
| [VERSIONS.md](../docs/VERSIONS.md) | Versions exactes, compatibilité | Dépendances, breaking changes, montées |
| [DESIGN.md](../docs/DESIGN.md) | Design system : fondations, librairies UI, composants | Choisir un token ou un composant |
| [PRODUCTION.md](../docs/PRODUCTION.md) | Release, déploiement, monitoring | Déployer, déboguer, gérer incidents |
| `docs/registre-traitements.md` | Registre RGPD des traitements de données (art. 30), hors dépôt (ignoré par git) | Conformité données personnelles, document interne |
| `docs/aipd-prospection.md` | Analyse d'impact (AIPD) du profilage par agents en prospection, hors dépôt (ignoré par git) | Risques, mesures et conditions de révision du score de qualification, document interne |
| [CHANGELOG.md](../CHANGELOG.md) | Historique des versions, tenu par release-please | Savoir ce que contient une version déployée |
| [adrs/](../docs/adrs/) | Architecture Decision Records | Justification des décisions actées |
| [knowledges/](../docs/knowledges/) | Fiches de référence par techno ou par domaine | Détail d'une librairie, règles fiscales de la micro-entreprise |
| [baselines/](../docs/baselines/) | Relevés Core Web Vitals datés | Comparer les perfs avant/après une optimisation |
| [reports/](../docs/reports/) | Audits ponctuels (SEO, etc.) | Retrouver le constat d'un audit passé |
| [superpowers/](../docs/superpowers/) | Specs et plans d'implémentation par sub-project | Savoir ce qui est prévu, décomposé ou déjà spécifié |
| [.claude/rules/](rules/) | Règles techniques impératives par librairie | Conventions de code chargées dynamiquement |

## Must-do

### Standards

- **Périmètre single-user** : pas de multi-tenant, pas de gestion multi-utilisateur, whitelist email unique côté auth
- **Hub de démos externes** : le portfolio liste et pointe vers des démos autonomes, il ne démo pas les applications lui-même
- **Pas de sur-ingénierie anticipatoire** : chaque complexité ajoutée uniquement si le besoin réel apparaît
- **Stratégie de tests** : TDD sur les mutations critiques (contact, domaine CRM, espace admin), intégration sur les chemins critiques uniquement, pas de tests e2e en MVP
- **Commentaires `TODO` autorisés** : ils tracent une intention future volontairement reportée (hors scope actuel, suite envisagée, amélioration différée)

> Les règles techniques (Zod, Prisma, Next.js, secrets, etc.) sont dans [.claude/rules/](rules/) et chargées dynamiquement.

### Juridique

Un changement qui touche une donnée personnelle met à jour ses documents dans le même travail, et seulement ceux-là :

| Document | À modifier quand... |
|----------|---------------------|
| `docs/registre-traitements.md` | un traitement s'ajoute ou change : donnée, finalité, destinataire, sous-traitant, durée, accès des agents |
| `docs/aipd-prospection.md` | la prospection par agents change : source, canal, outil, critère du score |
| Analyse d'intérêt légitime (document privé du propriétaire, le lui signaler) | les relations professionnelles (Traitement 7) changent : source, canal, outil |
| Politique de confidentialité, FR et EN (page `/confidentialite`) | quelque chose change pour un visiteur ou un prospect : formulaire, cookie, mesure d'audience, sous-traitant, durée, droits. Jamais pour les données du seul propriétaire (ex. finances) |
| Mentions légales, FR et EN (page `/mentions-legales`) | l'identité de l'éditeur, son statut ou l'hébergeur change |

Textes des deux pages : `content/legal/<locale>/` et `messages/` (date de mise à jour comprise) ; éditeur, hébergeur et sous-traitants viennent de la base (`src/server/queries/legal.ts`). Modifiés depuis un worktree, registre et AIPD se recopient dans le dépôt principal.

### Workflow Git

Flux : `<type>/<slug>` → `develop` → `main` → tag `vX.Y.Z` (auto via release-please) → deploy auto au tag (Dokploy → build sur le VPS) | `hotfix/<slug>` → `main`, PR titrée `fix:`
Commits, types et nommage des branches : convention Git commune (CLAUDE.md user § Git & intégration), opérations dans le skill `git-ops`
PR de travail : toujours `gh pr create --base develop` (default branch GitHub = `main`, ne jamais la changer, release-please en dépend)
PR vers `main` (promotion ou hotfix), ce qui déclenche une release : [PRODUCTION.md § Convention Commits](../docs/PRODUCTION.md#convention-commits)
Après merge d'une PR de travail : `/git-sync --base=develop` pour aligner develop local. Resync de `develop` après un tag : [PRODUCTION.md § Flux Release](../docs/PRODUCTION.md#flux-release), par `/git-promote` (après un hotfix : `--hotfix`), pas par git-sync

**Discipline commit** : pas de `git commit` en cours de workflow d'implémentation, seulement une fois toutes les phases terminées. Les skills qui commitent à la volée (TDD red/green via subagent) restent tolérés dans leur scope interne.

> Politique de tag, checklist release, flux hotfix détaillé : [PRODUCTION.md](../docs/PRODUCTION.md)

## Gotchas

- **Suspendre tout antivirus avec inspection TLS avant une mesure de perf locale** : il injecte du JS bloquant et gonfle le TTFB. Détail : [PRODUCTION.md § Benchmarks](../docs/PRODUCTION.md#benchmarks)
- **Lighthouse simule le throttling** : chiffre opposable = PageSpeed Insights sur l'URL de production. Détail : [PRODUCTION.md § Benchmarks](../docs/PRODUCTION.md#benchmarks)
- **Formation IA intégrée dans `/services`** : pas de sous-page `/services/formation` dédiée tant que l'offre n'est pas stabilisée. Réévaluer uniquement si l'offre formation grossit significativement

## Commandes

| Commande / Skill | Rôle |
|---|---|
| `/dev-server` | Démarre/arrête le serveur Next.js (`just dev` / `just stop`) |
| `/quality-check` | Lint, typecheck, tests (`just lint` / `typecheck` / `test`) |
| `/setup-ops` | Install, bootstrap env, diagnostics (`just install` / `setup` / `check`) |
| `infra-ops` | Docker + Prisma DB (`just docker-*` / `db-*`). Invocation explicite uniquement (effets destructifs possibles) |
| `git-ops` | Workflow git `<type>/<slug>` → `develop` → `main`, commits Conventional, PRs, merge. Invocation explicite uniquement |
| `verify` | Recette de build-and-drive (lancer l'app, piloter chaque surface, capturer les preuves), lue et enrichie par `/verify`. Voir [.claude/skills/verify/](skills/verify/) |
| `shadcn` | Auto-chargé sur composants. Discovery/audit/install via CLI pour les 3 registries (`@shadcn`, `@magicui`, `@aceternity`). Voir [.claude/skills/shadcn/](skills/shadcn/). |

> Recettes complètes : `just --list` ou voir [Justfile](../Justfile).
