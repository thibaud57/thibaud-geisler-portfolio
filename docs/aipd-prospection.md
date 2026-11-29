---
title: "AIPD de la prospection par agents"
description: "Analyse d'impact relative à la protection des données du score de qualification d'un lead calculé depuis des critères collectés par un agent."
date: "2026-11-29"
keywords: ["rgpd", "aipd", "profilage", "prospection", "cnil", "agents"]
scope: ["docs", "legal"]
---

# AIPD de la prospection par agents

> Document interne. Statut : rédigé le 2026-11-29, non validé (cf. § 6).

Méthode : PIA de la CNIL, édition février 2018 ([la méthode](https://www.cnil.fr/sites/cnil/files/atoms/files/cnil-pia-1-fr-methode.pdf), page [AIPD](https://www.cnil.fr/fr/RGPD-analyse-impact-protection-des-donnees-aipd), consultées le 2026-11-29). La démarche s'achève par la validation ou la révision des étapes précédentes. Elle demande une mise à jour dès qu'une évolution significative a lieu.

## 1. Pourquoi cette analyse

La [liste des types de traitement pour lesquels une AIPD est requise](https://www.cnil.fr/sites/cnil/files/atoms/files/liste-traitements-avec-aipd-requise-v2.pdf) (consultée le 2026-11-29) comporte le type « Traitements de profilage faisant appel à des données provenant de sources externes ». Le score d'un lead, calculé par l'application depuis des critères qu'un agent collecte sur des sources externes, relève de ce type.

Deux critères de la ligne sont retenus :

- **Évaluation ou notation** : le score classe une personne selon son intérêt commercial.
- **Usage innovant** : un agent collecte les critères sur des sources externes, ce qui est une application de nouvelles solutions technologiques.

La ligne AIPD du Traitement 7 de [registre-traitements.md](registre-traitements.md) renvoie la réévaluation aux agents internes : ce document la porte.

## 2. Contexte

Le traitement est le Traitement 7 de [registre-traitements.md](registre-traitements.md) : destinataires, sous-traitants, sources, transferts, durées, information des personnes et sécurité y sont décrits et ne sont pas repris ici.

Ce que l'analyse ajoute :

- **Critères de qualification** : l'agent renseigne, sur la fiche d'un lead, un palier par pilier (`budgetPoints`, `needPoints`, `authorityPoints`, `fitPoints`). La grille est dans `src/lib/crm/lead-qualification.ts`.
- **Score** : l'application le calcule depuis les paliers renseignés. Aucun agent ni formulaire ne le saisit.
- **Candidat du sourcing** : entité `SourcingCandidate` (société, intitulé, nom et poste du contact tels que la source les donne), sans lien vers une personne du CRM. Le propriétaire la trie.

## 3. Nécessité et proportionnalité

- **Finalité** : préparer la prospection des services du propriétaire, en repérant les opportunités commerciales à traiter en priorité.
- **Base légale** : intérêt légitime, par renvoi au Traitement 7 de [registre-traitements.md](registre-traitements.md), dont l'analyse de mise en balance est tenue en interne.
- **Données limitées à l'opportunité commerciale** : les quatre piliers mesurent le besoin, le budget, la décision et l'adéquation avec l'offre du propriétaire. Aucune donnée sensible, aucun critère sur la vie personnelle de la personne.
- **Droits des personnes** : information, opposition, effacement et accès sont ceux du Traitement 7 (information en couches, politique de confidentialité). L'opposition vide les critères de la fiche.
- **Aucune décision automatisée** : le score ne déclenche aucune action, il aide le propriétaire à choisir qui contacter.

## 4. Risques pour les personnes

Niveaux propres à ce document (faible, modérée, élevée), estimés avec les mesures du § 5 en place.

| Risque | Impact pour la personne | Gravité | Vraisemblance |
|---|---|---|---|
| Accès illégitime aux fiches | Divulgation d'une identité, d'un poste et de coordonnées professionnelles, avec une appréciation commerciale | Modérée | Faible |
| Modification non désirée d'une fiche | Critères ou score altérés par un agent | Faible | Faible |
| Disparition d'une fiche | Perte du suivi, sans conséquence pour la personne | Faible | Faible |
| Évaluation erronée d'une personne par un agent | Critères déduits d'une source mal lue, personne mal classée ou écartée à tort | Modérée | Modérée |

L'évaluation erronée reste le risque principal : elle tient à l'agent et n'a pas d'effet juridique, mais elle peut décider d'un contact ou de son absence.

## 5. Mesures

- **Validation des écritures** : chaque écriture d'un agent dans le CRM est validée par le propriétaire.
- **Score sans effet automatique** : le score est calculé par l'application, jamais saisi. Il ne déclenche aucune action.
- **Opposition** : les critères sont vidés avec la fiche. Le score reste avec les autres données de gestion de l'opposition décrites au Traitement 7.
- **Candidat minimisé** : le contact est effacé une fois le candidat trié. Le candidat est purgé 18 mois après sa création et n'a aucun lien vers une personne du CRM.
- **Grille limitée** : la grille ne porte que sur l'opportunité commerciale et ne contient aucun montant.
- **Accès des agents** : une clé d'API par usage, limitée au domaine `crm` (Traitement 6 et Traitement 7 de [registre-traitements.md](registre-traitements.md)).

## 6. Validation

- **Rédigée le** : 2026-11-29.
- **Relecture** : à relire par le propriétaire avant la mise en production des commandes de `03-bascule-toolkit-commandes`.
- **Révision** : à chaque nouvelle source, nouveau canal ou changement d'outil, comme l'analyse d'intérêt légitime du Traitement 7.
