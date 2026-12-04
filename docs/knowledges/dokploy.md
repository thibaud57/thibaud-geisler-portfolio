---
title: "Dokploy : Self-hosted PaaS"
version: "0.30"
description: "Référence technique pour Dokploy : déploiement par API, Traefik, environments et CLI."
date: "2026-12-04"
keywords: ["dokploy", "paas", "self-hosted", "traefik", "deployment"]
scope: ["docs"]
technologies: ["Docker", "Docker Compose", "Traefik", "GitHub"]
---

# Description

`Dokploy` est le PaaS self-hosted utilisé pour déployer le portfolio sur le VPS IONOS. Il installe automatiquement Docker Swarm, Traefik (v3) et une interface web. Gère le déploiement par webhook GitHub ou par API, les environments par projet, les rollbacks registry-based (v0.26+), les certificats Let's Encrypt, et l'orchestration Docker Compose. Pour le portfolio : un projet `Portfolio` avec un Compose `Portfolio-app` (Next.js, image buildée sur le VPS depuis le dépôt) et une Database `portfolio-db` (PostgreSQL).

---

# Concepts Clés

## Installation et structure

### Description

Dokploy s'installe via un script sur un VPS Linux (Ubuntu/Debian). Il crée un dashboard web sur le port 3000 et organise les ressources en Organizations → Projects → Environments → Services. Pour le portfolio : 1 projet, environnement `production`, services `app` (Next.js) et `db` (PostgreSQL).

### Exemple

```bash
# Installation sur le VPS
curl -sSL https://dokploy.com/install.sh | sh

# Accès dashboard
# http://<ip-vps>:3000 → créer compte admin → configurer domaine

# Après config, retirer l'exposition publique du port 3000
docker service update --publish-rm "published=3000,target=3000,mode=host" dokploy
```

### Points Importants

- Prérequis : 2GB RAM min, 30GB disk, ports 80/443/3000 libres
- Installe Docker Swarm automatiquement si absent
- Dashboard accessible via un sous-domaine une fois configuré
- Retirer l'exposition du port 3000 après config (sécurité)

---

## Déclenchement du déploiement

### Description

Dokploy sait déployer seul sur un événement GitHub (Autodeploy, Trigger Type « push » ou « tag ») ou sur appel de son API. Le portfolio utilise uniquement l'API : le job `deploy` de `release-please.yml` appelle `compose.redeploy` à la création de la release, et Dokploy builde alors `main`. L'Autodeploy du Compose est coupé (relevé du 2026-09-25 : `autoDeploy = false`, `triggerType = tag`, Provider GitHub, branche `main`), sans quoi chaque merge sur `main` ou le push du tag lancerait un build sur le VPS, hors du déclencheur voulu.

### Exemple

```bash
# Appel fait par le job `deploy` de release-please.yml
curl -X POST https://<dokploy-domain>/api/compose.deploy \
  -H "x-api-key: ${DOKPLOY_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{"composeId": "${DOKPLOY_COMPOSE_ID}"}'
```

### Points Importants

- Un Compose se déclenche par `compose.deploy` + `composeId`, une Application par `application.deploy` + `applicationId` : confondre les deux renvoie une erreur
- ⚠️ `compose.redeploy` est le « Rebuild » du dashboard : il reconstruit le code déjà cloné, `compose.yaml` compris, sans relire la branche. Seul `compose.deploy` (« Deploy ») reclone (constaté le 2026-12-04 : un redeploy après un merge a remis l'image du déploiement précédent, en 11 s)
- À chaque déploiement, Dokploy clone la branche configurée et lit son `compose.yaml` (copie dans `/etc/dokploy/compose/<appName>/code/`) : un changement de `compose.yaml` part donc avec le prochain déploiement, quel qu'en soit le déclencheur
- Un Compose à `build:` est construit sur le VPS à chaque déploiement, sans registre ni image conservée : `build.args` et `secrets:` y lisent les variables de l'onglet Environment du Compose, et `Deploy` rebuild le HEAD de la branche. Une variable de build absente de l'onglet Environment arrive vide au build, sans erreur de Compose au-delà d'un avertissement « variable is not set » dans le log du déploiement
- Les réglages du Compose se lisent sans exposer de secret dans la base de Dokploy : `select name, "autoDeploy", "triggerType", branch from compose;` sur le container `dokploy-postgres` (utilisateur et base `dokploy`)

---

## Environments et variables

### Description

Dokploy organise les variables d'environnement en trois niveaux : project (partagées entre services), environment (spécifiques à dev/prod), service (isolées). Syntaxe de référence : `${{project.VAR}}`, `${{environment.VAR}}`. Pour le portfolio : DATABASE_URL au niveau project, SMTP_HOST au niveau environment.

### Exemple

```bash
# Variables d'environnement dans le service app (Dokploy UI)
DATABASE_URL=${{project.DATABASE_URL}}
SMTP_HOST=${{environment.SMTP_HOST}}
SMTP_PORT=${{environment.SMTP_PORT}}
NEXT_PUBLIC_SITE_URL=https://thibaud-geisler.com
```

### Points Importants

- Hiérarchie : service > environment > project
- `${{project.VAR}}` : référence une var du niveau project
- `${{DOKPLOY_DEPLOY_URL}}` : URL automatique pour les Preview Deployments
- Les valeurs multilignes doivent être wrappées dans des doubles guillemets

---

## Traefik et Let's Encrypt

### Description

Dokploy embarque Traefik v3 comme reverse proxy, sans jamais le monter (relever son image : [PRODUCTION.md § Plateforme d'hébergement](../PRODUCTION.md#plateforme-dhébergement)). Génère automatiquement les certificats Let's Encrypt via HTTP-01 challenge (port 80 ouvert). Configuration statique dans `traefik.yml` (restart requis), dynamique dans `/etc/dokploy/traefik/dynamic/` (hot reload).

### Exemple

```yaml
# Les labels Traefik sont ajoutés automatiquement par Dokploy
# (l'UI Domains gère les domaines et certificats)
# Mais en Docker Compose custom, on peut les ajouter manuellement :

services:
  app:
    image: portfolio:latest
    networks:
      - dokploy-network
    labels:
      - "traefik.enable=true"
      - "traefik.http.routers.portfolio.rule=Host(`thibaud-geisler.com`)"
      - "traefik.http.routers.portfolio.entrypoints=websecure"
      - "traefik.http.routers.portfolio.tls.certResolver=letsencrypt"
      - "traefik.http.services.portfolio.loadbalancer.server.port=3000"

networks:
  dokploy-network:
    external: true
```

### Points Importants

- Préférer l'onglet Domains de l'UI Dokploy aux labels manuels
- Let's Encrypt : ~10s de délai après premier déploiement
- HTTP-01 challenge nécessite le port 80 ouvert
- Le réseau `dokploy-network` est injecté automatiquement
- **Dokploy ne met jamais à jour l'image Traefik** : il peut seulement recréer le container lors de ses propres mises à jour, sur la version figée dans son code (`TRAEFIK_VERSION`, `packages/server/src/setup/traefik-setup.ts`, surchargeable par variable d'environnement), parfois plus ancienne que celle en place. Relever l'image après chaque montée : `docker ps --filter name=traefik --format '{{.Image}}'`
- **Traefik ne route que vers un container `healthy`** : `providers.docker.allowEmptyServices` vaut `false` par défaut. Tant que le healthcheck Docker est `starting` ou `unhealthy`, le domaine répond `404`.

---

## Middleware Traefik custom (redirection `www`)

### Description

L'onglet Domains suffit pour un domaine/certificat simple, mais ne propose aucune redirection entre deux domaines. Pour `www.thibaud-geisler.com` → `thibaud-geisler.com`, il faut définir un middleware dans le Traefik File System (sidebar → **Traefik File System** → `dynamic/middlewares.yml`), puis le référencer sur le domaine. Ce fichier est **partagé entre tous les projets du VPS** : d'autres entrées que celles du portfolio peuvent y coexister, toujours vérifier avant d'éditer.

### Exemple

```yaml
http:
  middlewares:
    # Portfolio (thibaud-geisler.com), depuis le 2026-09-04
    redirect-www-to-apex:
      redirectRegex:
        regex: "^https://www\\.thibaud-geisler\\.com/(.*)"
        replacement: "https://thibaud-geisler.com/${1}"
        permanent: true
```

Référencement : Application → onglet **Domains** → éditer `www.thibaud-geisler.com` → champ **Middlewares** → `redirect-www-to-apex@file`.

### Points Importants

- **Toujours commenter le fichier par projet** avant d'ajouter une entrée : sans ça, impossible de savoir plus tard qui a posé quel middleware sur un serveur mutualisé
- Une faute de frappe dans le nom du middleware ne remonte **aucune erreur** dans l'UI, il est silencieusement ignoré (comportement documenté par le mainteneur sur [PR #3374](https://github.com/Dokploy/dokploy/pull/3374))
- **Ne jamais passer par les labels** (Advanced → Swarm Settings) pour un middleware custom : ils atterrissent dans `ContainerSpec.Labels`, pas dans les labels de service lus par le provider Swarm, et se perdent au redéploiement suivant ([discussion #4228](https://github.com/Dokploy/dokploy/discussions/4228))
- **Toujours redéployer le compose après une modification de domaine** : le bandeau bleu de l'onglet Domains le rappelle, sans ce redeploy le middleware référencé reste inactif
- **Un `middlewares.yml` invalide ou vidé coupe tous les sites du VPS, Dokploy compris** : les routers référencent des middlewares `@file` (`security-headers` et `rate-limit` sur le point d'entrée), Traefik les refuse tous et répond 404, et le CLI `dokploy`, qui passe par le domaine de Dokploy, devient inutilisable (constaté le 2026-12-01). Récupération sans SSH root : tunnel `ssh -L <port local>:localhost:3000` vers le VPS, connexion à l'UI sur ce port, puis réécriture par Traefik File System ou par l'API tRPC `settings.updateMiddlewareTraefikConfig` de la session. Garder une copie du fichier (`dokploy settings read-middleware-traefik-config --json`) avant toute écriture
- **`dokploy settings update-middleware-traefik-config --traefikConfig` ne prend le YAML qu'en argument** : le passer par un shell (`shell: true`, `cmd /c`) coupe le contenu au premier saut de ligne et vide le fichier. L'appeler sans shell, avec `node <cli>/dist/index.js` et un tableau d'arguments, puis relire le fichier

---

## Compression Brotli via Traefik

### Description

Traefik v3 sert `br` via son middleware `compress`, mais [ne compresse pas une réponse portant déjà un `Content-Encoding`](https://doc.traefik.io/traefik/reference/routing-configuration/http/middlewares/compress/). Next compressant en gzip par défaut, le middleware seul ne change rien : les deux moitiés sont nécessaires.

### Exemple

Traefik File System (`dynamic/middlewares.yml`) :

```yaml
http:
  middlewares:
    compress-br:
      compress:
        # Ordre par défaut de Traefik : gzip, br, zstd. Sans cette liste, gzip reste choisi.
        encodings:
          - br
          - gzip
        minResponseBodyBytes: 1024
```

Puis onglet **Domains** de l'apex → champ **Middlewares** → `compress-br@file`, redeploy, et seulement ensuite `compress: false` dans `next.config.ts`.

```bash
curl -s -o /dev/null -D - -H "Accept-Encoding: br, gzip" https://thibaud-geisler.com/fr | grep -i content-encoding
```

### Points Importants

- **Middleware d'abord, `compress: false` ensuite** : l'inverse ouvre une fenêtre sans aucune compression
- **Si la vérification ne renvoie pas `br`, repasser `compress: true`** : gzip vaut mieux que rien
- Sur l'apex seulement : `www` ne renvoie qu'une redirection au corps vide
- Gain attendu sur le chemin critique du LCP : brotli fait 15 à 20 % de mieux que gzip sur du texte

---

## Rollbacks registry-based

### Description

Depuis v0.26, Dokploy supporte les rollbacks en stockant chaque image déployée dans un registry configuré. Chaque déploiement tague et push l'image. Le bouton Rollback pull l'image depuis le registry et redéploie.

### Exemple

```
# Prérequis dans l'UI Dokploy :
# 1. Configurer un Docker registry (Docker Hub, GHCR, custom)
# 2. Activer Rollback dans Deployments → Rollback Settings
# 3. Le bouton Rollback apparaît à côté de chaque record de déploiement
```

### Points Importants

- Prérequis : registry configuré + option Rollback activée
- Rollback vers n'importe quel déploiement historique (pas seulement le précédent)
- Images stockées hors serveur (résilience)
- Les 10 derniers records sont conservés par défaut
- Le portfolio n'a ni registre ni Rollback activé : le retour arrière est un roll-forward ([PRODUCTION.md § Rollback](../PRODUCTION.md#rollback))

---

## Sauvegardes et destinations S3

### Description

Dokploy sauvegarde nativement PostgreSQL, MySQL, MariaDB, MongoDB et Redis. Il exécute la commande de dump propre au moteur, compresse en `.gz`, puis transfère le fichier via `rclone` vers une destination S3-compatible. La planification est portée par `node-schedule` côté Dokploy.

Une destination doit exister **avant** de pouvoir planifier une sauvegarde : elle se crée dans `Settings → S3 Destinations`, puis se sélectionne dans l'onglet `Backups` de la Database.

### Exemple

```
# 1. Settings → S3 Destinations (/dashboard/settings/destinations) → Add Destination
#    Name                ← libellé libre de la destination
#    Provider            ← select, entrée dédiée « Cloudflare R2 Storage »
#    Access Key Id       ← R2 : Access Key ID
#    Secret Access Key   ← R2 : Secret Access Key (affichée une seule fois)
#    Bucket              ← nom du bucket de sauvegardes
#    Region              ← code régional
#    Endpoint            ← https://<account-id>.r2.cloudflarestorage.com
#                          (sans le nom du bucket)
#    → bouton « Test Connection », succès signalé par « Connection Success »

# 2. Database → onglet Backups → Create Backup
#    Database Type / Destination / Database / Prefix Destination (placeholder « dokploy/ »)
#    Schedule (cron) / Keep the latest / Enabled
#    → bouton « Test » pour déclencher une sauvegarde de contrôle

# 3. Restauration : onglet Backups → bouton « Restore »
#    Select Source S3 Bucket / Search for Backup File (autocomplétion sur les préfixes)
#    Database Name  ← base cible, c'est ce champ qui permet de restaurer à côté
#                     plutôt que d'écraser la base réelle
```

### Points Importants

- Types de destination : filesystem local, S3-compatible (AWS S3, Cloudflare R2, Backblaze B2, MinIO, Wasabi…), endpoint HTTP custom
- L'endpoint ne porte **pas** le nom du bucket, qui est un champ distinct
- Tester la connexion avant d'enregistrer : c'est le seul retour immédiat, une destination invalide ne se signale ensuite qu'à l'échec de la première sauvegarde planifiée
- Côté rclone, R2 se configure avec le provider `Cloudflare`, `force-path-style` actif et `no_check_bucket=true` si le token est scopé au niveau objet plutôt qu'admin
- Un token `Object Read & Write` restreint au seul bucket de sauvegardes suffit : ne jamais donner à Dokploy un token qui voit aussi le bucket applicatif (voir [cloudflare-r2.md](cloudflare-r2.md))
- La rétention se règle par le champ **`Keep the latest`** (`keepLatestCount`), qui garde les **N dernières sauvegardes**, pas N jours : sa description dit « only keeps the latest N backups in the cloud », et laissé vide il conserve tout. La fenêtre temporelle dépend donc de la fréquence planifiée. Ne pas la doubler d'une lifecycle rule côté R2, la plus courte l'emporterait sans avertissement
- Sauvegardes de volumes Docker et de bases sont deux mécanismes distincts dans Dokploy
- API HTTP disponible pour l'automatisation : `POST /api/backup.create` (`databaseType`, `databaseId`, `schedule`, `destinationId`, `keepLatestCount`) et `POST /api/backup.run` pour un déclenchement manuel
- Plusieurs incidents ont été rapportés sur R2 spécifiquement (échec `rclone` en automatique alors que la commande manuelle passe, 403 sur serveurs distants) : vérifier qu'une sauvegarde réelle atterrit dans le bucket plutôt que de se fier à l'enregistrement de la configuration. Références dans [cloudflare-r2.md](cloudflare-r2.md)

---

# Commandes Clés

## CLI Dokploy

### Description

Le CLI `dokploy` permet d'interagir avec une instance Dokploy distante. Utile pour les pipelines CI/CD, les scripts d'automatisation ou la gestion depuis un terminal sans passer par le dashboard.

### Syntaxe

```bash
# Installation
npm install -g @dokploy/cli

# Authentification
dokploy auth -u <url du dashboard> -t <API token>

# Lecture (sortie JSON à filtrer avec jq, elle peut contenir des secrets)
dokploy project all --json
dokploy compose one --composeId <id> --json

# Déploiement
dokploy compose deploy --composeId <id>
```

### Points Importants

- Authentification via API token (généré dans le profil Dokploy)
- ⚠️ CLI en retard sur le serveur (relevé du 2026-10-29, confirmé le 2026-09-25) : `project all` et `application deploy` répondent, mais les lectures par identifiant (`application one`, `compose one`, `deployment all`) échouent en `Request failed with status code 400` (toujours vrai le 2026-12-04 avec la CLI 0.30.7, `deployment read-logs` compris ; `compose deploy`, `compose cancel-deployment` et `deployment all-centralized` répondent). Passer par le dashboard, ou par la base de Dokploy pour une lecture (§ Déclenchement du déploiement)
- Aucune commande `env` dans cette version : les variables se gèrent dans l'onglet Environment

---

# Bonnes Pratiques

## ✅ Recommandations

- Installer via le script officiel : `curl -sSL https://dokploy.com/install.sh | sh`
- Retirer l'exposition publique du port 3000 après config
- Laisser l'Autodeploy coupé quand un workflow appelle l'API : les deux déclencheurs se concurrenceraient
- Configurer un registry pour les rollbacks si un retour arrière sans rebuild devient nécessaire (Docker Hub ou GHCR) : le portfolio s'en passe
- Utiliser les variables au niveau project/environment pour la hiérarchie
- Préférer l'UI Domains aux labels Traefik manuels

## ❌ Anti-Patterns

- Ne pas laisser le port 3000 exposé publiquement après la config initiale
- Ne pas mettre des secrets en clair dans `docker-compose.yaml` (utiliser les vars Dokploy)
- Ne pas utiliser `container_name` dans Docker Compose (casse les logs/métriques)
- Ne pas oublier le prérequis `dokploy-network` externe dans les compose manuels
- Ne pas compter sur les rollbacks sans registry configuré

---

# 🔗 Ressources

## Documentation Officielle

- [Dokploy : Documentation](https://docs.dokploy.com/docs/core)
- [CLI reference](https://docs.dokploy.com/docs/cli)
- [Installation guide](https://docs.dokploy.com/docs/core/installation)

## Ressources Complémentaires

- [Auto Deploy](https://docs.dokploy.com/docs/core/auto-deploy)
- [Going Production](https://docs.dokploy.com/docs/core/applications/going-production)
- [GitHub Action : dokploy-deployment](https://github.com/marketplace/actions/dokploy-deployment)
