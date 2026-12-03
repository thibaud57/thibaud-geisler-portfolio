---
title: "ADR-005 : Hébergement Dokploy self-hosted vs Vercel"
status: "accepted"
description: "Choix d'héberger l'application sur un VPS via Dokploy plutôt que sur Vercel"
date: "2026-03-31"
keywords: ["architecture", "adr", "infrastructure", "dokploy", "vercel", "self-hosted"]
scope: ["docs", "architecture"]
technologies: ["Dokploy", "Docker"]
---

# 🎯 Contexte

Portfolio personnel avec budget mensuel limité, hébergé sur un VPS IONOS. Le projet inclut PostgreSQL (requiert un serveur persistant) et potentiellement plusieurs services post-MVP (n8n, Umami). Le domaine est sur IONOS.

---

# 🧩 Problème

Quelle plateforme d'hébergement choisir pour déployer l'application Next.js avec PostgreSQL, en tenant compte du budget, du contrôle et de l'évolutivité ?

---

# 🛠️ Options Envisagées

## Option A : Dokploy self-hosted (VPS IONOS)

**Description :** Dokploy (PaaS self-hosted open-source) installé sur un VPS IONOS. Déploiement automatique via webhook GitHub sur merge sur `main`. Docker Compose pour orchestrer les services.

**Avantages :**
- Coût fixe et prévisible (VPS IONOS déjà payé)
- Contrôle total sur les données et l'infrastructure
- Support natif Docker Compose, Next.js + PostgreSQL + Umami + n8n dans la même infra
- HTTPS automatique (Let's Encrypt intégré)
- Interface Dokploy pour logs, déploiements, variables d'env

**Inconvénients :**
- Maintenance infra à la charge du développeur (mises à jour, sécurité)
- Pas de scaling automatique

**Coût estimé :** VPS IONOS déjà inclus dans le budget existant

## Option B : Vercel

**Description :** Déploiement Next.js directement sur Vercel (plateforme officielle Next.js).

**Avantages :**
- Déploiement zéro-config pour Next.js
- Edge network global, performance optimale
- Preview deployments automatiques sur PR

**Inconvénients :**
- PostgreSQL doit être hébergé séparément (Neon, Supabase), coût supplémentaire
- Limites du plan gratuit (bande passante, storage, exécution)
- Contrôle limité sur l'infrastructure
- Coût mensuel potentiellement élevé si le trafic augmente

**Coût estimé :** 20-40€/mois selon usage (PostgreSQL externe + Vercel Pro éventuel)

---

# 🎉 Décision

**Option A : Dokploy self-hosted.**

Le VPS IONOS est déjà payé. Dokploy permet d'héberger l'ensemble de la stack (Next.js, PostgreSQL, Umami, n8n) à coût nul supplémentaire, avec un contrôle total. L'overhead de maintenance est acceptable pour un projet solo.

---

# 🔄 Conséquences

## Positives

- Dokploy builde l'image sur le VPS depuis le dépôt, sans registre ni image publiée

## Négatives

- Pas de CDN global (performance potentiellement moindre hors Europe)
- Docker, Dokploy et Traefik tournent sur le VPS sans qu'aucun fichier du dépôt ne les déclare : leurs versions se suivent à la main
- Le build consomme CPU et RAM du VPS partagé, sans plafond mémoire : coût mesuré dans [PRODUCTION.md § Étapes de Déploiement](../PRODUCTION.md#étapes-de-déploiement-automatiques)
- Sans image versionnée, pas de retour arrière par redéploiement : le rollback est un roll-forward (hotfix puis nouveau tag)

---

# 📝 Notes complémentaires

**Build et déclencheur** : Dokploy builde l'image sur le VPS depuis `main`, sans registre, quand le job `deploy` de `release-please.yml` appelle son API (`compose.redeploy`) à la création de la release. Ni le merge sur `main` ni le push du tag ne déclenchent de déploiement. Le build n'est possible que parce qu'il ne lit aucune base ([ADR-022](022-rendu-public-sans-donnee-au-build.md)). Les services d'infrastructure (PostgreSQL, puis Umami et n8n) sont des applications Dokploy distinctes : le compose applicatif ne déclare que `nextjs`.
