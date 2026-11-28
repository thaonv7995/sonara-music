#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

PROFILE="core"
NO_PULL=0
BRANCH=""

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
      echo "[Sonara] Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

if [[ ! -f .env ]]; then
  echo "[Sonara] .env not found. Running initial deploy instead..."
  exec ./scripts/deploy.sh --profile "$PROFILE"
fi

# 1. Pull latest source from Git
if [[ "$NO_PULL" -eq 0 ]]; then
  CURRENT_BRANCH="${BRANCH:-$(git rev-parse --abbrev-ref HEAD)}"
  echo "[Sonara] Pulling latest code from origin/${CURRENT_BRANCH}..."
  git fetch origin "$CURRENT_BRANCH"
  git pull --ff-only origin "$CURRENT_BRANCH"
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

# 2. Rebuild and recreate only updated containers cleanly
echo "[Sonara] Rebuilding and restarting changed containers (profile: ${PROFILE})..."
docker compose --profile "$PROFILE" up -d --build --remove-orphans

# 3. Apply idempotent SQL schema updates safely
if [[ -f packages/db/migrations/0000_init_v2_pgvector.sql ]]; then
  echo "[Sonara] Ensuring PostgreSQL 17 + pgvector schema is up to date..."
  docker compose --profile "$PROFILE" exec -T postgres \
    psql -U "${POSTGRES_USER:-music}" -d "${POSTGRES_DB:-personal_music_v2}" -v ON_ERROR_STOP=1 \
    < packages/db/migrations/0000_init_v2_pgvector.sql >/dev/null
fi

# 4. Verify live health
echo "[Sonara] Verifying API health..."
HEALTHY=0
for _ in $(seq 1 30); do
  if docker compose --profile "$PROFILE" exec -T api wget -qO- http://127.0.0.1:8080/healthz >/dev/null 2>&1; then
    HEALTHY=1
    break
  fi
  sleep 2
done

if [[ "$HEALTHY" -ne 1 ]]; then
  echo "[Sonara] Error: API failed health check after update!" >&2
  docker compose --profile "$PROFILE" logs --tail=40 api
  exit 1
fi

# 5. Reclaim unused Docker layers from previous builds
docker image prune -f >/dev/null 2>&1 || true

echo ""
echo "[Sonara] Update complete! Running revision: $(git rev-parse --short HEAD)"
echo "[Sonara] Live at: ${PUBLIC_API_URL:-http://localhost:${EDGE_PORT:-8088}}"
