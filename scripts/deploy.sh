#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

PROFILE="core"
DOMAIN=""
PUBLIC_URL=""
EDGE_PORT_ARG=""

usage() {
  cat <<'EOF'
Usage: ./scripts/deploy.sh [options]

Options:
  --domain <host>       Deploy directly on VPS with Automatic HTTPS (Let's Encrypt) on ports 80/443
                        Example: ./scripts/deploy.sh --domain music.example.com
  --url <public-url>    Deploy behind existing reverse proxy / Cloudflare Tunnel / IP
                        Example: ./scripts/deploy.sh --url http://192.168.1.10:8088 --port 8088
  --port <port>         HTTP port exposed by Caddy Edge (default: 8088, or 80 with --domain)
  --profile <core|ai>   Docker Compose profile (default: core)
  -h, --help            Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --domain)
      DOMAIN="${2:-}"
      shift 2
      ;;
    --url)
      PUBLIC_URL="${2:-}"
      shift 2
      ;;
    --port)
      EDGE_PORT_ARG="${2:-}"
      shift 2
      ;;
    --profile)
      PROFILE="${2:-core}"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "[Sonara] Unknown option: $1" >&2
      usage
      exit 1
      ;;
  esac
done

# 1. Verify Docker & Compose v2
if ! command -v docker >/dev/null 2>&1; then
  echo "[Sonara] Error: Docker is not installed. Install Docker first: https://docs.docker.com/engine/install/" >&2
  exit 1
fi
if ! docker compose version >/dev/null 2>&1; then
  echo "[Sonara] Error: Docker Compose v2 plugin is required ('docker compose')." >&2
  exit 1
fi

set_env_var() {
  local key="$1"
  local val="$2"
  local file="$3"
  local tmp="${file}.tmp.$$"
  awk -v k="$key" -v v="$val" '
    BEGIN { found = 0 }
    $0 ~ ("^" k "=") { print k "=" v; found = 1; next }
    { print }
    END { if (!found) print k "=" v }
  ' "$file" > "$tmp" && mv "$tmp" "$file"
}

gen_secret() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 32
  else
    LC_ALL=C tr -dc 'a-f0-9' </dev/urandom | head -c 64
  fi
}

# 2. Initialize .env with strong random production secrets on first deploy
if [[ ! -f .env ]]; then
  echo "[Sonara] Creating .env from .env.example with auto-generated secrets..."
  cp .env.example .env

  PG_PASS="$(gen_secret | cut -c1-28)"
  JWT_SECRET="$(gen_secret)"
  MEDIA_SECRET="$(gen_secret)"

  set_env_var "POSTGRES_PASSWORD" "$PG_PASS" .env
  set_env_var "DATABASE_URL" "postgresql://music:${PG_PASS}@localhost:5432/personal_music_v2" .env
  set_env_var "JWT_ACCESS_SECRET" "$JWT_SECRET" .env
  set_env_var "MEDIA_SIGNING_SECRET" "$MEDIA_SECRET" .env
fi

# 3. Apply CLI deployment overrides cleanly
if [[ -n "$DOMAIN" ]]; then
  CLEAN_DOMAIN="${DOMAIN#https://}"
  CLEAN_DOMAIN="${CLEAN_DOMAIN#http://}"
  CLEAN_DOMAIN="${CLEAN_DOMAIN%%/*}"
  set_env_var "SITE_ADDRESS" "$CLEAN_DOMAIN" .env
  set_env_var "EDGE_PORT" "${EDGE_PORT_ARG:-80}" .env
  set_env_var "EDGE_HTTPS_PORT" "443" .env
  set_env_var "PUBLIC_API_URL" "https://${CLEAN_DOMAIN}" .env
  set_env_var "PUBLIC_MEDIA_URL" "https://${CLEAN_DOMAIN}/media" .env
  set_env_var "S3_PUBLIC_ENDPOINT" "https://${CLEAN_DOMAIN}" .env
elif [[ -n "$PUBLIC_URL" ]]; then
  CLEAN_URL="${PUBLIC_URL%/}"
  set_env_var "SITE_ADDRESS" ":80" .env
  if [[ -n "$EDGE_PORT_ARG" ]]; then
    set_env_var "EDGE_PORT" "$EDGE_PORT_ARG" .env
  fi
  set_env_var "PUBLIC_API_URL" "$CLEAN_URL" .env
  set_env_var "PUBLIC_MEDIA_URL" "${CLEAN_URL}/media" .env
  set_env_var "S3_PUBLIC_ENDPOINT" "$CLEAN_URL" .env
elif [[ -n "$EDGE_PORT_ARG" ]]; then
  set_env_var "EDGE_PORT" "$EDGE_PORT_ARG" .env
fi

# Load resolved values for health check output
set -a
# shellcheck disable=SC1091
source .env
set +a

echo "[Sonara] Building and starting Docker stack (profile: ${PROFILE})..."
docker compose --profile "$PROFILE" up -d --build --remove-orphans

# 4. Wait for API readiness via Edge Gateway
HEALTH_URL="http://127.0.0.1:${EDGE_PORT:-8088}/healthz"
if [[ "${SITE_ADDRESS:-:80}" != ":80" ]]; then
  HEALTH_URL="${PUBLIC_API_URL:-http://127.0.0.1:8088}/healthz"
fi

echo "[Sonara] Waiting for services to become healthy..."
HEALTHY=0
for _ in $(seq 1 45); do
  if curl -fsSk "$HEALTH_URL" >/dev/null 2>&1 || docker compose --profile "$PROFILE" exec -T api wget -qO- http://127.0.0.1:8080/healthz >/dev/null 2>&1; then
    HEALTHY=1
    break
  fi
  sleep 2
done

if [[ "$HEALTHY" -ne 1 ]]; then
  echo "[Sonara] Warning: Health check timed out. Inspect logs with: docker compose --profile ${PROFILE} logs -f api caddy" >&2
  exit 1
fi

echo ""
echo "=========================================================="
echo "  Sonara deployed successfully!"
echo "=========================================================="
echo "  Web App       : ${PUBLIC_API_URL:-http://localhost:${EDGE_PORT:-8088}}"
echo "  API Reference : ${PUBLIC_API_URL:-http://localhost:${EDGE_PORT:-8088}}/docs"
echo "  iOS / Ext URL : ${PUBLIC_API_URL:-http://localhost:${EDGE_PORT:-8088}}"
echo "  Update later  : ./scripts/update.sh"
echo "=========================================================="
