---
title: "ARCHITECTURE : Thibaud Geisler Portfolio"
description: "Documentation de l'architecture du portfolio personnel thibaud-geisler.com : vitrine professionnelle, hub de démos et outils internes freelance."
date: "2026-12-03"
keywords: ["architecture", "adr", "nextjs", "portfolio", "admin", "services"]
scope: ["docs", "architecture"]
technologies: ["Next.js", "TypeScript", "Tailwind CSS", "next-intl", "PostgreSQL", "Prisma", "Better Auth", "Cloudflare R2", "sharp", "c15t", "Docker", "Dokploy", "Python", "OpenRouter", "Sentry"]
---

# 🧭 Contexte Projet

## Objectif

Plateforme personnelle servant de vitrine professionnelle et de hub central pour présenter les compétences, projets et services en IA, développement full-stack et formation. Positionnement différenciant : l'IA et l'automatisation constituent la spécialité principale, devant le développement full-stack et la formation IA en entreprise. Conçue pour évoluer vers une plateforme interne de gestion freelance (espace admin, CRM, outils), sans sur-ingénierie initiale.

Le site ne démo pas les applications lui-même : il sert de répertoire central pointant vers des démos autonomes hébergées sur leurs propres domaines.

## Type de Projet

Monolithe web fullstack : application Next.js unique couvrant le site public et l'espace admin, hébergée en self-hosted via Dokploy.

## Enjeux & Contraintes

- **Budget** : faible, priorité aux solutions self-hosted pour limiter les coûts opérationnels
- **Équipe** : 1 personne (développement, design, contenu)
- **Timeline MVP** : quelques semaines, portfolio fonctionnel et crédible rapidement
- **Performance** : temps de chargement rapide pour les pages publiques (SEO, crédibilité)
- **Sécurité** : pages publiques ouvertes, espace admin privé protégé, chatbot futur soumis à rate limiting
- **Scalabilité** : trafic initial faible, architecture pouvant évoluer sans refonte majeure
- **Périmètre** : outil personnel single-user, pas un SaaS, pas de multi-tenant, pas de gestion multi-utilisateur prévue

## Public Cible

- **Clients potentiels** (PME, startups, entreprises) : décideurs et équipes techniques cherchant un prestataire IA/full-stack
- **Recruteurs et partenaires** : évaluation du niveau technique
- **Visiteurs** (post-MVP) : utilisateurs du chatbot IA public

---

# 🏗️ Architecture Globale

## Architecture : Approche Générale

Monolithe modulaire Next.js App Router : une seule application couvrant les pages publiques, les API routes et l'espace admin futur. Séparation logique par le route group `(public)/` sous `[locale]/` et le segment `admin/` à la racine de `app/`, sans séparation physique frontend/backend.

Cf. [ADR-001](adrs/001-monolithe-nextjs-fullstack.md) pour la justification de ce choix.

## Organisation du Code

### Type de Repo

Single repository, pas de monorepo. Cf. [ADR-008](adrs/008-single-repository.md), dont la portée reste ce dépôt TypeScript : les services Python de l'écosystème ont chacun le leur (cf. [ADR-015](adrs/015-decoupage-services.md)).

### Package Manager

pnpm

### Apps & Packages

| Nom | Chemin | Rôle | Langage |
|-----|--------|------|---------|
| Portfolio App | `/` | Ce dépôt : site public, espace admin, tous les fronts, auth, CRUD | TypeScript |

**Dépôts voisins** (hors de celui-ci, cf. [ADR-015](adrs/015-decoupage-services.md)) : `ai-kit` (socle IA partagé), `agent-os` (exécution de Claude Code sur l'abonnement, lancée par le propriétaire : jobs, assistant interne, cycle de dev, cf. [ADR-026](adrs/026-execution-claude-code-abonnement.md)), `portfolio-chatbot` (RAG public, post-MVP), `rag-documents` (documents personnels, base isolée, post-MVP). `ai-kit` est un **package Python** installé par les trois autres, pas un service. Les trois services sont joints en HTTP sur le réseau Docker interne, jamais exposés ([ADR-019](adrs/019-communication-inter-services.md)).

## Composants Principaux (Haut Niveau)

- **Frontend** : Pages publiques React (Partial Prerendering + `'use cache'`) + espace admin sous `/admin`, hors `[locale]` (cf. [ADR-021](adrs/021-routing-espace-admin.md))
- **Backend** : Server Actions + API Routes Next.js. Ce dépôt porte les fronts et le CRUD synchrone, les traitements longs et l'IA vivent dans les services voisins ([ADR-020](adrs/020-portfolio-bff.md))
- **Données** : PostgreSQL externe via Dokploy Database + Prisma 7. Le client Prisma est généré dans `src/generated/prisma/` (gitignored). En production `DATABASE_URL` pointe vers le DNS interne Dokploy de la Database. Découpage en schemas par domaine, détaillé en [§ Base de Données Principale](#base-de-données-principale) ([ADR-018](adrs/018-cloisonnement-donnees.md))
- **Assets** : Cloudflare R2 (cf. [ADR-011](adrs/011-stockage-assets.md)), servis via les routes API catch-all `/api/assets/[...path]` et `/admin/api/assets/[...path]`, jamais depuis `public/`
- **Sécurité** : `src/proxy.ts` (locale routing, dont `/admin` est exclu, et vérification du cookie de session sur `/admin`) + security headers dans `next.config.ts` + Better Auth avec Google OAuth
- **Conformité cookies / RGPD** : `c15t` (`ConsentProvider`, `ConsentBanner`, `ConsentDialog`) côté client, gating du widget Calendly tant que la catégorie `marketing` n'est pas accordée
- **Intégrations Externes** : SMTP IONOS (contact), Calendly (prise de RDV, chargé après consentement marketing via c15t)

## Diagrammes d'Architecture

Trait plein : lien en service. Trait pointillé : lien prévu post-MVP.

### Runtime

```mermaid
graph LR
    Browser["Navigateur"]
    Poste["Claude Code<br/>(poste du propriétaire)"]

    subgraph VPS["VPS IONOS"]
        Dokploy["Dokploy<br/>(reverse proxy)"]
        subgraph App["Docker (app)"]
            Next["Next.js App<br/>(App Router)"]
            Assets["Assets<br/>(lecture R2 via S3 SDK,<br/>cf. ADR-011)"]
        end
        PG["PostgreSQL<br/>(Dokploy Database)"]
        Umami["Umami<br/>(analytics self-hosted,<br/>post-MVP, ADR-007)"]
        AgentOS["agent-os<br/>(Python, réseau interne,<br/>ADR-019/026)"]
        subgraph Interne["Réseau interne (post-MVP, ADR-015/019)"]
            Chatbot["portfolio-chatbot<br/>(Python)"]
            RagDocs["rag-documents<br/>(Python)"]
        end
        PGPriv["PostgreSQL isolée<br/>(documents privés, ADR-018)"]
    end

    subgraph Ext["Services externes"]
        Calendly["Calendly<br/>(prise de RDV)"]
        Sentry["Sentry<br/>(erreurs + tracing serveur,<br/>ADR-017)"]
        SMTP["SMTP IONOS<br/>(email contact)"]
        R2["Cloudflare R2<br/>(portfolio-assets + portfolio-admin)"]
    end

    Browser -->|HTTPS| Dokploy -->|reverse proxy| Next
    Browser -->|embed widget, après consentement c15t| Calendly
    Browser -.->|script analytics| Umami
    Browser -->|erreurs client, ingestion directe, sans tracing| Sentry
    Poste -->|MCP, clé d'API, ADR-025| Dokploy
    AgentOS -->|MCP interne, clé d'API, ADR-025| Next
    Next -->|Prisma| PG
    Next --> Assets
    Assets -->|S3| R2
    Next -.->|HTTP interne| Chatbot
    Next -->|HTTP interne| AgentOS
    Next -.->|HTTP interne| RagDocs
    Next -->|nodemailer| SMTP
    Next -->|erreurs + spans serveur| Sentry
    Chatbot -.->|SQL| PG
    AgentOS -.->|SQL| PG
    RagDocs -.->|SQL| PGPriv
```

### Livraison et sauvegarde

```mermaid
graph LR
    Tag["Tag vX.Y.Z<br/>(release-please)"]
    Dokploy["Dokploy<br/>(VPS IONOS)"]
    Next["Next.js App<br/>(container)"]
    PG["PostgreSQL<br/>(Dokploy Database)"]
    R2["Cloudflare R2<br/>(portfolio-backups)"]

    Tag -->|Autodeploy au tag| Dokploy
    Dokploy -->|build image + run container| Next
    PG -->|dump| Dokploy
    Dokploy -->|sauvegarde quotidienne, minuit| R2
```

## Flux Fonctionnels (Use-cases critiques)

### Use-case 1 : Affichage de la liste des projets

1. Visiteur accède à `/projets`
2. La liste est un Server Component async sous `<Suspense>`, ouvert par `await io()` : exclu du prerender, il s'exécute à la requête et sa query porte `'use cache'` + `cacheTag('projects')`
3. La première visite après un démarrage calcule et met en cache, les suivantes sont servies du cache jusqu'à `updateTag('projects')` depuis l'espace admin
4. Chaque carte affiche titre, société ou format, description et tags, et mène au case study qui porte les liens GitHub et démo
5. Filtrage par type (client / personnel) disponible sur la page

### Use-case 2 : Soumission du formulaire de contact

1. Visiteur remplit le formulaire sur `/contact`
2. Soumission via Server Action
3. Honeypot : si le champ `website` est rempli, succès simulé et aucun envoi
4. Rate limiting en mémoire, 5 tentatives par IP sur 10 minutes, au-delà retour `rate_limit`
5. Validation des données (Zod), erreurs renvoyées par champ avec les valeurs saisies
6. Envoi email via SMTP IONOS (nodemailer)
7. Réponse : confirmation, ou `smtp_error` si l'envoi échoue

### Use-case 3 : Affichage d'une page projet (case study)

1. Visiteur accède à `/projets/[slug]`
2. Le contenu est un Server Component async sous `<Suspense>` (`CaseStudyContentAsync`) : sans `generateStaticParams`, `params` est une donnée de requête ([ADR-022](adrs/022-rendu-public-sans-donnee-au-build.md)), ce qui exclut le composant du prerender dès qu'il l'attend
3. `findPublishedBySlug(slug, locale)` porte `'use cache'` + `cacheTag('projects')` : la première visite après un démarrage calcule et met en cache, les suivantes sont servies du cache jusqu'à `updateTag('projects')` depuis l'espace admin
4. Projet absent ou non publié → `notFound()`

Cf. [ADR-003](adrs/003-case-studies-pages-dedicees.md) pour le choix pages dédiées vs modales.

## Patterns Utilisés

| Pattern | Contexte d'application |
|---------|------------------------|
| **Partial Prerendering (PPR)** | Modèle par défaut Next 16 activé via `cacheComponents: true` : shell statique pré-rendu au build + zones dynamiques streamées au runtime (wrappées `<Suspense>`) |
| **`'use cache'`** | Directive de cache opt-in sur queries Prisma (`cacheLife('hours' \| 'days' \| 'max')` + `cacheTag`) : Data Cache persistant en self-hosted, invalidation ciblée par tag |
| **Server Actions** | Mutations côté serveur sans API route dédiée (formulaire contact, CRUD de l'espace admin). Les outils MCP des agents sont une seconde entrée vers la même logique de domaine (`src/server/crm/`, `src/server/portfolio/`, `src/server/missions/`, `src/server/comptabilite/`, `src/server/finances/`, `src/server/dev/`), l'action n'y est qu'un adaptateur (`FormData`, état du formulaire, invalidation) |
| **Ordre d'affichage 1..n** | Toute entité ordonnable de l'espace admin garde une suite continue qui commence à 1, réécrite dans une transaction à chaque mutation, seules les lignes dont le rang change étant écrites (leur `updatedAt` porte la version de fiche). Calcul pur dans `src/lib/reorder.ts` |
| **`saveEntity` / `deleteEntity`** | Mutations de l'espace admin factorisées dans `src/server/actions/_support/shared.ts` : validation Zod, persistance, puis invalidation des caches après le succès seulement (une invalidation avant un échec purgerait le cache sans raison) |
| **`revalidatePersonLists`** | Toute écriture sur une personne (`src/server/crm/person-guards.ts`) revalide les listes qui l'affichent |
| **Concurrence des écritures de fiche** | Trois mécanismes, car un agent et l'admin écrivent la même fiche. **Verrou de ligne** (`FOR UPDATE`) pris en premier ordre de la transaction d'écriture : `lockRow` (`src/server/record-version.ts`, liste fermée de tables) pour une fiche, `lockPerson` (`src/server/crm/person-guards.ts`) pour une personne. **Version de fiche** : toute fiche éditable par l'admin et par les agents, CRM, portfolio comme suivi de développement, porte la version de ses tables (`src/lib/record-version.ts`), lue à l'ouverture du formulaire (`RecordVersionField`) et comparée sous le verrou (`checkRecordVersion`) : un formulaire ouvert avant l'écriture d'un agent est refusé (`stale`, rendu `record_stale` par `saveEntity`, version lue du `FormData` par `withFormVersion`). Les outils MCP n'envoient pas de version. **Verrou de lancement par cible** (`withLaunchLock`, `pg_advisory_xact_lock`, `src/server/agent-os/launch-lock.ts`) : un seul run actif par fiche, par mission (clé `mission:<id>`, tous jobs de mission confondus), par projet et type d'audit, par carte (clé `card:<id>`, ses runs et ses sessions de specs confondus) ou par job de page |
| **RAG** (Retrieval-Augmented Generation) | Post-MVP : chatbot IA enrichi par pgvector (recherche sémantique dans PostgreSQL) |

---

# 🌐 Architecture Technique

## 🎨 Frontend

### Framework

Next.js (App Router), TypeScript strict

### Styling & UI

- **Web** : Option C actée, shadcn/ui hybride + Magic UI / Aceternity UI pour effets visuels (cf. [ADR-009](adrs/009-ui-system.md)). Le registry ReUI complète l'espace admin avec le kanban et l'agenda mensuel, copiés sous `src/components/reui/`. Les conversations de l'assistant interne et les fils des jobs utilisent les composants de chat du registry shadcn (`src/components/ui/message.tsx`, `message-scroller.tsx`), alimentés par un flux lu dans ce dépôt. Le créateur de specs et le chatbot public les reprendront (cf. [ADR-027](adrs/027-composants-chat.md))
- **Dark/Light mode** : CSS variables + store maison `src/lib/theme.ts` (singleton `useSyncExternalStore`, sans provider : survit à React 19 Activity, cf. rule `theming/theme-store.md`)
- **i18n** : FR/EN, cf. [ADR-010](adrs/010-i18n.md)

### State Management

Server Components + `useState`/`useReducer` pour l'état local uniquement. Pas de librairie de state global (pas de besoin identifié pour le MVP).

### Navigation

Routing file-based via Next.js App Router, pas de librairie de navigation externe. Les routes sont définies par la structure de fichiers dans `src/app/`.

### Structure du Code

```
src/
├── app/                          # App Router
│   ├── [locale]/                 # Site public FR/EN. Root layout (<html>/<body>) ici : next-intl impose sa place
│   │   │                         # sous [locale] ; error, loading, not-found
│   │   └── (public)/             # Accueil, services, projets/[slug] (case study), a-propos, contact,
│   │                             # mentions-legales, confidentialite ; un opengraph-image.tsx par page
│   ├── admin/                    # Espace admin, HORS [locale] : français seul (ADR-021), second root layout
│   │                             # du dépôt ; login/ hors garde, (protected)/ gardé, une route par entité
│   ├── api/                      # Route handlers (hors [locale]) : assets, auth, health, mcp/[domain] (serveur MCP
│   │                             # des agents) ; ceux de l'admin vivent
│   │                             # sous admin/(protected)/api/ (assets gardés, test Sentry, noms de fiche, relais vers agent-os :
│   │                             # runs/[id]/events et attachments, runs/active, attachments, transcriptions,
│   │                             # features d'un dépôt)
│   ├── sitemap.ts, robots.ts, llms.txt/          # SEO
│   ├── global-error.tsx, global-not-found.tsx    # Hors root layout, pages dégradées (d'où experimental.globalNotFound)
│   └── providers.tsx             # Providers client (c15t Consent Manager, Toaster sonner)
├── components/
│   ├── ui/                       # Primitives shadcn
│   ├── magicui/, aceternity/     # Effets visuels
│   ├── reui/                     # Kanban et agenda mensuel (ReUI)
│   ├── layout/                   # public/ (navbar, footer), admin/ (barre latérale, en-tête, coque de page),
│   │                             # partagés à la racine (logo, thème)
│   ├── features/                 # Composants métier
│   │   ├── public/               # Un dossier par page du site
│   │   └── admin/                # Un dossier par entité, nommé comme son module de lib/ et server/ : sa table,
│   │                             # sa vue détail (<entité>-detail.tsx), ses largeurs de colonnes
│   │                             # (<entité>-table-widths.ts), ses formulaires et ses composants à usage unique.
│   │                             # Communs rangés par rôle, aucun à la racine : display/, form/, table/, detail/
│   └── cookies/, markdown/, seo/ # Consentement c15t, rendu des contenus légaux, JSON-LD
├── config/                       # Données statiques : navigations publique et admin, entrées du menu de compte
│                                 # (admin-account-items.ts), réseaux, expertise
├── hooks/                        # Hooks client génériques (formulaires admin, mobile, locale, erreurs) ; un hook
│                                 # propre à une feature vit dans son dossier
├── i18n/                         # Setup next-intl (routing, request, locale-guard, navigation, localize-content)
├── lib/
│   ├── crm/                      # Métier CRM : libellés, vues, rangs, calendriers, statuts déduits, par entité
│   ├── comptabilite/             # Métier comptabilité : montants, numéro, échéance et statut d'une facture, taux datés,
│   │                             # périodes et montants des déclarations URSSAF et TVA déduits des factures payées,
│   │                             # montants, TVA récupérable, statut et période de TVA d'un achat
│   ├── finances/                 # Métier finances : coûts récurrents, projection d'un prêt, gain d'un placement, part à
│   │                             # isoler et disponible, prévisionnel et scénarios
│   ├── dev/                      # Métier du suivi de développement : libellés, statuts, ordre, gabarit du bilan, adresses GitHub
│   ├── missions/                 # Métier du suivi de mission : missions, phases, chantiers, comptes rendus d'activité
│   ├── admin/                    # Outillage d'écran admin : routes, liens de vue détail, types des facettes et des
│   │                             # fiches liées, largeurs communes, recherche, pagination
│   ├── schemas/                  # Schémas Zod partagés client et serveur
│   ├── seo/, legal/, cookies/    # OG et metadata, chargement du markdown légal, liens légaux c15t
│   └── *.ts                      # Infra (Better Auth, garde de session, whitelist email, Prisma, R2, Pino, mailer),
│                                 # utilitaires, portfolio (projets, tags, assets), conditions de mission
│                                 # (contrat, mode de travail) communes aux projets et aux opportunités
├── server/
│   ├── actions/, queries/        # Server Actions et lectures Prisma, un module par domaine (entité ou service) ;
│   │                             # état initial et types du client dans <module>.types.ts, helpers partagés
│   │                             # non exposés dans actions/_support/
│   ├── agent-os/                 # Client HTTP typé d'agent-os (runs, pièces jointes, transcription, features d'un dépôt),
│   │                             # lancement et relecture d'un run, lecture de son flux SSE
│   ├── assets/                   # Service d'un asset : validation de la clé, lecture R2, réponse ; chiffrement des fichiers privés
│   ├── assistant/                # Conversations et tours de l'assistant interne : écriture, règlement d'un tour depuis le flux du run
│   ├── company-logo/             # Récupération du logo d'une entreprise depuis son site (fetch gardé)
│   ├── comptabilite/             # Logique de domaine des factures (PDF compris), des taux de la société, du
│   │                             # suivi des déclarations URSSAF et TVA (justificatif compris) et des achats
│   │                             # (facture comprise), sans FormData, erreur attendue rendue en DomainResult
│   ├── finances/                 # Logique de domaine des finances (documents de prêt et rapports compris), même motif que crm/
│   ├── crm/                      # Logique de domaine du CRM, sans FormData : une fonction par écriture,
│   │                             # erreur attendue rendue en DomainResult (result.ts), invalidation des caches par la
│   │                             # primitive que l'adaptateur lui passe. Appelée par les Server Actions et par les
│   │                             # outils MCP, la règle métier n'existe qu'ici. Porte aussi le modèle de concurrence
│   │                             # du domaine (§ Patterns Utilisés)
│   ├── missions/                 # Logique de domaine du suivi de mission, même motif que crm/ ; PDF d'un compte rendu
│   ├── dev/                      # Logique de domaine du suivi de développement (projets, cartes, runs, audits, sessions de
│   │                             # specs, pull requests), même motif que crm/ ; dépôts de la GitHub App lus chez agent-os
│   ├── portfolio/                # Logique de domaine des tags (tags.ts : création, modification, renumérotation par
│   │                             # catégorie) et des projets (projects.ts : création, modification, ordre, client, tags),
│   │                             # même motif que crm/ : DomainResult, invalidation par la primitive de l'adaptateur
│   └── mcp/                      # Serveur MCP des agents : chaîne de refus de la route, serveur par domaine. Socle
│       │                         # commun aux domaines : définition d'une entité (entity-definition.ts), résultats et
│       │                         # gardes (results.ts), pagination et tri (query-page.ts), schéma de modification
│       │                         # (update-input.ts), codecs des jours (day-fields.ts), enregistrement des cinq outils
│       │                         # génériques d'un domaine (domain-tools.ts)
│       ├── crm/                  # Domaine crm : configuration (domain.ts), registre des entités (registry.ts), une
│       │                         # définition par entité (entities/), outil du logo
│       ├── portfolio/            # Domaine portfolio : configuration (domain.ts), registre (registry.ts), entités (entities/)
│       ├── missions/             # Domaine missions : configuration (domain.ts), registre (registry.ts), entités (entities/)
│       ├── dev/                  # Domaine dev : configuration (domain.ts), registre (registry.ts), entités (entities/)
│       ├── comptabilite/         # Domaine comptabilite : configuration (domain.ts), registre (registry.ts), entités (entities/)
│       └── finances/             # Domaine finances : configuration (domain.ts), registre (registry.ts), entités (entities/)
├── generated/                    # Sorties de générateurs, gitignored : client Prisma 7 (`prisma/`), types et schémas Zod
│                                 # du contrat OpenAPI d'agent-os (`agent-os/`, openapi-ts), tous deux par `postinstall`
├── testing/                      # Helpers de test partagés (base de test, mocks Prisma, client MCP, matchers)
├── types/                        # Sélections Prisma des projets, partagées par les pages publiques
├── env.ts                        # Validation runtime env vars (@t3-oss/env-nextjs + Zod, server vs client)
├── instrumentation.ts            # Bootstrap serveur : init Sentry avant le logger, remontée des erreurs de rendu (onRequestError)
├── instrumentation-client.ts     # Init Sentry côté navigateur
└── proxy.ts                      # Routing i18n, sauf /admin : redirection vers /admin/login sans cookie de session.
                                  # Les security headers sont dans next.config.ts
```

### Services Externes (côté client)

- **Calendly** : widget embed sur la page Contact, chargé conditionnellement via `react-calendly` uniquement après consentement de la catégorie `marketing` (CMP c15t, cf. section Conformité cookies)
- **c15t Consent Manager** (`c15t`) : bannière + dialog de gestion des cookies, mode `local` (état persisté côté client), i18n FR/EN synchronisé avec next-intl via `ConsentLanguageSync`

## 💻 Backend

### Runtime & Langage

Node.js, TypeScript strict

### Framework

Next.js (App Router, Server Actions + API Routes). Caching opt-in granulaire (composant/fonction) via directive `'use cache'` : contenu dynamique par défaut, cache activé explicitement sur les queries Prisma.

### Structure du Code

Monolithe modulaire : logique serveur dans `src/server/` (actions et queries séparés). Pas de DDD ni Clean Architecture : le domaine métier reste surtout du CRUD (portfolio : projets et entités liées ; CRM freelance : entreprises, personnes aux rôles lead et contact, actions de prospection, opportunités, entretiens, signaux, revues hebdo, candidats du sourcing ; suivi de développement : projets et leur journal), avec quelques règles portées par `lib/crm/` (statuts déduits, RGPD), l'équipe est solo et les règles métier ne changent pas indépendamment de l'infrastructure. La séparation par rôle, `actions/` (mutations) et `queries/` (lectures), plus les services (`assets/`, `company-logo/`, `agent-os/`, `assistant/`), fournit le découplage utile sans overhead, et c'est elle que ciblent les rules.

Conventions de rangement : un composant en PascalCase, un module d'aide et un hook en kebab-case (`use-<nom>.ts`) ; un fichier qui n'a qu'un importeur vit dans le dossier de celui-ci ; tests colocalisés à plat (`*.test.ts`, `*.integration.test.ts`). Les specs de `docs/superpowers/` citent les chemins en vigueur à leur date.

Les textes légaux vivent en markdown versionné (`content/legal/<locale>/*.md`, hors `src/`, embarqués au build via `outputFileTracingIncludes`), les entités légales (éditeur, sous-traitants) restent en BDD.

### API

- **Server Actions** : `submitContact` (formulaire contact), `trackCalendlyEvent` (télémétrie post-booking), actions CRUD de l'espace admin (`src/server/actions/`)
- **Clés d'API** : page `/admin/cles-api`, ouverte depuis le menu de compte. `createApiKey` passe par `auth.api.createApiKey` du plugin `@better-auth/api-key` et renvoie la valeur une seule fois, `deleteApiKey` et la query `findApiKeysForAdmin` passent par Prisma (le hash n'est jamais lu). Cf. [ADR-025](adrs/025-acces-agents-app.md)
- **Route handlers** : `/api/assets/[...path]` (streaming des objets R2 publics), `/admin/api/assets/[...path]` (objets du bucket back-office, derrière la garde de session, fichiers privés déchiffrés avant la réponse), `/admin/api/runs/[id]/events` (relais SSE d'un run d'`agent-os`), `/admin/api/runs/[id]/attachments/[attachmentId]` (relais en flux d'une pièce d'un run, image montrée par sa session ou pièce du propriétaire : les seuls types de pièce du contrat, une image en ligne et tout autre en téléchargement), `/admin/api/runs/active` (jobs et runs de dev actifs, échecs non relancés, lus à intervalle par l'espace admin : une route et non une Server Action, que le navigateur exécute une à la fois), `/admin/api/dev/projects/[id]/features` (features de la BRAINSTORM d'un dépôt, lues chez `agent-os` à chaque choix de projet du formulaire d'une session de specs : une route pour la même raison), `/admin/api/attachments` (relais en flux du corps brut d'une pièce jointe vers `agent-os`), exclue du matcher de `src/proxy.ts`, qui mettrait le corps en tampon et le tronquerait : elle s'authentifie elle-même par `getCurrentUser()`, `/admin/api/transcriptions` (relais de la dictée vers `agent-os`), `/admin/api/record-labels` (noms des fiches qu'un fil cite, lus par lots : une route et non une Server Action, la lecture se répétant à chaque nouvelle fiche), `/api/auth/[...all]` (catch-all Better Auth), `/api/health` (healthcheck Dokploy), `/api/mcp/[domain]` (serveur MCP des agents, `POST` seul, [ADR-025](adrs/025-acces-agents-app.md)), `/api/webhooks/github` (événements `pull_request` de la GitHub App d'`agent-os`, `POST` signé), `/llms.txt` (résumé du site pour les agents). Endpoints tiers post-MVP (chatbot)

### Sécurité Backend

- **AuthN** : Better Auth avec Google OAuth comme unique provider, aucun provider Credentials (Gmail pro + whitelist email single-user via le hook `databaseHooks.user.create.before`), session réservée à l'espace admin, clé d'API pour la route MCP (cf. [ADR-002](adrs/002-auth-better-auth-google-oauth.md))
- **AuthZ** : proxy Next.js sur `/admin` par présence du cookie de session, puis `getCurrentUser()` dans le layout protégé, dans chaque page et en tête de chaque Server Action admin (cf. § Autorisation)
- **Durcissement** : Security headers via la configuration Next.js, rate limiting au plus près de l'entrée publique (Server Action contact, route MCP), jamais dans le proxy

### Services Externes

- **nodemailer** : envoi SMTP via IONOS (formulaire contact)
- **Fetch sortant vers une URL saisie par l'admin** : le logo d'une entreprise se lit à l'adresse du champ site web, soit son site, soit la capture Wayback Machine que l'admin y a collée quand le site a disparu, puis aux icônes que cette page déclare ([ADR-023](adrs/023-source-logos-entreprise.md)). Le fetch passe par `src/server/company-logo/safe-fetch.ts` et `address-guard.ts` : adresses privées, loopback et métadonnées du VPS refusées, redirections et taille de réponse bornées, délai plafonné
- **`agent-os`** : client HTTP dans `src/server/agent-os/`, sur le réseau Docker interne et jamais exposé ([ADR-019](adrs/019-communication-inter-services.md)). Copie versionnée du contrat OpenAPI, types et schémas Zod générés à partir d'elle, relais SSE de l'espace admin traduit vers le format de flux du portfolio ([ADR-027](adrs/027-composants-chat.md))
- **API LLM** (post-MVP) : mode d'accès tranché par [ADR-016](adrs/016-acces-llm.md), choix du modèle par [ADR-012](adrs/012-api-llm-chatbot-rag.md). Aucun appel direct depuis ce dépôt : les services IA voisins portent ces appels

## 🗄️ Données (Base de Données)

### Base de Données Principale

PostgreSQL géré comme service Dokploy Database autonome (absent du compose applicatif, présent dans `compose.override.yaml` pour le développement local). En production, `DATABASE_URL` pointe vers le DNS interne Dokploy de la Database. Volume persistant géré par Dokploy. Extension pgvector prévue post-MVP. Cf. [ADR-004](adrs/004-postgresql-des-le-mvp.md).

La base se découpe en schemas par domaine : `public` porte les modèles de la vitrine, `freelance` porte le domaine CRM (`Company`, `Person` et ses rôles `Lead` et `Contact`, `Opportunity`, `Interview`, `Signal`, `WeeklyReview`, `ProspectingAction`, `SourcingCandidate`, `CrmJobRun`, `AssistantConversation`, `AssistantTurn`), `auth` porte les cinq tables Better Auth, dont `apikey` pour les clés des agents. `finances` porte les finances personnelles et professionnelles (`Expense`, `Loan`, `Placement`, `BankAccount`, `ForecastAdjustment`, `ForecastScenario`). `dev_tracking` porte le suivi de développement, propriété du portfolio. Les schemas `dev` (`agent-os`) et `rag_public` compléteront ce découpage, avec une **seconde base isolée** pour les documents personnels, dotée de ses propres credentials. Un seul propriétaire par schema. Cf. [ADR-018](adrs/018-cloisonnement-donnees.md).

### Approche Modélisation

Relationnelle classique. Modèles présents dans `prisma/schema.prisma` au MVP :

- **Domaine projets** : `Project`, `ClientMeta`, `Tag`, `ProjectTag`
- **Domaine CRM** (schema `freelance`) : `Company` (lue par la vitrine via `ClientMeta`), `Person` dont `Lead` et `Contact` sont deux rôles (une personne porte l'un, l'autre ou les deux), `Opportunity`, `Interview` (correspondants rattachés à des `Person` par la table implicite `_InterviewCorrespondents`), `Signal`, `WeeklyReview`, `ProspectingAction`, `SourcingCandidate` (ouverture trouvée par un agent, en attente de tri : elle n'entre au CRM que si elle est gardée, conservée 18 mois, sans lien vers `Person`), `CrmJobRun` (référence d'un run lancé dans `agent-os`, rattachée à une fiche, à une mission (l'`Opportunity` acceptée) ou à un candidat : le run actif se lit chez `agent-os`, son état final `finalStatus` (`JobRunFinalStatus`) est gardé ici à la première lecture du run terminé. Les listes ne relisent que les runs sans état final. Un run terminé ne redevient pas actif : `agent-os` ne relance que les runs de son worker `dev`, jamais ceux d'un job du CRM), `AssistantConversation` (conversation de l'assistant interne : le fil vit dans `agent-os`, ici de quoi la rouvrir et la lister, avec une conservation bornée), `AssistantTurn` (un message et le run qui y répond, avec sa réponse et son issue une fois le run réglé)
- **Domaine comptabilité** (schema `freelance`) : `Invoice`, `AccountingRate`, `UrssafDeclaration`, `VatDeclaration`, `Purchase` (facture reçue pour l'activité, rattachée à la déclaration de TVA qui l'a comptée)
- **Domaine finances** (schema `finances`) : `Expense` (dépense récurrente, rattachée ou non à une `Company`), `Loan` et ses `LoanPhase`, `LoanBalance` et `LoanDocument`, `Placement` et ses `PlacementStatement`, `BankAccount` (un seul solde, le dernier relevé), `ForecastAdjustment` (jours et TJM saisis pour un mois) et `ForecastScenario` (année type). Coûts, échéances, gains, part à isoler et projections se calculent à la lecture, jamais stockés
- **Domaine suivi de développement** (schema `dev_tracking`) : `DevProject` (projet de développement du propriétaire : statut, dépôt de la GitHub App, journal privé en markdown), `DevProjectPublicProject` (lien vers les projets publics qui le présentent, dans une table à part pour qu'un lien ne change ni la date ni la version de `Project`), `DevCard` (carte du Kanban, rattachée à un `DevProject` qu'elle empêche de supprimer : sa référence de sub-project `<feature>/<NN>-<slug>` nomme les fichiers de `docs/superpowers/` du dépôt. `specSessionId` retient la dernière session qui a écrit sa spec : tant que la pull request de celle-ci n'est pas mergée, une carte en « Backlog » ne lance rien), `DevCardRun` (copie datée d'un run d'`agent-os` lancé sur une carte, gardée après sa purge : type, branche, état, raison d'échec, abandon. Contrairement à un job du CRM, un run de dev échoué ou arrêté peut repartir. L'ouverture du board ou du journal relit donc une page de runs en un appel, puis les runs suivis non soldés qu'elle ne porte plus. Elle sert la dernière copie quand `agent-os` ne répond pas. La copie et l'avancée de la carte s'écrivent sous le verrou du projet puis de la carte, `updated_at` d'`agent-os` départage deux lectures. Une carte déplacée à la main ne suit plus son run), `DevPullRequest` (pull request d'un dépôt suivi : numéro, branche, état, date du dernier événement. Sa branche désigne ses cartes : `feat/<feature>` celles de la feature déjà commencées, `fix/<slug>` celle du run de correction, `docs/…`, branche d'une session de specs, aucune : son merge passe « Prêt » les cartes « Backlog » des sessions qu'elle porte. Une carte garde la dernière, dans la fiche, au journal et dans le fil de son run, passe « En revue » à l'ouverture et « Fait » au merge. Le webhook et la fin d'un run l'écrivent par la même fonction, sous le verrou du projet : la fin d'un run la crée ou y rattache sa carte ou sa session, seul le webhook change son état), `DevAudit` (audit du dépôt ou du site en ligne d'un projet par `agent-os`, rattaché à un `DevProject` qu'il empêche de supprimer. La page de runs des cartes le sert aussi, un audit lancé hors de l'admin sur un dépôt suivi rejoignant son projet. L'app n'en lance pas un second du même type sur un projet tant qu'il y court, sous verrou. Relancer en crée un autre : `agent-os` ne reprend pas un audit), `DevFinding` (constat d'un audit, avec son état et sa carte facultative : `agent-os` purge les constats et ignore leur suite, ils s'enregistrent donc d'un bloc à la première lecture du run terminé, dans la transaction qui le solde), `DevIgnoredRun` (run d'un audit supprimé, que la lecture suivante recréerait tant qu'`agent-os` le garde), `DevSpecSession` (session de rédaction d'`agent-os` sur un projet, document, découpage d'une feature ou spec rapide, rattachée à un `DevProject` qu'elle empêche de supprimer, avec la carte d'où part une spec rapide, sa pull request et les cartes dont elle a écrit la spec. De ses sources, seuls les noms sont gardés. La même page de runs la sert, une session lancée hors de l'admin sur un dépôt suivi rejoignant son projet. Relancer, ou écrire à une session en échec ou arrêtée, garde son run. Quand un tour passe « Terminé », sa pull request est rattachée puis, hors d'un document, chaque spec produite encore sans carte en reçoit une en « Backlog », la carte d'origine, si elle n'a pas de référence, prenant la première. Une carte n'a qu'un travail à la fois, son run ou une session partie d'elle, sous un même verrou), `DevSpecTurn` (un run d'une session, son lancement puis un par retouche : la session porte celui du dernier tour non abandonné. L'abandon d'un tour, ou la purge de son run avant sa fin, rend la session au précédent, le premier la laissant abandonnée). Les features d'un projet n'ont pas de modèle : son dépôt fait foi, leur liste (BRAINSTORM) et leurs sub-projects (specs sur `develop`) se lisent chez `agent-os` sans jamais être copiés en base. Leur avancement se calcule à l'affichage en les croisant avec les cartes par le slug de la feature
- **Domaine légal / mentions / RGPD** : `Address`, `LegalEntity`, `Publisher`, `DataProcessing`, `DataTransfer`
- **Domaine authentification** (schema `auth`) : `User`, `Session`, `Account`, `Verification`, `Apikey` (clés des agents, [ADR-025](adrs/025-acces-agents-app.md)), mappés par `@@map` aux tables minuscules `user`, `session`, `account`, `verification`, `apikey` de la convention Better Auth (cf. [ADR-018](adrs/018-cloisonnement-donnees.md))

Les enums associés (`ProjectType`, `ProjectStatus`, `ProjectFormat`, `TagKind`, `CompanySector`, `LegalBasis`, `DataCategory`, etc.) sont déclarés dans le même fichier. Les assets binaires ne sont pas modélisés en BDD : ils sont stockés dans un bucket R2 et référencés depuis `Project.coverFilename` (bucket `portfolio-assets`) ou `Company.logoFilename` (bucket `portfolio-admin`), qui portent la clé complète (`projets/client/webapp-gestion-sinistres/cover.webp`) et non le seul nom de fichier (cf. [ADR-011](adrs/011-stockage-assets.md)).

### ORM/ODM

Prisma (type-safe, migrations intégrées)

### Migrations & Versioning

Prisma Migrate, migrations versionnées dans `prisma/migrations/`

## 🗃️ Données & Cache

### Cache

Data Cache Next 16 opt-in via directive `'use cache'`, sur les queries Prisma comme sur les lectures filesystem et les calculs coûteux (JSON-LD).

| Tag | Durée | Portée |
|-----|-------|--------|
| `projects` | `hours` | Projets publiés, case studies, stats de la page À propos |
| `tags` | `hours` | Tags et leur regroupement par catégorie |
| `legal-entity` | `days` | Éditeur, hébergeur, sous-traitants (BDD) |
| `legal-content` | `days` | Textes légaux markdown (`content/legal/`) |

Deux scopes sans tag : `cacheLife('max')` sur le calcul des années d'expérience, `cacheLife('days')` sur le JSON-LD de la page À propos.

Aucun tag n'est purgé au démarrage : le build ne cuit aucune donnée ([ADR-022](adrs/022-rendu-public-sans-donnee-au-build.md)), le cache se remplit à la première requête. Invalidation par `updateTag` depuis les Server Actions de l'espace admin, pour les seuls tags `projects`, `tags` et `legal-entity`. Les outils MCP invalident par `revalidateTag(tag, 'max')` pour `projects`, `tags` (outils des tags et des projets du domaine `portfolio`) et `legal-entity` et par `revalidatePath` pour les listes du CRM, les pages admin du suivi de mission, de la comptabilité, des finances, des projets et des tags (et `revalidatePath(ADMIN_ASSETS_PATH)` pour `crm_fetch_company_logo`), `updateTag` n'étant permis que dans une Server Action. Les lectures du domaine CRM sont sans `'use cache'` (l'admin relit la base juste après ses mutations) et leurs actions les rafraîchissent par `revalidatePath`.

Les features et les specs d'un dépôt, lues chez `agent-os`, sont gardées dans la mémoire du process (`src/server/dev/repo-features.ts`), une heure au plus : un merge que reçoit le webhook GitHub les oublie. Ce qui les tient hors de `'use cache'` : [rule de cache](../.claude/rules/nextjs/rendering-caching.md).

### Files / Assets Storage

Cloudflare R2 (cf. [ADR-011](adrs/011-stockage-assets.md)). Assets servis par deux routes API catch-all, jamais depuis `public/` (couplage au build, incompatible avec du contenu dynamique) : `/api/assets/[...path]` pour le bucket vitrine, `/admin/api/assets/[...path]` derrière la garde de session pour le bucket back-office. Buckets privés, aucun domaine public configuré : seules ces routes y accèdent, via le SDK S3, chacune avec le token de son bucket. Tout fichier que seule la route gardée sert est chiffré par l'app avant son dépôt et déchiffré à la lecture (cf. [ADR-029](adrs/029-chiffrement-fichiers-prives.md)).

Deux familles de cache sur `/api/assets` (cf. [ADR-011](adrs/011-stockage-assets.md)), selon la clé. Une clé fixe (`branding/`, `documents/cv/`), remplacée sur place, est servie `no-cache` avec l'`ETag` de R2 et un `304` sur `If-None-Match` : un visiteur de retour voit le nouveau CV sans attendre. Toute autre clé, dont le nom change avec le contenu, est servie `public, max-age=31536000, immutable`. L'espace admin n'écrase que les clés fixes.

| Bucket | Racine | Contenu |
|--------|--------|---------|
| `portfolio-assets` (vitrine, servi sans authentification) | `projets/{client,personal}/<slug-projet>/` | Covers, captures, vidéos du projet, sous son propre slug |
| `portfolio-assets` | `documents/cv/` | CV PDF par locale |
| `portfolio-assets` | `branding/` | Logo, portrait |
| `portfolio-admin` (back-office, servi authentifié) | `freelance/crm/entreprises/<slug>/` | Logo d'entreprise, lu sur le site de l'entreprise ([ADR-023](adrs/023-source-logos-entreprise.md)), seule clé du bucket que `/api/assets` sert aussi sans session, pour la page publique des projets |
| `portfolio-admin` | `freelance/missions/pieces/` | Pièces contractuelles d'une mission, nommées par un jeton aléatoire, jamais servies sans session |
| `portfolio-admin` | `freelance/missions/cra/<id du CRA>/` | Pièces justificatives d'un compte rendu d'activité, sous l'identifiant du CRA |
| `portfolio-admin` | `freelance/comptabilite/factures/` | PDF d'une facture, nommé par un jeton aléatoire, jamais servi sans session |
| `portfolio-admin` | `freelance/comptabilite/declarations/` | Justificatif d'une déclaration URSSAF ou TVA, nommé par un jeton aléatoire, jamais servi sans session |
| `portfolio-admin` | `freelance/comptabilite/achats/` | Facture d'un achat, nommée par un jeton aléatoire, jamais servie sans session |
| `portfolio-admin` | `freelance/finances/dettes/` | Document d'un prêt, nommé par un jeton aléatoire, jamais servi sans session |
| `portfolio-admin` | `freelance/finances/placements/` | Rapport d'un relevé de placement, nommé par un jeton aléatoire, jamais servi sans session |

Les deux buckets se partagent sur l'accès en lecture, pas sur l'auteur, l'espace admin écrivant dans les deux : `portfolio-assets` porte ce qu'une route publique sert, `portfolio-admin` ce qui n'est lu qu'authentifié. Le partage reprend celui des schémas de la base ([ADR-018](adrs/018-cloisonnement-donnees.md)) : `public` ↔ `portfolio-assets`, `freelance` et `finances` ↔ `portfolio-admin/freelance/`, un sous-dossier par domaine ajouté quand le besoin arrive, `freelance/finances/` pour les finances : une clé d'objet dit ainsi à elle seule quel domaine la référence, quel bucket la porte, quelle route la sert et quel token y accède. Le logo d'entreprise fait exception, servi sans session seulement si l'entreprise a un projet publié : celui d'un prospect du CRM reste invisible. Chaque bucket, en juridiction `eu`, a son double `-dev` et son propre token. Un cinquième, `portfolio-backups`, porte les sauvegardes de la base.

Post-MVP, un bucket `documents-prives`, pendant de la base du même nom, sera détenu par le seul service `rag-documents`. Le RAG lit les documents en place (token en lecture seule, préfixes autorisés, clé, ETag et date d'indexation en base), sans dossier dédié ni copie : une copie diverge de son original, et ce qui est indexé est une décision, pas un emplacement.

### File Processing

Optimisation images via `next/image` (built-in). Pas de pipeline dédié pour les images du site.

Les documents PDF de l'app (CRA d'une mission d'abord) se fabriquent côté serveur à chaque demande, sans stockage : mise en page par `@react-pdf/renderer`, pièces jointes et pied de page par `@cantoo/pdf-lib` ([ADR-028](adrs/028-generation-pdf.md)).

Le logo d'une entreprise est traité côté serveur avant son stockage dans R2 (`src/server/company-logo/normalize-icon.ts`) : `sharp`, avec `decode-ico` pour extraire la plus grande image d'un ICO que `sharp` ne lit pas. Formats acceptés : PNG, JPEG, WebP, GIF, SVG et ICO, prouvés sur leurs octets (`src/server/file-proof.ts`). Un SVG est lu sans être exécuté et rendu sans charger de ressource externe : seul le PNG est conservé. Sortie en PNG, ramenée à 256 px de côté au plus sans agrandissement. Une icône raster dont le plus grand côté est sous 32 px est rejetée, un SVG est rendu à 256 px avant ce contrôle.

### Message Queue / Event Streaming

Aucun bus de messages ni broker d'événements. Les files de jobs vivent dans `agent-os`, hors de ce dépôt ([ADR-019](adrs/019-communication-inter-services.md)), les appels inter-services sont synchrones en HTTP interne. Exception, le flux des sessions Claude Code d'`agent-os` (état des runs, texte des sessions, étapes d'outils, tâches et sous-agents) remonte en Server-Sent Events sur le même réseau interne, puis ce dépôt le relaie au navigateur ([ADR-026](adrs/026-execution-claude-code-abonnement.md)). Les réponses du chatbot public arriveront elles aussi au fil de l'eau : ce dépôt traduira les deux flux vers un même format d'événements ([ADR-027](adrs/027-composants-chat.md)).

---

# 🔄 Diagramme de Séquence

Flux critique : soumission du formulaire de contact.

```mermaid
sequenceDiagram
    actor Visiteur
    participant Page as Page /contact<br>(Client)
    participant Action as Server Action<br>submitContact
    participant Limiter as Rate limiter<br>(mémoire, 5 / 10 min / IP)
    participant Zod as Validation<br>(Zod)
    participant Mailer as nodemailer<br>(SMTP IONOS)
    participant Email as Boîte mail<br>thibaud-geisler.com

    Visiteur->>Page: Remplit et soumet le formulaire
    Page->>Action: Appel Server Action avec FormData
    alt Honeypot website rempli (bot)
        Action-->>Page: Succès simulé, aucun envoi
        Page-->>Visiteur: Confirmation envoi
    else Honeypot vide
        Action->>Limiter: check(ip, max, windowMs)
        alt Quota dépassé
            Limiter-->>Action: refusé + retryAfterSeconds
            Action-->>Page: message rate_limit
            Page-->>Visiteur: Trop de tentatives, réessayer plus tard
        else Quota disponible
            Limiter-->>Action: autorisé
            Action->>Zod: Validation des champs
            alt Données invalides
                Zod-->>Action: Erreurs par champ
                Action-->>Page: Erreurs + valeurs saisies conservées
                Page-->>Visiteur: Affiche les erreurs
            else Données valides
                Zod-->>Action: OK
                Action->>Mailer: sendMail(from, to, replyTo, corps)
                alt Envoi réussi
                    Mailer->>Email: Email via SMTP IONOS
                    Action-->>Page: Succès
                    Page-->>Visiteur: Confirmation envoi
                else Échec SMTP
                    Mailer--xAction: Exception
                    Action-->>Page: message smtp_error
                    Page-->>Visiteur: Erreur d'envoi
                end
            end
        end
    end
```

Flux secondaire : affichage d'une page projet (case study).

```mermaid
sequenceDiagram
    actor Visiteur
    participant Shell as Page /projets/[slug]<br>(Server Component)
    participant Content as CaseStudyContentAsync<br>(streamé dans Suspense)
    participant Query as findPublishedBySlug<br>(use cache, cacheTag projects)
    participant Prisma as Prisma ORM
    participant PG as PostgreSQL

    Visiteur->>Shell: Accède à /projets/mon-projet
    Shell-->>Visiteur: Shell + skeleton envoyés immédiatement (PPR)
    Shell->>Content: Rend le contenu dans la Suspense boundary
    Content->>Query: findPublishedBySlug(slug, locale)
    alt Data Cache chaud
        Query-->>Content: Projet localisé, sans requête SQL
    else Data Cache froid
        Query->>Prisma: findFirst({ slug, status: PUBLISHED })
        Prisma->>PG: SELECT ... FROM Project WHERE slug = $1 AND status = PUBLISHED
        PG-->>Prisma: Ligne projet + relations
        Prisma-->>Query: Project + relations, localisé ensuite
    end
    alt Projet publié trouvé
        Content-->>Visiteur: Contenu du case study streamé
    else Absent ou en brouillon
        Content->>Content: notFound()
        Content-->>Visiteur: Page 404
    end
```

---

# 🛠️ Infrastructure, Sécurité & Observabilité

## 🚀 Infrastructure

### Hébergement

VPS IONOS, Dokploy self-hosted : Dokploy builde l'image sur le VPS depuis le dépôt (tête de `main` au tag de release) et lance le `compose.yaml`, sans registre. Le build ne lit aucune base ([ADR-022](adrs/022-rendu-public-sans-donnee-au-build.md)), ce qui le rend possible. Cf. [ADR-005](adrs/005-hebergement-dokploy-vs-vercel.md), exploitation dans [PRODUCTION.md § CI/CD & Déploiement](PRODUCTION.md#-cicd--déploiement).

### Conteneurisation

Docker + Docker Compose côté application (service `nextjs` uniquement). PostgreSQL est une Dokploy Database séparée, jointe via le réseau interne Dokploy.

### CI/CD

GitHub Actions porte deux workflows : CI (lint, typecheck, tests, build, audit non bloquant) et release-please (PR de release puis tag `vX.Y.Z`, authentifié par GitHub App pour que la CI de la PR tourne ; à la release, release Sentry). Dokploy builde et déploie au tag de release, jamais sur un merge `main` direct. Détail : [PRODUCTION.md § CI/CD & Déploiement](PRODUCTION.md#-cicd--déploiement).

### Environnements

| Environnement | Description | Config |
|---------------|-------------|--------|
| `development` | Local sur machine dev | `.env` (modèle : `.env.example`) |
| `test` | Vitest, base PostgreSQL dédiée, dérivée de celle de dev | `vitest.global-setup.ts` |
| `production` | VPS IONOS via Dokploy | Variables d'env Dokploy |

> Variables validées par `src/env.ts`, liste dans [PRODUCTION.md § Variables d'Environnement](PRODUCTION.md#variables-denvironnement).

### Sécurité Infrastructure

- **Secrets** : variables d'environnement gérées dans Dokploy (jamais dans le repo)
- **Réseau** : seuls les ports 80/443 exposés publiquement (reverse proxy Dokploy)
- **HTTPS** : certificats Let's Encrypt automatiques via Dokploy. Options TLS de Traefik au profil Mozilla *intermediate* : TLS 1.2 minimum, `sniStrict` actif, donc une connexion sur l'IP nue est refusée dès le handshake. Note A+ chez SSL Labs (relevé du 2026-09-21)

### Scalabilité & Performance

- **Scalabilité** : verticale (upgrade VPS) si besoin, trafic initial faible
- **Performance frontend** : Partial Prerendering (shell statique + streaming dynamique via `<Suspense>`) + `next/image` pour l'optimisation des images
- **Cache** : cf. § Données & Cache

## 🔐 Sécurité Globale

### Stratégie Sécurité

OWASP Top 10 comme référence : durcissement des headers, validation stricte des entrées. Données au repos : [§ Protection Données](#protection-données).

### Authentification

Better Auth avec Google OAuth comme unique provider, aucun provider Credentials. Whitelist email single-user via le hook `databaseHooks.user.create.before` : seul `ADMIN_EMAIL` peut créer un compte, tout autre compte lève une `APIError` et redirige vers `/admin/login?error=FORBIDDEN`. Aucune adresse IP conservée en session : le hook `databaseHooks.session.create.before` la retire avant écriture, l'IP ne servant qu'au rate limiting en mémoire de Better Auth (`disableIpTracking` le couperait aussi). Session réservée à l'espace admin, de 24 heures depuis la connexion et sans prolongation, pages publiques sans auth ; la route MCP des agents s'authentifie par clé d'API ([§ Protection API](#protection-api)). Cf. [ADR-002](adrs/002-auth-better-auth-google-oauth.md).

### Autorisation

Trois couches sur `/admin`. Le proxy Next.js oriente : sans cookie de session, redirection vers `/admin/login`, sans appel BDD ni validation de signature. `getCurrentUser()` autorise : session validée en base, `ADMIN_EMAIL` revérifié (le hook de whitelist ne tourne qu'à la création du compte), `unauthorized()` sinon, objet user et token taintés. Il est appelé par le layout du groupe `(protected)`, par chaque page du groupe, et en tête de chaque Server Action admin : Next rend page et layout en parallèle et sérialise le payload de la page même quand le layout refuse, et une action exportée reste joignable sans passer par l'écran.

### Protection API

- **Rate limiting formulaire contact** : compteur IP in-memory simple dans la Server Action, décision d'implémentation, pas d'ADR dédié
- **Rate limiting chatbot** (post-MVP) : décision architecturale à prendre (coût LLM en jeu), cf. [ADR-014](adrs/014-rate-limiting-chatbot.md)
- **Route MCP** (`/api/mcp/<domaine>`) : une clé d'API `@better-auth/api-key` par usage, ses `permissions` limitées à ses domaines, jamais la session admin. La route refuse elle-même, avant le SDK : `Origin` étranger, rate limit par IP avant toute lecture en base, domaine inconnu, clé absente ou invalide, domaine hors des `permissions`. Le plugin borne en plus chaque clé. Seuils : [PRODUCTION.md § Rate Limiting](PRODUCTION.md#rate-limiting). Cf. [ADR-025](adrs/025-acces-agents-app.md)
- **Route de dépôt** (`PUT /api/mcp/uploads/<jeton>`) : seconde étape de `<domaine>_upload`, sans clé d'API, hors du proxy : le jeton à usage unique de l'adresse est le seul justificatif. Ordre des contrôles, du moins coûteux au plus coûteux : `Origin`, rate limit par IP, `Content-Length` présent et dans `MAX_FILE_BYTES` (le ticket reste intact jusque-là), consommation atomique du ticket, taille annoncée dans son maximum, lecture du corps en flux plafonné, type réel lu dans les octets (seul le contenu fait foi, jamais l'en-tête), puis écriture par la cible du domaine. Tout refus après la consommation brûle le ticket. Le jeton n'est jamais loggé, seul le `keyId` du ticket relie une ligne à sa clé. Seuils et statuts : [PRODUCTION.md § Taille des requêtes](PRODUCTION.md#taille-des-requêtes). Cf. [ADR-025](adrs/025-acces-agents-app.md)
- **Webhook GitHub** (`POST /api/webhooks/github`) : route publique, hors du proxy, la signature de GitHub est son seul justificatif. Ordre des contrôles, du moins coûteux au plus coûteux : rate limit par IP, taille annoncée puis lue en flux plafonné, signature HMAC-SHA256 du corps brut comparée en temps constant, puis seulement la lecture du JSON. Sont ignorées les pull requests d'un fork, que n'importe qui ouvre sur un dépôt public, et celles vers une autre branche que `develop` ou `main`. Aucun détail dans la réponse. Seuils, réponses et livraison manquée : [PRODUCTION.md § Webhook GitHub](PRODUCTION.md#webhook-github)
- **CORS** : aucune configuration. Les API routes servent des consommateurs de même origine, les routes MCP et de dépôt des clients hors navigateur, dont l'origine est validée. À poser si un client navigateur tiers apparaît
- **Validation** : Zod sur toutes les entrées utilisateur (Server Actions + API routes)

### Protection Données

- **Transit** : HTTPS/TLS obligatoire (Dokploy + Let's Encrypt)
- **Repos** : fichiers privés chiffrés par l'app avant leur dépôt sur R2 (cf. [ADR-029](adrs/029-chiffrement-fichiers-prives.md)) ; textes et montants en clair dans la BDD PostgreSQL, joignable du seul réseau interne Docker (DNS Dokploy)
- **Logs applicatifs** : l'adresse IP n'est jamais journalisée en clair, uniquement un hash SHA-256 salé tronqué (`ip_hash`), soit de l'observabilité sans donnée personnelle réversible
- **Données personnelles de tiers** : les contacts, prospects et entreprises nominatifs du domaine freelance, dans le schema `freelance`, relèvent du Traitement 7 du registre des traitements et de la finalité « prospection et relations professionnelles » de la politique de confidentialité. Les gardes techniques vivent dans `src/server/crm/person-guards.ts` et la conservation de 3 ans dans `src/lib/crm/person-retention.ts`. Traitement des demandes : [PRODUCTION.md § Demandes RGPD](PRODUCTION.md#demandes-rgpd).

### Conformité Cookies / RGPD

Gestion du consentement via `c15t` (`ConsentProvider` monté dans `src/app/providers.tsx`). Catégories utilisées : `necessary` (toujours actif) et `marketing` (opt-in explicite). Mode `local` (`local()` de `c15t/react`) : aucun appel à un backend c15t, l'état de consentement est persisté côté client.

Flow de gating Calendly :

1. La page `/contact` rend `CalendlyWidget` côté client
2. Le composant lit l'état de consentement via les hooks c15t et n'instancie `react-calendly` que si la catégorie `marketing` est accordée
3. Tant que le consentement n'est pas donné, un fallback invite l'utilisateur à ouvrir `ConsentDialog` pour accepter les cookies marketing
4. Au refus ou révocation, le widget est démonté, aucun cookie tiers Calendly n'est posé

Composants associés : `src/app/providers.tsx` (provider racine), `src/components/cookies/consent-language-sync.tsx` (sync locale next-intl ↔ c15t), `src/lib/cookies/build-legal-links.ts` (liens mentions / politique). Les modèles BDD `Publisher` et `DataProcessing` documentent le côté éditorial (mentions légales, registre des sous-traitants).

## 📊 Observabilité

### Logs

Pino, logger JSON structuré. Output stdout, visible dans l'onglet Logs de Dokploy. Niveau `info` en production, `debug` en développement, surchargeable par `LOG_LEVEL`. *(Choix retenu, aucun ADR dédié.)*

### Monitoring

- **Umami** : analytics self-hosted prévu post-MVP (RGPD-friendly, sans cookies, compatible PostgreSQL). Cf. [ADR-007](adrs/007-analytics-umami.md)
- **Sentry** : cloud. Périmètre retenu : capture d'erreurs (serveur, edge et navigateur) et tracing serveur (routes, pages, queries Prisma), sans tracing navigateur ni Session Replay. Limite connue du tracing des Server Actions : [knowledges/sentry.md](knowledges/sentry.md)
- **Logfire ou Langfuse** (post-MVP) : traces LLM des services IA, en cloud, via OpenTelemetry émis nativement par PydanticAI

Sentry et Logfire ou Langfuse ne sont pas auto-hébergés : leur empreinte mémoire est incompatible avec le VPS. Umami reste self-hosted, son empreinte étant sans commune mesure. Cf. [ADR-017](adrs/017-observabilite-cloud.md).

### Alerts

Sonde externe sur `/api/health` et notification Dokploy d'échec de build. Seuils et canaux : [PRODUCTION.md § Observabilité](PRODUCTION.md#-observabilité).

## 🧪 Tests

### Stratégie de Tests

- **Tests unitaires** : fonctions pures, helpers, schémas Zod, Server Actions critiques dont le formulaire contact et les actions CRUD de l'espace admin (Prisma mocké)
- **Tests d'intégration** : routes à effets de bord et queries Prisma sur la base de test
- **Tests e2e** : non prévus pour le MVP (ajout si l'espace admin devient complexe)

### Tools

- **Vitest** : tests unitaires et intégration *(choix retenu, aucun ADR dédié)*
- **Testing Library** : rendu et interaction composants React *(choix retenu, aucun ADR dédié)*

### Environnement de Test

- **Base de test** : une par worker Vitest, `<base de DATABASE_URL>_test_<hash du checkout>_<n>`, copiée d'un modèle migré une fois par `vitest.global-setup.ts`, recréée au démarrage du run suivant (aucun DROP en fin de run, il force un checkpoint coûteux) ; deux checkouts sur le même serveur ne se touchent pas. Tout DROP ou reset est refusé sur un nom qui ne suit pas ce motif. Le reset par test ne vide que les tables écrites par le fichier. Local : `portfolio_dev_test_<hash>_1`, `_2`
- **CI** : service container PostgreSQL éphémère (GitHub Actions), créé pour la durée du job et détruit automatiquement, données en tmpfs
- **Projets Vitest** : `dom` (jsdom, composants et hooks), `node` (logique pure), `server` (code serveur, route handlers) et `integration` (base par worker), routés par motif de fichier. Détail : `.claude/rules/vitest/setup.md`. Workers : `TEST_WORKERS` du Justfile (la moitié des cœurs de la machine par défaut, au moins 2, surchargeable par l'environnement)
- **Services externes** : SMTP toujours mocké, les appels nodemailer ne sont jamais réels

### Coverage

Plancher du socle qualité (80 % lignes et branches, fusion unit + server + integration) dans `just test`, mesuré sur `server`, `lib`, `hooks`, `i18n`, `app/api` et `config`. Écart : l'UI (`components`, `app` hors `api`, `proxy.ts`, `instrumentation*.ts`) est hors mesure, aucun test de composant n'existe et son rendu est couvert par la recette `/verify` (Playwright).

---

# 📝 Diagrammes & ADRs

## Diagrammes

- **Diagramme de composants** : cf. § Architecture Globale
- **Diagramme de séquence** : cf. § Diagramme de Séquence

## ADRs (Architecture Decision Records)

### Décisions actées

- [ADR-001 : Monolithe Next.js fullstack](adrs/001-monolithe-nextjs-fullstack.md)
- [ADR-002 : Authentification Better Auth + Google OAuth](adrs/002-auth-better-auth-google-oauth.md)
- [ADR-003 : Case studies en pages dédiées](adrs/003-case-studies-pages-dedicees.md)
- [ADR-004 : PostgreSQL dès le MVP](adrs/004-postgresql-des-le-mvp.md)
- [ADR-005 : Hébergement Dokploy self-hosted](adrs/005-hebergement-dokploy-vs-vercel.md)
- [ADR-006 : Stratégie démos : hub vers domaines autonomes](adrs/006-strategie-demos-hub.md)
- [ADR-007 : Analytics Umami self-hosted](adrs/007-analytics-umami.md)
- [ADR-008 : Single repository](adrs/008-single-repository.md)
- [ADR-009 : UI System : shadcn/ui hybride + effets visuels](adrs/009-ui-system.md)
- [ADR-010 : i18n : next-intl](adrs/010-i18n.md)
- [ADR-011 : Stockage assets sur Cloudflare R2](adrs/011-stockage-assets.md)
- [ADR-015 : Découpage en services par frontière d'exécution](adrs/015-decoupage-services.md)
- [ADR-016 : Accès LLM : OpenRouter, sans gateway auto-hébergée](adrs/016-acces-llm.md)
- [ADR-017 : Observabilité en cloud, pas en self-hosted](adrs/017-observabilite-cloud.md)
- [ADR-018 : Cloisonnement des données : deux bases, schemas par domaine](adrs/018-cloisonnement-donnees.md)
- [ADR-019 : Communication inter-services : HTTP interne, jamais exposé](adrs/019-communication-inter-services.md)
- [ADR-020 : Le portfolio comme Backend For Frontend](adrs/020-portfolio-bff.md)
- [ADR-021 : Routing de l'espace admin, hors du segment de locale](adrs/021-routing-espace-admin.md)
- [ADR-022 : Rendu public sans donnée au build](adrs/022-rendu-public-sans-donnee-au-build.md)
- [ADR-023 : Logos d'entreprise récupérés depuis le site de l'entreprise](adrs/023-source-logos-entreprise.md)
- [ADR-024 : Éditeur markdown des champs texte longs de l'espace admin](adrs/024-editeur-markdown-admin.md)
- [ADR-025 : Accès des agents à l'app](adrs/025-acces-agents-app.md)
- [ADR-026 : Exécution de Claude Code sur l'abonnement](adrs/026-execution-claude-code-abonnement.md)
- [ADR-027 : Composants de chat : primitives shadcn/ui et flux d'événements propre au portfolio](adrs/027-composants-chat.md)
- [ADR-028 : Génération de PDF dans le portfolio](adrs/028-generation-pdf.md)
- [ADR-029 : Chiffrement des fichiers privés par l'app](adrs/029-chiffrement-fichiers-prives.md)

> Les ADR-015 à 020 sont **transverses** : ils engagent aussi `ai-kit`, `agent-os`, `portfolio-chatbot` et `rag-documents`, dépôts distincts qui y renvoient par lien plutôt que d'en recopier le contenu. L'ADR-026 engage aussi `agent-os` et `ai-kit`. Le présent document décrit l'application Next.js ; les services externes sont décrits dans leurs dépôts respectifs.

### À décider

- [ADR-012 : API LLM pour le chatbot RAG](adrs/012-api-llm-chatbot-rag.md), réduit au seul choix du modèle par l'ADR-016
- [ADR-014 : Rate limiting chatbot public](adrs/014-rate-limiting-chatbot.md)

### Dépréciées

- [ADR-013 : Blog : PostgreSQL](adrs/013-blog-stockage.md)

---

# 🚀 Évolutions Futures (Post-MVP)

> Ce qui suit distingue ce que porte **ce dépôt** de ce qui vit dans les dépôts voisins ([ADR-015](adrs/015-decoupage-services.md), [ADR-020](adrs/020-portfolio-bff.md)).

**Dans ce dépôt** (l'espace admin et ses domaines livrés sont décrits en § Autorisation et § Base de Données Principale)

- **Publications LinkedIn** : données, écrans et règles déterministes en TypeScript ici, en feature distincte de `BRAINSTORM.md` ([ADR-020](adrs/020-portfolio-bff.md))
- **Interfaces de pilotage** : commande de la rédaction assistée, recherche documentaire. L'écran est ici, l'exécution ailleurs : l'admin lance les sessions d'`agent-os` et affiche leur état, leurs attentes et leur fin arrivent sur le téléphone par Telegram ([ADR-026](adrs/026-execution-claude-code-abonnement.md))
- **Restitution de l'audience** : script de suivi Umami ([ADR-007](adrs/007-analytics-umami.md)), puis écrans de synthèse lisant son API, à spécifier

**Dans les dépôts voisins**

- **Chatbot RAG public** : front ici, RAG et appel au modèle dans `portfolio-chatbot`. Principal poste facturé au token ([ADR-016](adrs/016-acces-llm.md))
- **Rédaction assistée** : exécutée par `agent-os`, qui pilote Claude Code par l'Agent SDK sur l'abonnement, uniquement sur action du propriétaire ([ADR-026](adrs/026-execution-claude-code-abonnement.md))
- **Documents personnels** : `rag-documents`, base isolée, jamais exposée ([ADR-018](adrs/018-cloisonnement-donnees.md))

**Hors application**

- **Umami** : instance analytics self-hosted sur Dokploy, service séparé ([ADR-007](adrs/007-analytics-umami.md))
- **Intégrations** : LinkedIn (publication assistée et prospection, sous réserve des limites de l'API officielle) et Indy (import des factures qu'il émet et des déclarations, enregistrées à la main dans l'app d'ici là), à étudier selon le besoin réel

> **Blog** : retiré du périmètre, cf. [ADR-013](adrs/013-blog-stockage.md).

---

# 🔗 Ressources

## Documentation Officielle

- [Next.js](https://nextjs.org/docs)
- [Prisma](https://www.prisma.io/docs)
- [Better Auth](https://better-auth.com/docs)
- [Dokploy](https://dokploy.com/docs)
- [Pino](https://getpino.io)

## Ressources Complémentaires

- [shadcn/ui](https://ui.shadcn.com) : bibliothèque UI retenue (ADR-009)
- [Magic UI](https://magicui.design) : effets visuels copy-paste (ADR-009)
- [Aceternity UI](https://ui.aceternity.com) : effets visuels copy-paste (ADR-009)
- [next-intl](https://next-intl-docs.vercel.app) : i18n App Router retenu (ADR-010)
- [Umami Analytics](https://umami.is/docs)
