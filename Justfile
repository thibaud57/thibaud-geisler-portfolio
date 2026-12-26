set minimum-version := "1.58.0"
set dotenv-load
set dotenv-required
set default-list
# Sans lui, un commentaire en corps de recette part au shell et s'affiche : check ne serait plus muet
set ignore-comments
# bash sur tous les OS (Git Bash sous Windows) : set windows-shell est deprecie depuis just 1.56
set shell := ["bash", "-cu"]
# Recettes [script] : un seul bash pour tout le corps
set script-interpreter := ["bash", "-eu"]

# `CHECKOUT_ISOLATION=true` (worker d'agent-os) : base, port et adresses de l'app propres au worktree, rendus par
# scripts/run-database.ts, que node lance seul : `just install` les calcule aussi, sur un worktree sans dépendances
CHECKOUT_ISOLATION := env("CHECKOUT_ISOLATION", "")
RUN_DATABASE := "node scripts/run-database.ts"
# Une variable absente s'exporte vide : t3-env et better-auth la tiennent pour absente
export PORT := if CHECKOUT_ISOLATION == "true" { shell(RUN_DATABASE + " port") } else { env("PORT", "3000") }
# Privée : `just --evaluate` afficherait son mot de passe
[private]
export DATABASE_URL := if CHECKOUT_ISOLATION == "true" { shell(RUN_DATABASE + " url") } else { env("DATABASE_URL", "") }
export NEXT_PUBLIC_SITE_URL := if CHECKOUT_ISOLATION == "true" { "http://localhost:" + PORT } else { env("NEXT_PUBLIC_SITE_URL", "") }
export BETTER_AUTH_URL := if CHECKOUT_ISOLATION == "true" { "http://localhost:" + PORT } else { env("BETTER_AUTH_URL", "") }
DEV_DIR := env("TMPDIR", "/tmp") / "just-dev" / file_name(justfile_directory()) + "-" + sha256(justfile_directory())
ZIZMOR_VERSION := "1.32.0"
# Moitié des cœurs, au moins 2 : au-delà, les workers se disputent la base de test
TEST_WORKERS := env("TEST_WORKERS", shell('n=$1; echo $(( n > 4 ? n / 2 : (n < 2 ? 1 : 2) ))', num_cpus()))

# ── Dev ───────────────────────────────────────────────────────────────────────

# Démarre le serveur Next.js en fond (PORT, 3000 par défaut) : rend la main quand il répond
[group('dev')]
dev: stop
    just _start dev {{ PORT }} . pnpm dev

# Arrête le serveur Next.js
[group('dev')]
stop: (_stop "dev" PORT)

# Crée une session admin de dev sans Google et écrit son cookie au format curl dans FILE
[group('dev')]
dev-login FILE:
    # react-server : auth.ts importe server-only, qui lève hors d'un Server Component et se résout en module vide sous cette condition
    pnpm exec tsx --conditions=react-server scripts/dev-login.ts "{{ FILE }}"

# Copie le contrat OpenAPI d'agent-os dans le dépôt, puis régénère les types et schémas Zod
[group('dev')]
[script]
agent-os-contract AGENT_OS_DIR="../agent-os":
    # Généré hors ligne depuis le clone d'agent-os, sur le tag de la release visée
    # Prettier réindente la copie : elle passe ainsi pnpm format:check sans entrée dans .prettierignore
    set -o pipefail
    trap 'rm -f src/server/agent-os/openapi.json.tmp' EXIT
    echo "agent-os : $(git -C "{{ AGENT_OS_DIR }}" describe --tags --always --dirty)"
    (cd "{{ AGENT_OS_DIR }}" && PYTHONIOENCODING=utf-8 uv run --frozen python -c "import json; from agent_os.api.app import create_app; from agent_os.settings import ApiSettings; print(json.dumps(create_app(ApiSettings.model_construct()).openapi(), ensure_ascii=False))") \
      | pnpm exec prettier --stdin-filepath src/server/agent-os/openapi.json \
      > src/server/agent-os/openapi.json.tmp
    mv src/server/agent-os/openapi.json.tmp src/server/agent-os/openapi.json
    pnpm generate:agent-os

# Dernières lignes du log du serveur (`-f` pour suivre)
[group('dev')]
[positional-arguments]
logs *ARGS:
    tail -n 200 "$@" "{{ DEV_DIR }}"/*.log

# Lance une commande détachée et rend la main quand son port répond (`-` : process sans port, prêt s'il tient 3 s)
[positional-arguments]
[private]
[script]
_start name port dir +command:
    name=$1 port=$2
    log="{{ DEV_DIR }}/$name.log"
    launcher="{{ DEV_DIR }}/$name.sh"
    listening() { (exec 3<>"/dev/tcp/localhost/$port") 2>/dev/null; }
    if [ "$port" != - ]; then
        for _ in 1 2 3 4 5; do listening || break; sleep 1; done
        if listening; then echo "port $port tenu par un autre process" >&2; exit 1; fi
    fi
    mkdir -p "{{ DEV_DIR }}"
    { printf 'cd %q\nexec > %q 2>&1 < /dev/null\nexec' "$PWD/$3" "$log"; printf ' %q' "${@:4}"; echo; } > "$launcher"
    # Pid et date de démarrage, que `_stop` compare pour ne jamais tuer un pid réattribué
    if [ "{{ os_family() }}" = windows ]; then
        # Start-Process : lancé par bash, le process garderait ouverte la sortie de `just` et bloquerait l'appelant qui la lit
        identity=$(powershell -NoProfile -Command "\$p = Start-Process -WindowStyle Hidden -PassThru -FilePath '$(cygpath -w "$BASH")' -ArgumentList '\"$(cygpath -m "$launcher")\"'; \"\$(\$p.Id) \$(\$p.StartTime.Ticks)\"")
        identity=${identity%$'\r'}
        pid=${identity% *}
        alive() { tasklist //FI "PID eq $pid" //NH | grep -q "$pid"; }
        log=$(cygpath -m "$log")
    else
        setsid bash "$launcher" > /dev/null 2>&1 < /dev/null &
        pid=$!
        identity="$pid $(sed 's/.*) //' "/proc/$pid/stat" | cut -d' ' -f20)"
        alive() { kill -0 "$pid" 2>/dev/null; }
    fi
    echo "$identity" > "{{ DEV_DIR }}/$name.pid"
    for _ in $(seq 1 120); do
        if [ "$port" = - ]; then sleep 3; fi
        if ! alive; then echo "$name arrêté au démarrage :" >&2; tail -n 20 "$log" >&2; exit 1; fi
        if [ "$port" = - ]; then echo "$name démarré, log : $log"; exit 0; fi
        if listening; then echo "$name prêt sur le port $port, log : $log"; exit 0; fi
        sleep 1
    done
    echo "$name muet après 120 s :" >&2
    tail -n 20 "$log" >&2
    just _stop "$name" "$port"
    exit 1

# Arrête le serveur qui tient le port, ou le process sans port lancé par `_start`
[private]
[script]
[windows]
_stop name port:
    # `//` : depuis Git Bash, MSYS convertirait `/PID` en chemin Windows
    if [ "{{ port }}" != - ]; then
        netstat -ano | awk '/:{{ port }} .*LISTENING/ {print $NF}' | sort -u | xargs -r -I{} taskkill //PID {} //T //F || true
        exit 0
    fi
    file="{{ DEV_DIR }}/{{ name }}.pid"
    [ -f "$file" ] || exit 0
    read -r pid started < "$file"
    rm -f "$file"
    powershell -NoProfile -Command "\$p = Get-Process -Id $pid -ErrorAction SilentlyContinue; if (\$p -and \$p.StartTime.Ticks -eq $started) { taskkill /PID $pid /T /F | Out-Null }; exit 0"

# Arrête le groupe de process lancé par `_start`, jamais celui d'un autre projet
[linux]
[private]
[script]
_stop name port:
    file="{{ DEV_DIR }}/{{ name }}.pid"
    [ -f "$file" ] || exit 0
    read -r pid started < "$file"
    rm -f "$file"
    [ -r "/proc/$pid/stat" ] || exit 0
    [ "$(sed 's/.*) //' "/proc/$pid/stat" | cut -d' ' -f20)" = "$started" ] || exit 0
    kill -- "-$pid" 2>/dev/null || exit 0
    for _ in $(seq 1 50); do kill -0 -- "-$pid" 2>/dev/null || exit 0; sleep 0.2; done
    kill -9 -- "-$pid"

# ── Quality ───────────────────────────────────────────────────────────────────

# Build de production Next.js
[group('quality')]
build:
    pnpm build

# Lint ESLint sur src/, formatage et schéma Prisma
[group('quality')]
lint-code:
    pnpm lint
    pnpm format:check
    pnpm prisma validate

# Lint des workflows GitHub Actions (actionlint puis zizmor)
[group('quality')]
lint-workflows:
    actionlint
    GH_TOKEN="${GH_TOKEN:-$(gh auth token)}" uvx zizmor@{{ ZIZMOR_VERSION }} .

# Lint complet : code et workflows
[group('quality')]
lint: lint-code lint-workflows

# Reformate tout le depot
[group('quality')]
format:
    pnpm format
    pnpm prisma format

# Vérifie les types (typegen Next.js + tsc)
[group('quality')]
typecheck:
    pnpm typecheck

# Vulnérabilités des dépendances (même seuil que la CI, qui ne bloque pas)
[group('quality')]
audit:
    pnpm audit --audit-level=high

# Tous les projets Vitest ensemble, couverture fusionnée : plancher de 80 % (lignes et branches), anti-régression
[group('quality')]
test:
    pnpm vitest run --maxWorkers={{ TEST_WORKERS }} --coverage --coverage.thresholds.lines=80 --coverage.thresholds.branches=80

# Tests unitaires (Vitest) : composants et hooks en jsdom, le reste en Node
[group('quality')]
test-unit:
    pnpm vitest run --maxWorkers={{ TEST_WORKERS }} --project dom --project node --project server

# Tests d'intégration : une base par worker, copiée d'un modèle migré (voir vitest.global-setup.ts)
[group('quality')]
test-integration:
    pnpm vitest run --maxWorkers={{ TEST_WORKERS }} --project integration

# Tests en mode watch
[group('quality')]
test-watch:
    pnpm test:watch

# Tests ciblés : fichiers, dossiers ou options de Vitest (`--project <nom>`, `-t <motif>`), sans couverture ni workers
[group('quality')]
[positional-arguments]
vitest *ARGS:
    pnpm vitest run "$@"

# Un scénario de la recette /verify contre l'app lancée par just dev (ex : just verify prospection)
[group('quality')]
[positional-arguments]
verify parcours *ARGS:
    node .claude/skills/verify/scripts/{{ parcours }}.mjs "${@:2}"

# Tous les scénarios de /verify à la suite (écrit dans la base du checkout sous un préfixe de passage, puis nettoie)
[group('quality')]
[positional-arguments]
verify-all *ARGS:
    node .claude/skills/verify/scripts/run_all.mjs "$@"

# ── Infrastructure ────────────────────────────────────────────────────────────

# Démarre les services Docker (profil validation)
[group('infra')]
docker-up:
    docker compose --profile validation up -d

# Arrête les services Docker
[group('infra')]
docker-down:
    docker compose --profile validation down

# ── DB ────────────────────────────────────────────────────────────────────────

# Démarre Postgres (worktree isolé : crée sa base si elle manque) + applique les migrations, idempotent
[group('db')]
db:
    {{ if CHECKOUT_ISOLATION == "true" { RUN_DATABASE + " create" } else { "docker compose up -d --wait postgres" } }}
    pnpm prisma migrate deploy

# Worktree isolé seulement : recrée sa base, applique les migrations puis la remplit
[group('db')]
db-fresh: && db db-seed
    {{ RUN_DATABASE }} recreate

# Worktree isolé seulement : retire sa base et les bases de test qui en dérivent
[group('db')]
db-drop:
    {{ RUN_DATABASE }} drop

# Exécute le SQL reçu sur l'entrée standard, lignes `a|b` comme `psql -A -t`
[group('db')]
db-sql:
    @node scripts/db-sql.ts

# Crée et applique une migration Prisma
[group('db')]
db-migrate LABEL:
    pnpm prisma migrate dev --name "{{ LABEL }}"

# Remplit une base neuve de données de dev fictives (refuse une base qui porte déjà des projets ou des entreprises)
[group('db')]
db-seed:
    pnpm exec tsx prisma/seed.ts

# Réinitialise la DB de dev (drop + recreate + migrate, sans données : just db-seed ou just db-restore ensuite)
[confirm('Cela va DROP la DB de dev. Continuer ?')]
[group('db')]
db-reset:
    pnpm prisma migrate reset --force

# Dump des données de la DB de dev (tout sauf le schéma auth), dans dumps/ ignoré par git
[group('db')]
[script]
db-dump:
    mkdir -p dumps
    docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d portfolio_dev -Fc --data-only --exclude-schema=auth' > "dumps/portfolio_dev-$(date +%Y%m%d-%H%M%S).dump"
    ls -1t dumps | head -1

# Restaure un dump dans la DB de dev, à lancer sur une base vidée par just db-reset
[group('db')]
db-restore FILE:
    docker compose exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d portfolio_dev --data-only --disable-triggers' < "{{ FILE }}"

# Ouvre Prisma Studio (http://localhost:5555)
[group('db')]
db-studio:
    pnpm prisma studio

# ── Setup ─────────────────────────────────────────────────────────────────────

# Installe les dépendances (pnpm)
[group('setup')]
install:
    pnpm install

# Setup complet : dépendances, base prête. Les données de dev : just db-seed
[group('setup')]
setup: install db

# Vérifie que l'environnement local est prêt : sortie vide = rien à signaler
[group('setup')]
check:
    @command -v node >/dev/null 2>&1 || echo "⚠️ Node requis (voir devEngines de package.json)"
    @command -v pnpm >/dev/null 2>&1 || echo "⚠️ pnpm requis (voir devEngines de package.json)"
    @command -v actionlint >/dev/null 2>&1 || echo "⚠️ actionlint requis pour just lint-workflows (winget install rhysd.actionlint)"
    @command -v uv >/dev/null 2>&1 || echo "⚠️ uv requis pour just lint-workflows (zizmor via uvx, winget install astral-sh.uv)"
    @test -d node_modules || echo "⚠️ Dépendances absentes, lancer just install"
    @test -d .next/types || echo "⚠️ Types Next absents, lancer just typecheck (son hook pretypecheck les génère)"
    @[ -n "${DATABASE_URL:-}" ] || echo "⚠️ DATABASE_URL manquant dans .env"
    @[ -n "${NEXT_PUBLIC_SITE_URL:-}" ] || echo "⚠️ NEXT_PUBLIC_SITE_URL manquant dans .env"
    @[ "{{ CHECKOUT_ISOLATION }}" = true ] || docker info > /dev/null 2>&1 || echo "⚠️ Docker non disponible"
    @[ "{{ CHECKOUT_ISOLATION }}" = true ] || docker compose ps postgres --format json 2>/dev/null | grep -q '"Health":"healthy"' || echo "⚠️ PostgreSQL non accessible, lancer just db"
    @[ "{{ CHECKOUT_ISOLATION }}" != true ] || echo 'select 1' | node scripts/db-sql.ts > /dev/null 2>&1 || echo "⚠️ Base du worktree non accessible, lancer just db"
