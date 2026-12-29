---
title: "BRAINSTORM : Vision & Idéation Projet"
description: "Vision globale du portfolio personnel thibaud-geisler.com : plateforme de crédibilité, hub de démos et outils internes freelance."
date: "2026-11-12"
keywords: ["brainstorm", "portfolio", "freelance", "platform", "ia", "rag", "admin"]
scope: ["docs", "planning"]
technologies: ["Next.js", "PostgreSQL", "Prisma", "Docker", "Dokploy", "Cloudflare R2", "Sentry", "Python"]
---

# 🎯 Vision Projet

## Type de Projet

Plateforme web personnelle : portfolio professionnel + hub de démos d'applications + outils internes freelance (post-MVP)

## Nom du Projet

- **Nom lisible** : Thibaud Geisler Portfolio
- **Repository Git** : `thibaud-geisler-portfolio`
- **Domaine** : `thibaud-geisler.com`

## Description

Plateforme personnelle servant de vitrine professionnelle et de hub central pour présenter mes compétences, mes projets et mes services en IA, développement full-stack et formation. Conçue dès le départ pour évoluer vers une plateforme interne de gestion freelance (espace admin, CRM, outils), mais sans sur-ingénierie initiale.

Le site ne démo pas les applications lui-même : il sert de répertoire central pointant vers des démos autonomes hébergées sur leurs propres domaines.

## Problème Résolu

Les portfolios classiques montrent des screenshots et du code, mais ne permettent pas aux clients de juger concrètement le niveau technique, particulièrement en IA. La dispersion des outils (portfolio, CRM, notes, prospection) sur plusieurs services externes complique la gestion de l'activité freelance.

**Pain Points** :

* Difficulté pour les clients de juger le niveau réel d'un développeur, notamment en IA
* Manque de démonstrations interactives dans les portfolios traditionnels
* Multiplication des outils pour gérer clients, leads et projets
* Manque de cohérence entre image publique et outils internes utilisés au quotidien

**Solution** :

Une plateforme personnelle dynamique présentant services, projets et compétences, avec liens vers des démos live d'applications. À terme, intégration d'un chatbot IA (RAG) et d'un espace admin interne freelance, sans jamais devenir un produit SaaS ou multi-utilisateur.

---

# 🏗️ Architecture

## Type

Monolithe web fullstack avec séparation logique entre partie publique et espace admin privé.

## Organisation Code

Single repository pour l'application Next.js : site public, espace admin, composants partagés. Ce n'est **pas** un monorepo (pas de `packages/api`, `packages/ui`).

Post-MVP, les traitements longs et l'IA sortent dans des dépôts voisins, découpés par frontière d'exécution et non par domaine métier ([ADR-015](adrs/015-decoupage-services.md)).

---

# 🛠️ Stack Technique Envisagée

## Backend

* Langage : TypeScript
* Framework : Next.js (API routes / Server Actions)
* Database : PostgreSQL (introduite **dès le MVP**)
* ORM : Prisma

## Frontend

* Framework : Next.js (App Router, React)
* UI System : shadcn/ui hybride + Magic UI / Aceternity UI pour effets visuels (voir ADR-009)
* Dark/Light mode : contrainte UX, pas une feature produit

## Infrastructure

* Hébergement : Dokploy (self-hosted)
* Conteneurisation : Docker + Docker Compose. PostgreSQL provisionné comme Dokploy Database autonome, joint par le réseau interne
* CI/CD : GitHub Actions, déploiement par Dokploy au tag de release, build de l'image sur le VPS (pipeline détaillé dans [ARCHITECTURE.md](ARCHITECTURE.md))
* Domaine & SMTP : IONOS

## Services Externes

* **SMTP IONOS** : envoi d'emails via formulaire de contact
* **Calendly** : prise de rendez-vous intégrée à la page Contact
* **Cloudflare R2** : stockage des assets, servis par l'app ([ADR-011](adrs/011-stockage-assets.md))
* **Google OAuth** : connexion à l'espace admin, via Better Auth ([ADR-002](adrs/002-auth-better-auth-google-oauth.md))
* **API LLM** (post-MVP) : chatbot IA avec RAG, accès tranché par [ADR-016](adrs/016-acces-llm.md)
* **Umami** (post-MVP) : analytics self-hosted sur Dokploy, service séparé dont le portfolio n'embarque que le script de suivi
* **Sentry** (erreurs) et **Logfire ou Langfuse** (traces LLM, post-MVP) : en cloud ([ADR-017](adrs/017-observabilite-cloud.md))
* **Indy API**, **LinkedIn** (tardifs) : à étudier selon le besoin réel

---

# 🚀 Features

## MVP

### Feature 1 : Pages publiques portfolio

Ordre narratif de la nav : Accueil → Services → Projets → À propos → Contact. L'offre d'abord, la preuve ensuite, la personne en dernier avant l'action.

**`/` Accueil**
- Hero : nom, positionnement IA, accroche forte
- Teaser services (3 offres résumées)
- 2-3 projets récents mis en avant
- CTA : prendre un appel / voir les projets

**`/services`**
- IA & Automatisation (détail de l'offre)
- Développement Full-Stack
- Formation IA en entreprise
- CTA par service

**`/projets`**
- Liste des projets et case study de chacun sur `/projets/[slug]` : Feature 2

**`/a-propos`**
- Parcours et positionnement
- Stack technique (validée par les projets vus juste avant)
- Approche de travail / personnalité
- CV téléchargeable (bouton principal) + lien discret dans le footer et sur `/contact`
- Quelques chiffres clés (années d'expérience, projets livrés...)

**`/contact`**
- Formulaire de contact, Calendly et liens réseaux : Feature 4
- Lien CV téléchargeable (discret)

Présentation du positionnement par ordre de priorité :

1. Intelligence Artificielle & Automatisation
2. Développement Full-Stack
3. Formations IA en entreprise (présentiel, plusieurs niveaux, offre détaillée à définir)

### Feature 2 : Projets (liste + case studies)

Coeur du portfolio. Données stockées en base de données dès le MVP.

Chaque projet porte : un titre, une description courte, une stack technique (badges), des liens GitHub et démo, un type (client / personnel), un statut de publication, un format (API, Web App, CLI, IA...) et des métadonnées contextuelles pour les missions clients (entreprise, mode de travail, type de contrat). Le schéma BDD détaillé est dans [ARCHITECTURE.md](ARCHITECTURE.md).

**Page `/projets` :**
* Liste avec filtres client / personnel
* Cards : titre, format, stack (badges avec icônes), lien démo, lien GitHub

**Page `/projets/[slug]` (case study) :**
* Contexte et objectifs
* Défis principaux rencontrés
* Solution mise en place
* Captures d'écran ou schémas
* Lien GitHub et lien démo
* Rendu : [ADR-022](adrs/022-rendu-public-sans-donnee-au-build.md)

Voir [ADR-003](adrs/003-case-studies-pages-dedicees.md) pour le choix pages dédiées vs modales.

### Feature 3 : Gestion et exposition des assets

Stockage et mise à disposition publique dès le MVP :

* CV téléchargeable (PDF)
* Images de projets (screenshots, schémas)
* Documents publics

Stockage sur Cloudflare R2, servi exclusivement via la route API catch-all `/api/assets/[...path]`, jamais depuis `public/` ([ADR-011](adrs/011-stockage-assets.md)).

### Feature 4 : Formulaire de contact

* Envoi de message via SMTP IONOS (Server Action + Zod + nodemailer)
* Widget Calendly inline (lib `react-calendly`)
* Liens réseaux professionnels

### Feature 5 : SEO & Référencement

Transversal, à implémenter avant la mise en production :

* Metadata Open Graph + Twitter Cards par page (titre, description, hreflang FR/EN, noindex auto hors prod)
* OG images dynamiques 1200×630 (ImageResponse Next.js)
* `sitemap.xml` généré dynamiquement (slugs projets + alternates hreflang)
* `robots.txt`
* JSON-LD `ProfilePage` + `Person` (Wikidata `knowsAbout`) + `BreadcrumbList` (best practice 2026 pour Knowledge Panel + rich results E-E-A-T)
* `llms.txt` pour AI engines (ChatGPT, Perplexity, Claude search, GEO 2026)

### Feature 6 : Support multilingue (FR / EN)

Basculement entre français et anglais pour toucher des clients nationaux et internationaux.

* Langue principale : français
* Détection automatique de la langue du navigateur via le proxy (redirection vers `/fr` ou `/en`)
* Librairie i18n : next-intl (acté, voir ADR-010)

**Important : à câbler dès le début du développement**, ajouter l'i18n après coup oblige à réécrire tout le contenu.

### Feature 7 : Conformité légale

Pages légales et consentement cookies, obligatoires avant la mise en production publique (LCEN France, loi e-commerce Luxembourg, RGPD, directive ePrivacy). Le formulaire de contact collecte des données personnelles dès le premier visiteur EU, et Calendly inline pose des cookies tiers marketing.

* Pages `/mentions-legales` et `/confidentialite` (politique RGPD art. 13/14, base légale intérêt légitime pour le formulaire de contact, rétention 3 ans maximum, transfert hors UE de Calendly via Data Privacy Framework)
* Bandeau de consentement cookies conforme CNIL, `c15t` en mode local : Accept all / Reject all au même niveau visuel, opt-in granulaire par finalité, durée de cookie 13 mois maximum. Sans impact sur les Core Web Vitals (chargé après FCP, position `fixed`), contenu indexable servi avant consentement
* Gating du widget Calendly, qui ne charge qu'après consentement de la catégorie marketing, et CSP synchronisée : `*.calendly.com` n'est autorisé qu'à ce moment. Umami, sans cookies, n'exige aucun consentement et s'ajoutera simplement à la CSP
* Registre des traitements (RGPD art. 30), obligatoire (le formulaire de contact et les logs sont des traitements réguliers), tenu hors du dépôt

Exclu : CGV (pas de vente en ligne) et CGU (pas de compte utilisateur).

---

## Post-MVP

> Le post-MVP dépasse le périmètre de ce dépôt. Le portfolio porte **les interfaces, l'authentification et le CRUD synchrone** ; les traitements longs, l'IA et l'exécution d'agents vivent dans des dépôts voisins. Le découpage et son critère sont actés dans [ADR-015](adrs/015-decoupage-services.md), la répartition des responsabilités dans [ADR-020](adrs/020-portfolio-bff.md).

Les features sont numérotées dans l'ordre de priorité, chacune avec ses prérequis. L'espace admin (Feature 1) est le prérequis commun de toutes celles qui ont un écran : il n'est cité que là où il est le seul. Chaque domaine livre ensemble son CRUD, ses outils pour les agents et ses jobs, sur les socles posés par les outils de l'app (Feature 3) et les agents internes (Feature 4).

### Feature 1 : Espace admin

Interface privée **single-user**, en français uniquement, accessible au seul compte autorisé. Structure et authentification : [ADR-021](adrs/021-routing-espace-admin.md) et [ADR-002](adrs/002-auth-better-auth-google-oauth.md).

Elle pilote l'ensemble de l'écosystème, y compris ce qui s'exécute ailleurs :

* Créer et modifier les projets, les tags, les contenus et les assets du site
* Suivre les leads, les prospects, les contacts et la facturation
* Consulter l'audience du site
* Déclencher la rédaction assistée et consulter les brouillons produits
* Suivre le cycle de développement des projets et les audits automatisés

Reporté, écran de la maquette à l'appui :

* **Réglages** : modale de préférences de l'espace admin (thème, lignes par page par défaut, raccourcis clavier), écran `dlgSettings`

Prérequis : le MVP en production.

### Feature 2 : Domaine freelance CRM

Reprise du CRM tenu dans Notion : entreprises, leads, actions de prospection, contacts, opportunités (missions proposées) et leurs entretiens, revues hebdomadaires, signaux. Une personne n'existe qu'une fois : elle porte son identité et son opposition, et prospect (lead) ou relation durable (contact) sont ses rôles. L'opportunité y va de sa proposition à son acceptation : le suivi de la mission acceptée relève de la Feature 5.

Données et écrans **dans ce dépôt**, avec les jointures vers les projets que cela permet ([ADR-020](adrs/020-portfolio-bff.md)).

Ce qui relève du jugement (sourcing web, enrichissement, rédaction) part dans les agents internes (Feature 4) ; ce qui est déterministe (grille de qualification, indicateurs, échéances de conservation) reste du code TypeScript ici.

Côté entreprises, cette feature comprend, écrans de la maquette à l'appui :

* **Fiche entreprise enrichie** : types, zones, statut de relation, notes ; la date de premier contact, « travaillée », le statut Dormante et les clients finaux d'une ESN se déduisent des actions, des rencontres, des entretiens, des projets et des missions acceptées, jamais saisis. Les vues « Recrutement » et « Prospects » de la liste en dépendent
* **Entité légale créée depuis la fiche** : raison sociale, forme juridique, SIRET, TVA, RCS, capital et adresse, en saisie manuelle ou pré-remplie par un agent (Feature 4) ; sur la société du propriétaire, la date d'assujettissement à la TVA et le régime, dont dépendent les mentions légales du site
* **Panneau de détail** ouvert au clic sur une ligne de liste
* **Logo récupéré depuis le site de l'entreprise** ([ADR-023](adrs/023-source-logos-entreprise.md)) : un bouton lit l'icône déclarée à l'adresse du champ site web, ou sur la capture Wayback que l'admin y met quand le site a disparu, et la stocke dans le bucket d'assets ; le dépôt manuel écrase le fichier

Côté leads, la qualification ICP : critères saisis au formulaire lead ou collectés par un agent (Feature 4), score calculé par l'app avec sa grille.

Reporté :

* **Purge automatique des fiches échues** : leads arrivés au terme de leurs 3 ans (après la relance que demande le registre) et fiches d'opposition au terme des leurs. Elles se suppriment à la main depuis Leads > Tous, filtre « Échéance : Dépassée », ou par un agent qui les liste par `crm_query` et les supprime par `crm_delete` sur proposition acceptée, ce qui respecte déjà la durée annoncée ; l'automatisme ne se justifie pas encore

Prérequis : l'espace admin (Feature 1).

### Feature 3 : Outils de l'app pour les agents

Les actions de chaque domaine exposées aux agents, pour qu'un agent lise et agisse sur l'app sans toucher la base, sous les mêmes règles de validation que l'admin. Un serveur MCP servi par l'app, une adresse par domaine, authentifié par une clé d'API : forme, authentification et conditions de validation dans [ADR-025](adrs/025-acces-agents-app.md).

* **Outils génériques par domaine** : lecture, écriture, suppression et dépôt de fichier, les conditions de chacun dans l'[ADR-025](adrs/025-acces-agents-app.md). Le même générique sert chaque domaine : le CRM et les projets ici, les domaines à venir dans leur feature
* **Domaine portfolio** : les projets du portfolio, leurs tags et les assets du site (CV, branding, images des projets). Projets et tags reçoivent les outils du CRM, statut de publication compris : une modification d'un projet publié part en ligne aussitôt, un projet n'ayant qu'une version. Leur slug est fixé à la création. Le domaine ne figure que sur la clé du poste du propriétaire, jamais sur celle d'`agent-os`
* **Clés d'API** : une par usage (poste, `agent-os`), limitée à ses domaines, créée et révoquée depuis l'admin, affichée une seule fois
* **Clients** : Claude Code sur le poste, les sessions d'`agent-os` (Feature 4) et tout client MCP qui accepte une clé en en-tête. Claude Desktop et claude.ai servent de cas de test, sans écran ni OAuth dédiés
* **Skills freelance** : trois commandes du CRM dupliquées sur les outils de l'app pour les éprouver ; la bascule des skills relève de la Feature 4

Données personnelles : dès que Claude Code lit des leads par ces outils, Anthropic devient destinataire de ces données. Le spec de cette feature met à jour pour ce destinataire le registre des traitements, la politique de confidentialité et l'évaluation d'impact ; les autres destinataires des agents relèvent de la Feature 4.

Specs : [`outils-de-l-app-pour-les-agents`](superpowers/specs/outils-de-l-app-pour-les-agents/).

Prérequis : le CRM (Feature 2).

### Feature 4 : Agents internes

Ce qui demande du jugement dans l'espace admin, exécuté sur l'abonnement Claude plutôt qu'au token ([ADR-016](adrs/016-acces-llm.md)). Chaque exécution est une session Claude Code lancée par le propriétaire dans `agent-os`, avec son environnement complet (configuration globale, skills freelance). L'admin affiche l'état des runs et arrête un run actif par l'API interne d'`agent-os` ; quand une session attend un accord ou une réponse, ou se termine, Telegram prévient le téléphone, d'où se donne la réponse ([ADR-026](adrs/026-execution-claude-code-abonnement.md)). Un alignement, des ouvertures d'outils, une bascule, puis deux briques, sur les outils de l'app (Feature 3) :

* **Alignement du CRM sur les règles de prospection**, avant la bascule, pour que les commandes basculées trouvent dans l'app les statuts, compteurs et faits déduits qu'elles appliquent dans Notion : spec `domaine-freelance-crm/22`
* **Ouvertures des outils de l'app**, avant la bascule, dont les commandes ont besoin : candidats du sourcing, critères de qualification et grille de score, écriture de l'entité légale
* **Bascule des commandes CRM** : les jobs exécutent les commandes des skills freelance, qui doivent alors écrire dans l'app. Les commandes basculent d'abord ; l'instantané complet du CRM Notion et son gel ferment la feature, une fois toute la chaîne validée par une recette de bout en bout (specs `02`, `03` et `09`). Règles de la bascule :
  * un RDV lié à une opportunité que les skills saisissent en Call devient un entretien, ses statuts À faire, Fait et Ignoré passant à Planifié, Fait et Annulé
  * forme commune aux jobs et à l'assistant : un playbook par flux dans le skill du CRM (ne demander que ce qui manque, un récap avant d'écrire), des commandes minces pour les jobs
  * un contenu lu à l'extérieur passe sur la sortie standard, jamais par un fichier relu ensuite : `agent-os` crible le résultat de l'outil qui le lit
  
  Les autres domaines basculent leurs commandes dans leur feature
* **Jobs déclenchés depuis l'admin** : l'IA propose, le propriétaire valide. L'espace admin dépose un job sur l'API interne d'`agent-os` ([ADR-015](adrs/015-decoupage-services.md), [ADR-019](adrs/019-communication-inter-services.md)), qui exécute une commande des skills freelance ; la session lit et écrit dans l'app par ses outils, sous les mêmes règles que l'admin, après la validation du propriétaire relayée sur Telegram. L'app reste seule à écrire dans ses schemas, chaque écriture passant par ses outils (ADR-010 d'`agent-os`). Jobs : ceux du contrat de la spec `03` (Feature 8 d'`agent-os`). Arbitrages du 2026-11-15 :
  * un bouton lance le job ; le badge du run ouvre son fil, où se lisent les étapes d'outils et se répondent les questions, aussi relayées sur Telegram (rendu : Fil commun ci-dessous)
  * l'app garde l'identifiant du dernier run de chaque fiche, d'où viennent la colonne Run et l'état du bouton ; un job échoué ne se relance pas, le bouton en dépose un nouveau
  * les candidats du sourcing s'enregistrent dans l'app en fiches à part, triées dans la vue Sourcing des leads ; « garder » lance un ajout de lead par candidat, avec sa société seule quand il n'a pas de contact ; un candidat trié perd son contact et ne garde que de quoi ne pas être reproposé
  * l'entité légale se valide dans le fil puis s'écrit par les outils, sans état « suggéré » : les outils s'ouvrent à son écriture, sauf sur la société du propriétaire
  * l'agent collecte les critères de qualification, l'app calcule le score avec sa grille ; l'ajout de lead les écrit dès la création
  * les revues se lisent dans le fil et s'écrivent dans les écrans existants (revue hebdo, fiches)
  * la rédaction d'un message de prospection et le journal d'une action passent par l'assistant, pas par un job
* **Assistant interne** : un chat ouvert par un bouton de l'espace admin, en fenêtre flottante que l'admin déplace et redimensionne pour ne pas masquer la page, qui connaît la page en cours ; une page Conversations garde l'historique des conversations. Il tourne sur l'abonnement via `agent-os`, garde sa session d'un message à l'autre, pilote l'app par ses outils et propose ses écritures avant d'écrire, par exemple pour discuter chaque candidat du sourcing avant de le garder. Il passe par la fenêtre de l'admin ; Telegram n'en relaie que les questions et les propositions d'écriture. Il reçoit les skills et commandes freelance et les outils web des jobs (Feature 8 d'`agent-os`) : une demande en conversation (« ajoute Jane Doe de chez Acme ») suit la même procédure qu'un job, questions au fil de l'eau puis une proposition avant d'écrire, acceptée ou refusée ; une correction s'écrit dans le chat et remplace la proposition. Un fichier (PDF, image ou texte) se joint à un message, `agent-os` le remettant à la session (sa feature « Pièces jointes des sessions »). Un message se dicte : dictée locale de Chrome, à corriger avant l'envoi ; en repli, un enregistrement que `agent-os` fait transcrire par `ai-kit` (sa feature « Transcription audio »). Le bot Telegram comme seconde interface de l'assistant (ordres rapides depuis le téléphone, conversation reprise d'un côté à l'autre) relève du Post-MVP d'`agent-os` (feature « Pilotage depuis Telegram »)

La feature comprend le client de l'API interne d'`agent-os` ([ARCHITECTURE.md](ARCHITECTURE.md), [ADR-019](adrs/019-communication-inter-services.md)).

**Fil commun** (arbitrages du 2026-12-23) : le fil d'un job, l'assistant, le fil d'un run de dev ou d'un audit et la session du créateur de specs (Feature 9) rendent le même contrat avec les mêmes composants ; une surface ne ferme une capacité que pour une raison écrite à son spec. Rendu : [DESIGN.md § Conversation et § Arbitrages](DESIGN.md) ; détail et attendus envers `agent-os` : spec [`10-fil-commun`](superpowers/specs/agents-internes/10-fil-commun-design.md).

* une étape d'outil nomme la fiche ou le fichier visé : `agent-os` n'envoie que sa référence (entité et identifiant, chemin), jamais ses données ; l'app lit le nom de la fiche
* sur besoin constaté : message envoyé pendant qu'un run travaille et correction d'un job arrêté, portés par `agent-os` (sa feature « Attente longue et reprise »)

Données personnelles : destinataires et conservation au registre des traitements (Traitement 7) ; ses 30 jours bornent la page Conversations et le fil d'un run, une session plus ancienne ne se reprenant plus. Le spec de cette feature met à jour la politique de confidentialité et l'évaluation d'impact.

Rien de public : le chatbot du site et ses crédits au token restent la Feature 11.

Specs : [`agents-internes`](superpowers/specs/agents-internes/).

Prérequis : les outils de l'app (Feature 3) ; `ai-kit` et `agent-os` implémentés dans leurs dépôts, Feature 8 d'`agent-os` comprise ; pour les pièces jointes, l'envoi de fichiers à une session dans `agent-os` ; pour l'issue d'une proposition ou d'un accord rejoués dans un fil, des événements de réponse et de décision dans le flux d'`agent-os`. Les écrans des jobs se livrent après la bascule des commandes, sur lesquelles ils se jouent en réel.

### Feature 5 : Domaine freelance Missions

Suivi d'une mission une fois acceptée, écran `isMissions` de la maquette. Prolonge l'opportunité acceptée du CRM (Feature 2), sans modèle Mission distinct : une mission est une opportunité acceptée, et un client peut en avoir plusieurs.

* **Phases contractuelles** : un contrat, avenant ou bon de commande de la mission, avec sa période, son TJM, ses jours vendus, son montant, sa date de signature, sa référence de bon de commande et son contrat ; son statut (À signer, En cours, Terminée) et ses jours consommés, sommés depuis les CRA, se déduisent. Le TJM d'une facture vient de sa phase
* **Mission directe ou via une ESN** : chaque phase porte son cocontractant, l'ESN en régie ou le client en direct, proposé d'après l'opportunité ; la facture et les pièces contractuelles (contrat-cadre, bon de commande, feuille de mission) vont à lui, le client final restant le titre de la mission. L'intermédiaire de l'opportunité dit qui a proposé la mission, pas qui la paie
* **Chantiers** : ce que le client demande pendant la mission, rattaché à la mission et non à une phase (statut, type, priorité, estimation, date de prise en charge), en tableau ou en board, avec son contexte, ses epics et leurs tâches, ses points ouverts et ses notes datées. Un epic nomme un résultat, ses tâches cochées disent ce qui est livré et nourrissent le CRA ; un document remis se cite par son lien dans une note
* **CRA** : un compte-rendu d'activité par mois et par mission, avec les jours travaillés au demi-jour, la date d'envoi et ses destinataires parmi les contacts de la mission, son contenu en markdown (prestations par semaine, avancement, besoins) pré-rempli depuis les chantiers, et un document par outil du client (feuille de temps, absences, présence ou autre, en capture ou en PDF). L'app exporte le PDF remis au client, contenu et documents joints. La facture liée vient avec la comptabilité (Feature 6)
* **Outils des relevés** : liste libre sur la fiche entreprise (card Relation de `isCompanyForm`), qui dit quels documents chaque CRA attend
* **Pièces** : contrats, bons de commande et documents des CRA se déposent dans l'app (bucket admin), sans copie sur Drive ; leur chiffrement vient avec les finances (Feature 7), leur copie de secours avec les intégrations externes (Feature 13)
* **Menu** : une entrée par client actif dans le groupe « Suivi mission », avec ses sous-entrées Mission et CRA. Un client est actif tant qu'une de ses missions est en cours (de la première à la dernière phase, intervalle entre deux bons de commande compris, à défaut sur la période de l'opportunité), et sort du menu une fois toutes ses missions terminées
* **Accueil** (`isHome`) : actions du jour, une card de suivi par mission active et agenda ; la card, que la maquette ne dessine pas, se tranche par arbitrage visuel au spec, comme les événements de mission de l'agenda

Côté agents (Feature 4) : les commandes mission du freelance-toolkit (revue du matin et bilan du soir des chantiers, CRA de la semaine) basculent de Notion sur les outils de l'app, en playbooks que suivent les jobs comme l'assistant interne ; les jobs se lancent depuis la page mission, jamais par planification ([ADR-026](adrs/026-execution-claude-code-abonnement.md)). Les sessions d'`agent-os`, jobs et assistant, reçoivent le domaine `missions`, dont chaque écriture passe par une proposition acceptée. Les données Notion du suivi de mission sont reprises dans l'app, puis ses bases gelées.

Prérequis : le CRM (Feature 2), dont la mission acceptée ; les outils de l'app (Feature 3) pour ses outils, les agents internes (Feature 4) pour ses jobs.

### Feature 6 : Domaine freelance Comptabilité

Facturation et déclarations du freelance, écrans du groupe « Comptabilité » de la maquette. La facture s'émet dans Indy : l'app ne la produit pas, elle l'enregistre avec son PDF, en calcule les montants et en suit le paiement. L'émission électronique, obligatoire pour les micro-entreprises au plus tard le 1er septembre 2027 ([FAQ impots.gouv.fr](https://www.impots.gouv.fr/foire-aux-questions-je-decouvre-la-facturation-electronique), version du 01/09/2026), relève donc de l'outil qui émet la facture.

* **Facturation** (`isFacturation`) : une facture par mission et par mois, enregistrée depuis le CRA du mois avec son PDF Indy, adressée au cocontractant de la phase, TJM de la phase et quantité du CRA, au jour ou à l'heure ; numéro relevé sur la facture Indy, dont l'app contrôle l'unicité et la continuité ; statuts jusqu'au paiement avec une vue des retards ; TVA, cotisations, provision d'impôt et net réel calculés ; totaux facturé, encaissé et en attente
* **Déclarations** (`isDeclarations`) : URSSAF, dont le CA encaissé et les cotisations dues se calculent depuis les factures payées ; TVA, avec base encaissée, TVA collectée, TVA déductible calculée depuis les achats pro et TVA à reverser
* **Achats pro** : entrée « Achats » du groupe Comptabilité (`isAchats`). Une ligne par facture reçue (objet, fournisseur, numéro, catégorie, dates, HT, TVA facturée ou autoliquidée, part professionnelle) avec son fichier ; la TVA récupérable d'une période fait le déductible de sa déclaration. La déduction des charges, sans objet en micro-entreprise, attend un changement de statut : les champs saisis y suffiront. La facture d'un abonnement pro se rattache à sa ligne du budget, un achat ponctuel s'y affiche hors du coût mensuel (Feature 7)
* **Régime de TVA de l'éditeur** : la date d'assujettissement et le régime d'imposition (réel simplifié ou réel normal) se saisissent dès le CRM (Feature 2), sur la fiche de sa société, parce que les mentions légales du site en dépendent. La comptabilité y ajoute la date de début du régime et la périodicité des CA3, puis en déduit les périodes à déclarer (CA12 annuelle au réel simplifié jusqu'à sa suppression au 1er janvier 2027, CA3 mensuelles ou trimestrielles ensuite et au réel normal), comme les périodes URSSAF ; la TVA de chaque facture se décide facture par facture
* **Taux** : taux de cotisations et de provision d'impôt datés, sur la fiche de la société de l'éditeur à côté de son régime de TVA, saisis en base et jamais dans le dépôt (ils changent chaque année, la provision est une donnée personnelle) ; le taux en vigueur à l'encaissement s'applique, l'ACRE étant une période de taux réduit plutôt qu'une case par facture
* **Pièces** : PDF des factures émises et reçues et justificatifs des déclarations déposés dans l'app (bucket admin) ; leur chiffrement vient avec les finances (Feature 7), leur copie de secours avec les intégrations externes (Feature 13), leur affichage dans la Bibliothèque des documents personnels (Feature 12)

Les calculs sont déterministes et restent du code TypeScript ici ; les agents (Feature 4) n'y interviennent que pour l'aide à la saisie : l'assistant interne enregistre une facture depuis son PDF Indy joint, ou un achat depuis la facture du fournisseur, par une proposition acceptée. Le skill de comptabilité du freelance-toolkit bascule de Notion sur les outils de l'app, puis les bases Notion Facturation, Déclarations URSSAF et Déclarations TVA sont reprises dans l'app avec leurs PDF Drive et gelées.

Prérequis : les missions (Feature 5), dont la phase porte le TJM et le CRA la quantité facturée ; les agents internes (Feature 4).

### Feature 7 : Finances

Pilotage de l'argent, professionnel et personnel, écrans du groupe « Finances ». La maquette les dessine : elle fait foi sur leur apparence, pas sur leurs données ni sur leurs règles.

Chaque montant se saisit à un seul endroit : dépenses, prêts et placements ont chacun leur table, reliées, que le budget rassemble.

* **Budget** (`isBudget`) : ce qui sort chaque mois, en vues Tout, Perso, Pro, Prêts et Versements. Les dépenses récurrentes se saisissent ici (usage perso ou pro, catégorie, fréquence, trimestrielle comprise) ; la mensualité d'un prêt, le versement d'un placement et l'achat pro ponctuel (Feature 6) se lisent dans leur table, leur ligne ouvrant leur fiche. Coût mensuel et annuel, prochain prélèvement, minimum vital : dépenses récurrentes et prêts, sans les versements ni les achats ponctuels
* **Dettes** (`isDettes`) : prêts immobiliers, à la consommation et entre proches. Un prêt a des phases (taux, mensualité, assurance ; amortissement, différé ou suspension), un restant dû relevé à la banque dont l'app déduit la suite, un remboursement se constatant par un nouveau restant dû, et ses documents. Les simulations d'une stratégie de prêt restent hors de l'app
* **Investissement** (`isInvestissement`) : placements, leur valeur datée avec le rapport annuel joint, leur valeur par année, le versé net saisi à chaque relevé, qui sépare le gain des versements, leur versement mensuel programmé. La répartition cible ne porte que sur les placements investis, épargne de sécurité et retraite à part. Un gain dont le versé manque reste « Inconnu », jamais estimé. Les courbes par semaine et par mois de la maquette, sans donnée derrière, ne sont pas reprises
* **Trésorerie** (`isTresorerie`) : comptes et soldes datés, part à isoler (cotisations, TVA, impôt), disponible réel, runway, encours client, seuils d'alerte
* **Prévisionnel** (`isPrevisionnel`) : CA produit contre CA encaissé mois par mois, plafond du régime, saisi avec les taux de la comptabilité, lu sur l'encaissé, projection des mois à venir depuis les phases de mission, scénarios pour l'année suivante
* **Fichiers privés chiffrés** : tout fichier privé de l'app (pièces de mission, relevés de CRA, factures, déclarations, achats, documents de prêt et de placement) se chiffre avant son dépôt, sauf les logos d'entreprise que le site public affiche. La session de l'admin raccourcit. Les textes et montants en base restent en clair, la recherche, le tri et les sommes en dépendant ; les sauvegardes de la base sont chiffrées

Jamais dans l'app : identifiants, codes et phrases secrètes d'un compte. Un numéro de compte ou de contrat s'y réduit à ses quatre derniers caractères.

Côté agents (Feature 4) : un domaine `finances` parmi les outils de l'app, ouvert à l'assistant interne et aux clients MCP du propriétaire, jamais aux jobs. L'assistant lit un rapport annuel ou un document de prêt joint et propose les valeurs à enregistrer. Les données Notion du budget, du portefeuille et des prêts sont reprises dans l'app ; les bases du budget et du portefeuille sont ensuite gelées, les pages de règles et de simulations restant dans Notion.

Prérequis : la comptabilité (Feature 6), dont les factures, les déclarations et les achats pro ; les agents internes (Feature 4) pour la lecture d'un document ; l'espace admin seul (Feature 1) pour les dettes et l'investissement.

### Feature 8 : Publications LinkedIn

Posts LinkedIn de l'idée à la publication, écran `isLinkedin` : pipeline, calendrier, piliers, formats et angles, métriques saisies (réactions, commentaires, reposts, impressions) et vue Performance.

Rédaction assistée : veille de sujets, rédaction à partir d'un sujet, d'un projet ou d'une URL, relecture critique avant le brouillon, jamais de publication automatique. L'écran de commande et le stockage des brouillons sont ici, l'exécution passe par les jobs `agent-os`, donc sur l'abonnement plutôt qu'à l'acte.

Prérequis : l'espace admin seul (Feature 1) pour les posts et leurs métriques ; les agents internes (Feature 4) et l'intégration de freelance-toolkit d'`agent-os` (sa Feature 8) pour la rédaction assistée.

### Feature 9 : Suivi du cycle de développement

Projets de développement du propriétaire, de la feature à la PR, écrans du groupe « Dev » de la maquette. Vue et déclenchement ici, exécution dans `agent-os` : cloner des dépôts et lancer des builds n'a pas sa place dans le conteneur qui sert le site public. Les dépôts des clients n'y entrent pas.

* **Projets** (`isDevProjects`, `isDevProject`, `isDevProjectForm`) : une fiche par projet, avec son nom, sa description, son statut (Conception, Actif, En pause, Archivé), son dépôt, facultatif et choisi parmi ceux de la GitHub App d'`agent-os`, l'adresse de son site, ses projets publics (aucun, un ou plusieurs) et un journal privé (technique, ressenti, pitch). Un dépôt n'a qu'un projet. Le menu liste les projets actifs
* **Features d'un projet** : lues dans la BRAINSTORM et les specs de son dépôt, jamais saisies, comptées par phase (MVP, Post-MVP) ; une feature avance avec ses sub-projects livrés
* **Kanban** (`isKanban`) : cartes en base, chacune rattachée à un projet et liée, selon son type, à la spec et au plan d'un sub-project, à un constat d'audit ou à une issue Sentry par son identifiant court. Une carte se crée depuis l'admin ou par le MCP de l'app (Feature 3) depuis un autre client Claude Code, jamais lancée d'office ; sa création depuis le bot Telegram relève du Post-MVP d'`agent-os` (feature « Pilotage depuis Telegram »)
* **Runs** : depuis une carte, le propriétaire lance une session Claude Code avec son workflow complet (commandes, skills, superpowers), l'arrête, la relance ou l'abandonne (API interne d'`agent-os`), prévenu et débloqué sur Telegram comme pour tout run (Feature 4). Le fil du run est le fil commun (Feature 4) : la narration entière de la session, ses étapes (sous-agents compris), sa liste de tâches et la question en attente, à laquelle il répond aussi depuis l'admin, sans autre échange. La session ouvre une PR sans jamais la merger et la carte avance avec l'état de la PR, reçu par une route webhook `pull_request` de l'app depuis la GitHub App d'`agent-os` (ADR-009 d'`agent-os`)
* **Audits** (`isAudits`, `isAuditRun`) : celui du dépôt ou celui du site en ligne (SEO, vitesse, accessibilité), lancés à la demande sur un projet, jamais par planification ([ADR-026](adrs/026-execution-claude-code-abonnement.md)) ; chaque constat a une gravité et un état, et devient une carte s'il est retenu
* **Créateur de specs et de docs** (`isSpecs`) : une session guidée reprend le workflow de rédaction du propriétaire (skills de documentation, `/decompose-feature`) pour rédiger ou compléter un document à sections comme `ARCHITECTURE.md`, découper une feature en specs et plans, ou créer à la volée une spec, son plan et sa carte. Elle part de l'état du projet (docs et code) et des sources fournies pour l'occasion, documents déposés ou URLs, qui ne sont pas conservées puisque ce qui dure finit dans le dépôt, puis avance à l'écran : questions posées une à une avec réponse libre possible, agents de recherche en parallèle, liste des tâches qui progresse. Rattachée à un projet et à une feature, existante ou nouvelle, elle ouvre une PR avec les documents produits et pose les cartes. Avec l'assistant interne, c'est la seule surface qui garde un échange dans l'admin, sur les mêmes composants de chat ([ADR-027](adrs/027-composants-chat.md))
* **Pilotage du portfolio** : une recette `/verify` jouable sans Docker dans le worker de dev d'`agent-os` (Checklist Intégration des dépôts pilotés de son PRODUCTION.md) et un seed de dev complété, que la session rejoue sur sa base vide : chaque domaine y a des données fictives et cohérentes

La base Notion des projets personnels est reprise dans l'app, puis gelée.

Specs : [`suivi-du-cycle-de-developpement`](superpowers/specs/suivi-du-cycle-de-developpement/).

Prérequis : les agents internes (Feature 4), dont le fil d'un job et les composants de chat. Ce qui manque à `agent-os` se livre avec la feature : les dépôts de sa GitHub App, les specs d'un dépôt avec leur statut, l'audit d'un site et, pendant un run de dev, sa liste de tâches et ses sous-agents.

### Feature 10 : Analytics

Savoir quelles pages fonctionnent, d'où viennent les visiteurs et quels projets sont consultés. **Umami**, self-hosted sur Dokploy ([ADR-007](adrs/007-analytics-umami.md)).

* Service déployé séparément, le portfolio n'embarque que le script de suivi
* Sans cookies, donc aucun consentement requis
* **Restitution dans l'espace admin** : pages les plus vues, projets les plus consultés, sources de trafic, évolution dans le temps. Les données sont lues via l'API Umami, plutôt que d'imposer un aller-retour vers une console tierce

Placée avant le chatbot public : tout ce qui précède est interne, et le chatbot est le premier investissement public, facturé au token ; une mesure d'audience avant lui permet de juger son effet après.

Écran à maquetter : la restitution dans l'espace admin, avec les composants de graphiques déjà présents dans le design system.

Prérequis : aucun pour l'ingestion ; l'espace admin (Feature 1) pour la restitution.

### Feature 11 : Chatbot IA public

Chatbot sur le site public, vitrine de compétence technique, répondant sur le parcours, les projets et les compétences.

Interface et pilotage ici, RAG et appel au modèle dans un service dédié. C'est le principal poste facturé au token de l'écosystème, aux côtés de l'écran de recherche documentaire et du fournisseur d'embeddings ([ADR-016](adrs/016-acces-llm.md)).

Contraintes : garde-fous contre l'injection de prompt, rate limiting applicatif, plafond de dépense.

L'interface reprend les composants de chat de l'assistant interne (Feature 4) : messages, saisie, réponse affichée au fil de l'eau, rendu markdown. Seuls changent l'habillage du site public, bilingue, sans historique conservé ni action proposée, et le service appelé derrière.

Prérequis : `ai-kit` et le service `portfolio-chatbot` ; les composants de chat de l'assistant interne (Feature 4) ; l'analytics (Feature 10) en place pour mesurer son effet.

### Feature 12 : Documents personnels

Recherche dans des documents privés (contrats, administratif). Deux chemins d'interrogation : depuis Claude Code sur l'abonnement, et depuis l'écran admin via l'API interne du service, au token ([ADR-016](adrs/016-acces-llm.md)). Base isolée avec ses propres credentials, service séparé du chatbot public ([ADR-018](adrs/018-cloisonnement-donnees.md)).

Écrans de la maquette : `isBibliotheque` (dépôt des documents et état de leur indexation) et `isRecherche` (question, réponse et sources citées). Les écrans sont ici, les données jamais.

Dans l'ordre : dépôt et stockage, ingestion des documents qui le méritent, puis recherche et extraction de leurs valeurs.

Reporté, écran de la maquette à l'appui : la Bibliothèque affiche aussi les documents comptables que l'app stocke, PDF des factures et justificatifs des déclarations (Feature 6), documents de prêt et rapports de placement (Feature 7), et les propose au choix depuis leurs formulaires (`isBibliotheque`, `dlgFactForm`, `dlgUrsForm`, `dlgTvadForm`).

Prérequis : `ai-kit` et le service `rag-documents`, dont le fournisseur d'embeddings reste à trancher ([ADR-016](adrs/016-acces-llm.md)).

Word et Excel : convertis en texte au dépôt pour qu'un agent les lise (Claude ne les lit pas nativement).

### Feature 13 : Intégrations externes

Capacités produit à étudier selon le besoin réel :

* **LinkedIn** : publication assistée et prospection. API officielle limitée et surveillée, faisabilité à valider avant de s'engager
* **Indy** : import des factures émises et des déclarations, enregistrées à la main dans l'app d'ici là (Feature 6)
* **Google Calendar** : synchronisation de l'agenda de l'Accueil avec le calendrier du propriétaire. Sens de la synchronisation et événements concernés à étudier
* **Google Drive** : copie de secours des documents que l'app stocke (factures, pièces des CRA) et lecture par les agents des documents qui n'y sont pas encore

Prérequis : les publications LinkedIn (Feature 8) pour LinkedIn ; la comptabilité (Feature 6) pour Indy et Google Drive ; les missions (Feature 5) pour Google Calendar.

> La supervision technique (erreurs, traces LLM) n'est pas une feature produit : voir [ARCHITECTURE.md](ARCHITECTURE.md) § Observabilité. L'analytics, elle, est la Feature 10 ci-dessus.

---

# ⚠️ Contraintes

## Business

* Budget mensuel : faible, priorité aux solutions self-hosted
* Timeline MVP : quelques semaines, priorité à un portfolio fonctionnel et crédible rapidement
* Équipe : 1 personne (développement, design, contenu)

## Technique

* Performance : temps de chargement rapide pour les pages publiques (SEO-friendly)
* Scalabilité : trafic initial faible, mais architecture pouvant évoluer
* Sécurité : pages publiques open, espace admin privé protégé, chatbot futur soumis à rate limiting

---

# ❓ Questions Ouvertes

## Techniques

* **Modèle LLM** : quel modèle pour le chatbot RAG (coût, latence, qualité) ? Le mode d'accès est tranché par l'ADR-016, il ne reste que ce choix ([ADR-012](adrs/012-api-llm-chatbot-rag.md))
* **Rate limiting chatbot** : quelle implémentation pour un chatbot public sans auth ? ([ADR-014](adrs/014-rate-limiting-chatbot.md))
* **LinkedIn** : quelles sont les limites réelles de l'API officielle pour publication et prospection ?
* **Indy API** : quel est le scope exact de l'API (lecture seule ? facturation ?) ?

## Business

* Quelle part de l'activité sera orientée formation IA à moyen terme ?
* Est-ce que certains outils internes mériteront d'être transformés en produits séparés ?

---

# 📝 Notes

## Décisions actées

- **Décision Architecture** : Monolithe Next.js vs Séparation frontend/backend ([ADR-001](adrs/001-monolithe-nextjs-fullstack.md))
- **Décision Auth** : Better Auth + Google OAuth, whitelist email unique ([ADR-002](adrs/002-auth-better-auth-google-oauth.md))
- **Décision Page Formations** : Intégrée dans `/services` vs Sous-page dédiée (MVP : offre non stabilisée, sous-page si l'offre grossit)
- **Décision Case Studies** : Pages dédiées `/projets/[slug]` vs Modales ([ADR-003](adrs/003-case-studies-pages-dedicees.md))
- **Décision Base de données** : PostgreSQL dès le MVP vs SQLite temporaire ([ADR-004](adrs/004-postgresql-des-le-mvp.md))
- **Décision Infrastructure** : Dokploy self-hosted vs Vercel ([ADR-005](adrs/005-hebergement-dokploy-vs-vercel.md))
- **Décision Périmètre** : Single-user toujours vs Multi-tenant (outil personnel, pas un SaaS)
- **Décision Démos** : Hub vers domaines autonomes vs Intégration dans le portfolio ([ADR-006](adrs/006-strategie-demos-hub.md))
- **Décision Chatbot RAG** : Post-MVP vs MVP (priorité au portfolio fonctionnel, chatbot = vitrine compétence non critique au lancement)
- **Décision Positionnement** : IA & Automatisation en premier vs Full-Stack en premier (différenciation principale, marché plus porteur)
- **Décision Analytics** : Umami self-hosted vs Plausible vs PostHog ([ADR-007](adrs/007-analytics-umami.md))
- **Décision Notion API** : hors scope, aucune synchro ni API Notion dans le code de ce dépôt.
- **Décision Agents internes** : feature dédiée (jobs `agent-os`, assistant interne) sur l'abonnement Claude vs rattachement au chatbot public (dépôts, facturation et exposition différents, [ADR-015](adrs/015-decoupage-services.md) et [ADR-016](adrs/016-acces-llm.md)). Les jobs d'abord : l'IA propose, l'app enregistre après validation
- **Décision Outils pour les agents** : feature dédiée placée avant les agents internes vs brique des agents internes (livrable sans `agent-os`, utile dès Claude Code sur le poste, prérequis des jobs et de l'assistant). Forme et authentification : [ADR-025](adrs/025-acces-agents-app.md)
- **Décision Exécution des agents** : Agent SDK dans `agent-os`, sur l'abonnement, lancé par le propriétaire vs routines claude.ai, `claude-code-action` ou Remote Control ([ADR-026](adrs/026-execution-claude-code-abonnement.md)). Aucun cron : chaque run part d'une action du propriétaire
- **Décision Canal des attentes** : bot Telegram tenu par `agent-os` vs fil de conversation dans l'admin ou plugin Telegram des channels ([ADR-026](adrs/026-execution-claude-code-abonnement.md))
- **Décision Interfaces de l'assistant** : fenêtre de l'admin vs Telegram d'abord (l'admin apporte la page en cours et l'affichage riche, utiles au travail de fond comme le tri du sourcing, et reste le seul poste de pilotage ; Telegram alerte et relaie les réponses, son rôle de seconde interface relève du Post-MVP d'`agent-os`).
- **Décision Composants de chat** : primitives de chat du registry shadcn/ui, flux et état écrits dans le portfolio, vs assistant-ui, AI SDK UI ou CopilotKit ([ADR-027](adrs/027-composants-chat.md))
- **Décision Reprise finale du CRM** : tout recharger depuis Notion à la fin des agents internes vs n'importer que le delta (l'app n'a pas gardé les identifiants de page Notion, Notion reste la seule source jusqu'au gel, comptes vérifiables base par base).
- **Décision Règles du CRM pour les agents** : calculées par l'app (score, fraîcheur d'un signal, candidat déjà vu) vs appliquées par l'agent d'après les guides des skills (une seule règle, lue par l'admin comme par les agents, qui ne peut pas diverger des guides).
- **Décision Candidats du sourcing** : fiche à part vs statut de lead (un candidat peut n'avoir que sa société et ne devient une personne qu'une fois gardé).
- **Décision Source du kanban dev** : base vs GitHub Issues (les cartes suivent les specs et plans écrits par les skills, une issue par carte alourdirait le workflow ; l'état des PR remonte par le webhook du dépôt).
- **Décision Découpage du domaine freelance** : trois features (CRM, Missions, Comptabilité), les Finances et les Publications LinkedIn à part, vs un seul epic (plus de quarante sub-projects, aucune mise en production avant la fin). Chaque domaine livre son CRUD, ses outils et ses jobs, et reprend ses propres données Notion à la fin de son epic.
- **Décision Données des finances** : une table par écran (dépenses, prêts, placements, achats pro) que le budget rassemble vs une seule table de budget (un prêt a des phases et un restant dû, un placement une valeur par année : champs vides sur toutes les autres lignes).
- **Décision Facturation** : facture émise dans Indy et enregistrée dans l'app avec son PDF vs facture produite par l'app (Indy émet déjà les factures ; l'app calcule, suit les paiements et en déduit les déclarations).
- **Décision Personne unique** : un modèle personne qui porte l'identité et l'opposition, lead et contact en rôles, vs deux fiches séparées (une seule opposition, un seul email par personne, un interlocuteur d'entretien hors du pipeline). Même logique pour l'entreprise : ce qui se déduit des projets, des missions et des actions n'est jamais saisi.
- **Décision Blog** : feature retirée du périmètre vs section d'articles en PostgreSQL (effort de rédaction non justifié, le SEO repose sur les case studies, [ADR-013](adrs/013-blog-stockage.md) `deprecated`)
- **Décision Brouillons IA** : PostgreSQL standard plutôt que Redis (volume trop faible pour justifier un service supplémentaire)
- **Décision UI System** : shadcn/ui hybride (Option C) avec Magic UI et Aceternity UI pour les effets visuels ([ADR-009](adrs/009-ui-system.md))
- **Décision i18n** : next-intl ([ADR-010](adrs/010-i18n.md))
- **Décision Stockage assets** : Cloudflare R2 vs volumes Docker et Minio ([ADR-011](adrs/011-stockage-assets.md))

## Principes directeurs

* Ce site n'est pas un SaaS, ni une plateforme multi-utilisateur : outil personnel qui peut évoluer
* Pas de sur-ingénierie initiale : chaque complexité ajoutée uniquement si le besoin réel apparaît
* Le portfolio est un hub de crédibilité technique, pas une simple vitrine statique
* Les applications futures auront chacune leur propre démo et leur propre logique
