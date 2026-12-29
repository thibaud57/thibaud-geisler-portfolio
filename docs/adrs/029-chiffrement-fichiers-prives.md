---
title: "ADR-029 : Chiffrement des fichiers privés par l'app"
status: "accepted"
description: "Décision actée : tout fichier que seule la route gardée sert est chiffré par le portfolio (AES-256-GCM, node:crypto) avant son dépôt sur Cloudflare R2 et déchiffré à la lecture ; les textes et montants en base restent en clair"
date: "2026-12-24"
keywords: ["architecture", "adr", "chiffrement", "aes-gcm", "stockage", "cloudflare-r2", "fichiers-prives"]
scope: ["docs", "architecture"]
technologies: ["Node.js", "Cloudflare R2", "Next.js"]
---

# 🎯 Contexte

Le bucket back-office ([ADR-011](011-stockage-assets.md)) porte des contrats, des relevés de CRA, des factures et des justificatifs de déclaration. Les documents de prêt et de placement les rejoindront avec les finances (Feature 7). R2 chiffre déjà ses disques, mais avec ses propres clés : un token volé, un accès au compte Cloudflare ou une erreur de réglage du bucket livrent les fichiers en clair.

Contraintes :

- l'app est le seul lecteur et le seul auteur de ces fichiers, admin et agents compris ;
- un fichier compte 32 Mio au plus et ne se lit qu'en entier, l'app ne sert aucune plage d'octets ;
- le logo d'une entreprise, dans le même bucket, s'affiche sur le site public ;
- les sauvegardes de la base sont déjà chiffrées avant l'envoi.

---

# 🧩 Problème

Où chiffrer les fichiers privés, et avec quoi, pour qu'un accès au stockage seul ne donne rien à lire ?

---

# 🛠️ Options Envisagées

## Option A : par l'app, avec `node:crypto`

**Description :** l'app chiffre les octets en AES-256-GCM avant `PutObject` et les déchiffre après `GetObject`, avec une clé de son environnement. R2 ne reçoit que des octets chiffrés.

**Avantages :**
- Ni la clé ni le contenu n'atteignent Cloudflare
- Un objet recopié ailleurs reste chiffré
- Aucune dépendance ajoutée ; GCM détecte un fichier altéré ou déplacé
- 32 Mio chiffrés en 40 ms sur le poste (Node 26.13, relevé le 2026-12-24)

**Inconvénients :**
- Un format de fichier à maintenir
- Lecture en mémoire et non en flux, GCM n'authentifiant qu'à la fin

**Coût estimé :** faible

## Option B : par R2, avec une clé fournie à chaque requête (SSE-C)

**Description :** l'app envoie la clé dans les en-têtes de chaque `PutObject` et `GetObject`, R2 chiffre et déchiffre sans la conserver.

**Avantages :**
- Aucun code cryptographique dans l'app, lecture en flux conservée

**Inconvénients :**
- La clé et le contenu passent en clair chez Cloudflare à chaque requête
- Un objet qui quitte R2 en sort déchiffré

**Coût estimé :** faible

## Option C : s'en tenir au chiffrement des disques de R2

**Description :** ne rien ajouter, le chiffrement au repos de Cloudflare étant actif par défaut.

**Avantages :**
- Rien à écrire ni aucune clé à garder

**Inconvénients :**
- Quiconque lit le bucket lit les fichiers

**Coût estimé :** nul

---

# 🎉 Décision

**Option A.** Le chiffrement se déclenche sur la clé d'objet : tout ce que seule la route gardée sert est chiffré, sans geste de l'appelant. Le logo d'entreprise reste en clair, comme les assets du site.

Les textes et montants en base restent en clair : la recherche, le tri et les sommes en dépendent, et la base n'est joignable que depuis le réseau interne du serveur.

---

# 🔄 Conséquences

## Positives
- Un nouveau dossier privé est chiffré dès sa création
- La copie de secours des fichiers (Feature 13) pourra vivre n'importe où sans les exposer

## Négatives
- La clé perdue, les fichiers privés le sont aussi : elle se conserve hors du serveur qui l'emploie
- Le chiffrement ne protège ni d'une intrusion dans l'app ou sur le serveur, qui détiennent la clé, ni d'une session admin volée, d'où une session plus courte
- Remplacer la clé demande de rechiffrer tous les fichiers
- Un objet privé ne s'ouvre plus depuis la console de Cloudflare

---

# 📝 Notes complémentaires

Format du fichier et reprise de l'existant : spec `finances/01-fichiers-prives-chiffres`. Règles de code : `.claude/rules/nextjs/assets.md`.
