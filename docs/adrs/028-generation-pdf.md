---
title: "ADR-028 : Génération de PDF dans le portfolio"
status: "accepted"
description: "Décision actée : les documents PDF sans format légal que l'app produit (CRA d'une mission d'abord) se fabriquent côté serveur dans le portfolio, mis en page par @react-pdf/renderer et assemblés par @cantoo/pdf-lib ; le format des factures se tranche à la Feature 6"
date: "2026-12-08"
keywords: ["architecture", "adr", "pdf", "cra", "react-pdf", "pdf-lib", "documents"]
scope: ["docs", "architecture"]
technologies: ["@react-pdf/renderer", "@cantoo/pdf-lib", "Next.js"]
---

# 🎯 Contexte

Le suivi de mission (Feature 5) exporte le compte-rendu d'activité (CRA) remis au client : une page de garde, le contenu markdown du CRA, puis les relevés déposés par outil du client, en image ou en PDF. C'est le premier document que l'app fabrique ; les factures de la Feature 6 suivront.

Contraintes :

- le portfolio est en TypeScript (Next.js) ; `ai-kit` est une bibliothèque Python, et sa règle d'entrée n'admet que l'accès à un modèle, le métier en étant exclu (ADR-002 d'`ai-kit`) ;
- `agent-os` exécute des sessions Claude Code ([ADR-026](026-execution-claude-code-abonnement.md)) : y rendre un document sans IA coûterait un run et du quota ;
- un relevé peut être un PDF de plusieurs pages, à recopier tel quel à la suite du contenu ;
- le VPS a une mémoire comptée, chaque service ajouté s'y paie ;
- le CRA n'a aucun format légal ; une facture pourrait devoir sortir en Factur-X (PDF/A-3 avec XML joint), obligation et date à vérifier à la Feature 6.

---

# 🧩 Problème

Où et avec quoi fabriquer les PDF de l'app, sachant qu'il faut à la fois mettre en page un contenu et y ajouter des PDF existants ?

---

# 🛠️ Options Envisagées

## Option A : dans le portfolio, `@react-pdf/renderer` et `@cantoo/pdf-lib`

**Description :** un Route Handler rend le document côté serveur. `@react-pdf/renderer` met le contenu en page à partir de composants React ; `@cantoo/pdf-lib`, fork maintenu de `pdf-lib`, ajoute les images et les pages des PDF joints, puis pose le pied de page.

**Avantages :**
- Aucun service ni appel réseau : le rendu vit dans le serveur Next existant
- Mise en page en composants React, dans la langue et les outils du dépôt
- Les PDF joints se recopient page par page

**Inconvénients :**
- Deux dépendances pour un seul besoin
- Ni l'une ni l'autre ne produit du PDF/A-3
- Rendu en mémoire dans le serveur web, à surveiller sur un gros document

**Coût estimé :** faible

## Option B : Gotenberg partagé sur le VPS

**Description :** un conteneur Gotenberg (Chromium et LibreOffice derrière une API HTTP) rend des templates HTML/CSS, assemble des PDF et convertit en PDF/A, appelé par le portfolio sur le réseau interne.

**Avantages :**
- Templates HTML/CSS, assemblage et PDF/A dans un seul outil
- Réutilisable par d'autres applications du VPS, quel que soit leur langage

**Inconvénients :**
- Un service de plus, lourd en mémoire, à déployer, surveiller et sauvegarder
- L'export dépend de sa disponibilité et du réseau

**Coût estimé :** moyen

## Option C : service Python WeasyPrint

**Description :** un petit service Python rend des templates HTML/CSS par WeasyPrint, PDF/A-3 et pièces jointes compris, appelé par le portfolio.

**Avantages :**
- PDF/A-3 natif, prêt pour le Factur-X

**Inconvénients :**
- Un service à créer, déployer et maintenir pour un rendu sans état
- L'assemblage des PDF joints demande une seconde bibliothèque

**Coût estimé :** moyen

## Option D : dans `ai-kit` ou `agent-os`

**Description :** confier le rendu au socle IA partagé ou au service des sessions Claude Code.

**Avantages :**
- Aucun

**Inconvénients :**
- `ai-kit` n'admet que l'accès à un modèle, et le portfolio ne peut pas importer une bibliothèque Python
- `agent-os` ne rend aucun document : un run pour un rendu sans IA coûterait du quota et lierait l'export à sa disponibilité

**Coût estimé :** sans objet

---

# 🎉 Décision

**Option A.** Les PDF sans format légal se fabriquent côté serveur dans le portfolio : `@react-pdf/renderer` pour la mise en page, `@cantoo/pdf-lib` pour l'assemblage des pièces jointes et le pied de page. Le document est rendu à chaque demande, rien n'est stocké.

Le format des factures (Factur-X, PDF/A-3) se tranche au spec de la Feature 6 : elle réutilise ce rendu si aucune contrainte légale ne s'y oppose, sinon elle rouvre cette décision pour ses seuls documents.

---

# 🔄 Conséquences

## Positives
- Un document se compose comme un écran, en composants React et avec les polices du design system
- Aucun service à ajouter au VPS ni appel interne pour exporter un CRA

## Négatives
- Chaque export consomme de la mémoire dans le serveur web : un document très lourd (nombreux relevés en haute résolution) peut le ralentir
- Les emoji ne s'affichent pas sans police dédiée : les titres markdown les perdent au rendu
- Une facture au format légal pourra demander un autre outil, et donc deux façons de produire un PDF

---

# 📝 Notes complémentaires

Versions et contraintes d'installation : [VERSIONS.md](../VERSIONS.md). Premier usage : export du CRA (spec `domaine-freelance-missions/05-onglet-cra`).
