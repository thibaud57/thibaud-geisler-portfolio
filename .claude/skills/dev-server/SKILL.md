---
name: dev-server
description: "Démarre, arrête ou relit le log de l'application Next.js en local : `just dev` lance le serveur en fond et rend la main quand le port 3000 répond, `just stop` l'arrête, `just logs` affiche son log. À invoquer quand l'utilisateur demande de démarrer, tuer, relancer, ou voir l'app en local. Porte aussi `just agent-os-contract`, qui resynchronise le contrat OpenAPI d'agent-os."
allowed-tools: Bash(just dev), Bash(just stop), Bash(just logs), Bash(just agent-os-contract)
---

# dev-server - Démarrage et arrêt du serveur Next.js

Ta mission est de démarrer, arrêter ou relancer le serveur Next.js local selon l'intention de l'utilisateur.

## Input

L'utilisateur précise : **démarrer** (dev), **arrêter** (stop), **voir le log** (logs) ou **resynchroniser le contrat agent-os** (agent-os-contract). Si ambigu, demander.

## Workflow

### Démarrer ou relancer

1. Lancer `just dev` au premier plan : il arrête d'abord le serveur déjà lancé, démarre le nouveau en fond et rend la main quand le port répond, avec le chemin du log
2. En échec (port tenu par un autre process, serveur arrêté au démarrage, muet après 120 s), lire les lignes de log qu'il affiche et les rapporter
3. Afficher l'URL `http://localhost:3000` et rappeler `just stop`

### Arrêter

1. Lancer `just stop`
2. Confirmer que `http://localhost:3000` ne répond plus

### Voir le log

1. Lancer `just logs` (200 dernières lignes, rend la main), jamais `just logs -f` qui suit sans fin

### Resynchroniser le contrat agent-os

1. Lancer `just agent-os-contract` (copie l'OpenAPI du dépôt agent-os voisin, `../agent-os` par défaut, puis régénère types et schémas Zod) et lister les fichiers modifiés (`git status --short`)

## Règles

- **Jamais `run_in_background`** : `just dev` rend la main seul une fois le serveur prêt
- **Une seule instance** : `just dev` relance celle en cours ; un port tenu par un autre programme se signale, sans le tuer
- **Portée de `just stop`** : sous Windows, ce qui écoute sur le port 3000 ; sous Linux, seulement le serveur lancé par `just dev`
