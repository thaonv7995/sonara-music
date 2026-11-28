#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

PROFILE="core"
NO_PULL=0
BRANCH=""

log()  { printf '\033[1;35m[Sonara]\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m[Sonara]\033[0m %s\n' "$*"; }
err()  { printf '\033[1;31m[Sonara]\033[0m %s\n' "$*" >&2; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --profile)
      PROFILE="${2:-core}"
      shift 2
      ;;
    --branch)
      BRANCH="${2:-}"
      shift 2
      ;;
    --no-pull)
      NO_PULL=1
      shift
      ;;
    -h|--help)
      echo "Usage: ./scripts/update.sh [--branch <name>] [--profile core|ai] [--no-pull]"
      exit 0
      ;;
    *)
      err "Unknown option: $1"
      exit 1
      ;;
  esac
done

if [[ ! -f .env ]]; then
  log ".env not found — running initial deploy instead..."
  exec ./scripts/deploy.sh --profile "$PROFILE"
fi

DOCKER_CMD=(docker)
if ! docker info >/dev/null 2>&1; then
  if [[ "$(uname -s)" == "Linux" ]] && command -v sudo >/dev/null 2>&1 && sudo docker info >/dev/null 2>&1; then
    DOCKER_CMD=(sudo docker)
  else
    err "Docker daemon is not reachable."
    exit 1
  fi
fi

# 1. Pull latest source from GitHub
if [[ "$NO_PULL" -eq 0 ]]; then
  CURRENT_BRANCH="${BRANCH:-$(git rev-parse --abbrev-ref HEAD)}"
  log "Pulling latest code from origin/${CURRENT_BRANCH}..."
  git fetch origin "$CURRENT_BRANCH"
  git pull --ff-only origin "$CURRENT_BRANCH"
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

# 2. Rebuild and recreate only updated containers cleanly
log "Rebuilding and restarting updated containers (profile: ${PROFILE}, port: ${EDGE_PORT:-22795})..."
"${DOCKER_CMD[@]}" compose --profile "$PROFILE" up -d --build --remove-orphans

# 3. Apply idempotent SQL schema updates safely (zero data loss)
if [[ -f packages/db/migrations/0000_init_v2_pgvector.sql ]]; then
  log "Ensuring PostgreSQL 17 + pgvector schema is up to date..."
  "${DOCKER_CMD[@]}" compose --profile "$PROFILE" exec -T postgres \
    psql -U "${POSTGRES_USER:-music}" -d "${POSTGRES_DB:-personal_music_v2}" -v ON_ERROR_STOP=1 \
    < packages/db/migrations/0000_init_v2_pgvector.sql >/dev/null
fi

# 4. Verify live health via Edge Gateway & API
LOCAL_EDGE="http://127.0.0.1:${EDGE_PORT:-22795}"
log "Verifying live health on port ${EDGE_PORT:-22795}..."
HEALTHY=0
for _ in $(seq 1 30); do
  if curl -fsS "${LOCAL_EDGE}/healthz" >/dev/null 2>&1 || "${DOCKER_CMD[@]}" compose --profile "$PROFILE" exec -T api wget -qO- http://127.0.0.1:8080/healthz >/dev/null 2>&1; then
    HEALTHY=1
    break
  fi
  sleep 2
done

if [[ "$HEALTHY" -ne 1 ]]; then
  err "API failed health check after update!"
  "${DOCKER_CMD[@]}" compose --profile "$PROFILE" logs --tail=40 api caddy
  exit 1
fi

# 5. Reclaim unused Docker layers from previous builds
"${DOCKER_CMD[@]}" image prune -f >/dev/null 2>&1 || true

echo ""
ok "Update complete! Running revision: $(git rev-parse --short HEAD)"
ok "Live at: ${PUBLIC_API_URL:-http://localhost:${EDGE_PORT:-22795}}"
