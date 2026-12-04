---
paths:
  - "compose*.yaml"
---

# Docker Compose : services, volumes, healthchecks

## À faire
- Nommer le fichier **`compose.yaml`** (nom canonique v5) et démarrer directement par `services:`, **sans** `version:` (ignoré en v5)
- Persister Postgres dans un **volume nommé** monté sur **`/var/lib/postgresql`**, jamais `/var/lib/postgresql/data` (Postgres 18 déplace `PGDATA`, l'ancien mount casse le conteneur) ni un bind mount
- **Healthcheck `pg_isready`** sur la base + **`depends_on.<db>.condition: service_healthy`** sur l'application : `service_started`, le défaut, laisserait l'app démarrer avant que Postgres accepte les connexions
- Résoudre les services entre eux par **nom de service DNS** interne (`postgresql://user:pass@postgres:5432/...`), jamais par IP ni `localhost`
- Définir **`restart: unless-stopped`** sur tous les services de production : redémarrage après un crash ou un reboot du VPS, tout en respectant un `docker compose stop` manuel
- **Healthcheck obligatoire sur le service app** : Traefik ne route que vers un container `healthy`. Sonder par `node -e "fetch(...)"`, l'image alpine n'embarque pas `curl`. Inutile de poser `start_interval`, Docker l'applique déjà à 5 s pendant le `start_period`
- **`init: true` et `mem_limit` sur le service app** : Node en PID 1 ne récolte pas les processus orphelins ; sans plafond, l'OOM killer du VPS peut tuer un autre service
- **Borner les logs** du service app : `logging.driver: json-file` avec `max-size` et `max-file`, Dokploy ne fait aucune rotation
- **Séparer prod et dev** : `compose.yaml` prod-ready (image buildée par Dokploy depuis le dépôt, nommée en local et jamais poussée, aucun port interne exposé, aucun réglage de dev). Tout le service `postgres` de dev (image, volume, healthcheck, port pour un client SQL) vit dans `compose.override.yaml`, chargé automatiquement en local et ignoré par Dokploy
- **Profile `validation`** sur le service app dans `compose.override.yaml` : le port 3000 reste libre pour le dev natif, le container ne se lance qu'avec `--profile validation`
- **Lister les variables du service app** sous `environment:` (`NOM: ${NOM}`, valeurs saisies dans l'onglet Environment du Compose Dokploy) : une variable absente de la liste n'atteint jamais le container. Toute variable lue par `src/env.ts` s'y ajoute
- **`build:` dans `compose.yaml`** : `context: .`, les `NEXT_PUBLIC_*` en `build.args` (valeurs publiques gravées dans le bundle). Le secret de build (`SENTRY_AUTH_TOKEN`) se déclare au niveau racine par `secrets: <id>: environment: <VARIABLE>` et se monte par `build.secrets`, jamais en `build.args` ni dans `environment:`

## À éviter
- **`env_file: .env`** sur le service app : l'Environment Dokploy entrerait en entier dans le container, secret de build compris
- `pull_policy` ou une image de registre (GHCR) dans `compose.yaml` : l'image se builde sur le VPS, rien n'est poussé ni tiré
- `docker compose down --volumes` sans backup : suppression irréversible des données Postgres
- `docker volume prune -a` et `docker system prune -a --volumes` : `-a` inclut les volumes nommés inutilisés, donc le volume Postgres de dev dès que son conteneur est arrêté

## Gotchas
- Versions de Docker Compose et de l'Engine : relevées dans la doc privée du VPS
- **`compose.override.yaml` est auto-chargé** par `docker compose up` en local, mais **Dokploy ne charge que `compose.yaml`** : les overrides dev sont ignorés en prod sans config particulière
- En production, Postgres est une Dokploy Database autonome, pas un service de `compose.yaml`
- Config runtime Next.js du service app (`output: standalone`, `HOSTNAME`, health endpoint) : voir `nextjs/production-deployment.md`. Build de l'image : voir `docker/dockerfile.md`

## Exemples
```yaml
# ✅ compose.yaml : build par Dokploy, variables listées, secret de build monté, logs bornés
services:
  app:
    build:
      context: .
      args:
        NEXT_PUBLIC_<NOM>: ${NEXT_PUBLIC_<NOM>}
      secrets: [build_token]
    image: <app>
    environment:
      DATABASE_URL: ${DATABASE_URL}     # ❌ env_file: .env
    restart: unless-stopped
    init: true
    mem_limit: 1g
    logging:
      driver: json-file
      options: { max-size: "20m", max-file: "5" }

secrets:
  build_token:
    environment: BUILD_TOKEN

# ✅ compose.override.yaml : base de dev, montée sur le chemin Postgres 18
services:
  postgres:
    image: postgres:18-alpine
    ports: ["5432:5432"]
    volumes:
      - pgdata:/var/lib/postgresql       # ❌ /var/lib/postgresql/data casse Postgres 18
```
