---
name: dev-server
description: "Démarre, arrête ou relance l'application Next.js en local, relit son log et resynchronise le contrat OpenAPI d'agent-os. À invoquer quand l'utilisateur demande de lancer, tuer, relancer ou voir l'app en local, ou de mettre à jour le contrat agent-os."
allowed-tools: Bash(just dev), Bash(just stop), Bash(just logs), Bash(just agent-os-contract)
---

# dev-server - Démarrage et arrêt du serveur Next.js

Ta mission est de démarrer, arrêter ou relancer le serveur Next.js local selon l'intention de l'utilisateur.

## Recettes

| Recette | Quand la choisir |
|---|---|
| `just dev` | Démarrer ou relancer : arrête d'abord le serveur en cours, lance le nouveau en fond sur `PORT` et rend la main quand le port répond |
| `just stop` | Arrêter le serveur |
| `just logs` | Relire les 200 dernières lignes du log, jamais `just logs -f` qui suit sans fin |
| `just agent-os-contract` | Resynchroniser le contrat OpenAPI d'agent-os sur le tag de la release visée |

## Workflow

Choisir la section selon la demande ; si elle est ambiguë, demander.

### Démarrer ou relancer

1. Lancer `just dev` au premier plan avec un timeout de 3 min : il rend la main seul avec le chemin du log
2. En échec (port tenu par un autre process, serveur arrêté au démarrage, muet après 120 s), rapporter les lignes de log qu'il affiche
3. Rendre l'URL `http://localhost:<PORT>` et rappeler `just stop`

### Arrêter

1. Lancer `just stop`
2. Confirmer que l'URL ne répond plus

### Resynchroniser le contrat agent-os

1. Lancer `just agent-os-contract`
2. Lister les fichiers modifiés (`git status --short`)

## Règles

- **Jamais `run_in_background`** : `just dev` rend la main seul une fois le serveur prêt
- **Une seule instance** : `just dev` relance celle en cours ; un port tenu par un autre programme se signale, sans le tuer
- **Portée de `just stop`** : sous Windows, ce qui écoute sur le port `PORT` ; sous Linux, seulement le serveur lancé par `just dev`
