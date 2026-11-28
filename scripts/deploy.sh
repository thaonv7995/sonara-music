#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

PROFILE="core"
DOMAIN=""
PUBLIC_URL=""
EDGE_PORT_ARG=""
DEFAULT_PORT="22795"

log()  { printf '\033[1;35m[Sonara]\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m[Sonara]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[Sonara]\033[0m %s\n' "$*"; }
err()  { printf '\033[1;31m[Sonara]\033[0m %s\n' "$*" >&2; }

usage() {
  cat <<'EOF'
Usage: ./scripts/deploy.sh [options]

Options:
  --port <port>         HTTP port exposed by Sonara Edge Gateway (default: 22795)
  --url <public-url>    Public URL when behind reverse proxy / Cloudflare Tunnel / IP
                        Example: ./scripts/deploy.sh --url https://music.example.com --port 22795
  --domain <host>       Direct VPS deploy with Automatic HTTPS (Let's Encrypt) on ports 80/443
                        Example: ./scripts/deploy.sh --domain music.example.com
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
    --branch)
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      err "Unknown option: $1"
      usage
      exit 1
      ;;
  esac
done

# 1. Verify Docker & Compose v2 (use sudo automatically on Linux if current shell isn't in docker group yet)
if ! command -v docker >/dev/null 2>&1; then
  err "Docker is not installed. Run the 1-command installer to auto-install prerequisites:"
  echo "  curl -fsSL https://raw.githubusercontent.com/thaonv7995/sonara-music/main/scripts/install.sh | bash" >&2
  exit 1
fi

DOCKER_CMD=(docker)
if ! docker info >/dev/null 2>&1; then
  if [[ "$(uname -s)" == "Linux" ]] && command -v sudo >/dev/null 2>&1 && sudo docker info >/dev/null 2>&1; then
    DOCKER_CMD=(sudo docker)
  else
    err "Docker daemon is not reachable. Start Docker and try again."
    exit 1
  fi
fi

if ! "${DOCKER_CMD[@]}" compose version >/dev/null 2>&1; then
  err "Docker Compose v2 plugin ('docker compose') is required."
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

gen_admin_password() {
  # Readable 16-char high-entropy password (no ambiguous O/0/I/l or shell-escaping chars)
  local chars='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  local out=""
  if command -v openssl >/dev/null 2>&1; then
    out="$(openssl rand -base64 32 | tr -dc "$chars" | head -c 16 || true)"
  fi
  if [[ "${#out}" -lt 16 ]]; then
    out="$(LC_ALL=C tr -dc "$chars" </dev/urandom | head -c 16)"
  fi
  echo "$out"
}

detect_server_ip() {
  local ip=""
  if [[ "$(uname -s)" == "Linux" ]]; then
    ip="$(curl -4 -fsS --max-time 3 https://api.ipify.org 2>/dev/null || true)"
    if [[ -z "$ip" ]]; then
      ip="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
    fi
  elif [[ "$(uname -s)" == "Darwin" ]]; then
    ip="$(ipconfig getifaddr en0 2>/dev/null || true)"
  fi
  if [[ -z "$ip" ]]; then
    ip="localhost"
  fi
  echo "$ip"
}

open_firewall_port() {
  local port="$1"
  [[ "$(uname -s)" != "Linux" ]] && return 0
  local sudo_cmd=""
  [[ "$(id -u)" -ne 0 ]] && command -v sudo >/dev/null 2>&1 && sudo_cmd="sudo"

  if command -v ufw >/dev/null 2>&1 && $sudo_cmd ufw status 2>/dev/null | grep -qi "Status: active"; then
    log "Opening firewall port ${port}/tcp via UFW..."
    $sudo_cmd ufw allow "${port}/tcp" >/dev/null 2>&1 || true
  elif command -v firewall-cmd >/dev/null 2>&1 && $sudo_cmd firewall-cmd --state >/dev/null 2>&1; then
    log "Opening firewall port ${port}/tcp via firewalld..."
    $sudo_cmd firewall-cmd --permanent --add-port="${port}/tcp" >/dev/null 2>&1 || true
    $sudo_cmd firewall-cmd --reload >/dev/null 2>&1 || true
  fi
}

# 2. Initialize .env with strong random production secrets on first deploy
FIRST_DEPLOY=0
if [[ ! -f .env ]]; then
  FIRST_DEPLOY=1
  log "Creating .env from .env.example with auto-generated production secrets..."
  cp .env.example .env

  PG_PASS="$(gen_secret | cut -c1-28)"
  JWT_SECRET="$(gen_secret)"
  MEDIA_SECRET="$(gen_secret)"
  INITIAL_ADMIN_PASS="$(gen_admin_password)"

  set_env_var "POSTGRES_PASSWORD" "$PG_PASS" .env
  set_env_var "DATABASE_URL" "postgresql://music:${PG_PASS}@localhost:22791/personal_music_v2" .env
  set_env_var "JWT_ACCESS_SECRET" "$JWT_SECRET" .env
  set_env_var "MEDIA_SIGNING_SECRET" "$MEDIA_SECRET" .env
  set_env_var "ALLOW_REGISTRATION" "false" .env
  set_env_var "ADMIN_EMAIL" "admin@sonara.com" .env
  set_env_var "ADMIN_USERNAME" "admin" .env
  set_env_var "ADMIN_PASSWORD" "$INITIAL_ADMIN_PASS" .env
fi

# 3. Apply Domain / URL / Port settings cleanly (default port: 22795)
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
  open_firewall_port 80
  open_firewall_port 443
elif [[ -n "$PUBLIC_URL" ]]; then
  CLEAN_URL="${PUBLIC_URL%/}"
  TARGET_PORT="${EDGE_PORT_ARG:-$DEFAULT_PORT}"
  set_env_var "SITE_ADDRESS" ":80" .env
  set_env_var "EDGE_PORT" "$TARGET_PORT" .env
  set_env_var "PUBLIC_API_URL" "$CLEAN_URL" .env
  set_env_var "PUBLIC_MEDIA_URL" "${CLEAN_URL}/media" .env
  set_env_var "S3_PUBLIC_ENDPOINT" "$CLEAN_URL" .env
  open_firewall_port "$TARGET_PORT"
else
  TARGET_PORT="${EDGE_PORT_ARG:-$DEFAULT_PORT}"
  if [[ "$FIRST_DEPLOY" -eq 1 ]]; then
    SERVER_IP="$(detect_server_ip)"
    AUTO_URL="http://${SERVER_IP}:${TARGET_PORT}"
    set_env_var "SITE_ADDRESS" ":80" .env
    set_env_var "EDGE_PORT" "$TARGET_PORT" .env
    set_env_var "PUBLIC_API_URL" "$AUTO_URL" .env
    set_env_var "PUBLIC_MEDIA_URL" "${AUTO_URL}/media" .env
    set_env_var "S3_PUBLIC_ENDPOINT" "$AUTO_URL" .env
  elif [[ -n "$EDGE_PORT_ARG" ]]; then
    set_env_var "EDGE_PORT" "$EDGE_PORT_ARG" .env
  fi
  open_firewall_port "$TARGET_PORT"
fi

# Load resolved values
set -a
# shellcheck disable=SC1091
source .env
set +a

# 4. Build & Start Complete Sonara Stack
log "Building and starting Sonara Docker stack (profile: ${PROFILE}, port: ${EDGE_PORT:-22795})..."
"${DOCKER_CMD[@]}" compose --profile "$PROFILE" up -d --build --remove-orphans

# 5. Wait for API & Web Gateway readiness
LOCAL_EDGE="http://127.0.0.1:${EDGE_PORT:-22795}"
log "Waiting for Sonara services to become healthy..."
HEALTHY=0
for _ in $(seq 1 45); do
  if curl -fsS "${LOCAL_EDGE}/healthz" >/dev/null 2>&1 || "${DOCKER_CMD[@]}" compose --profile "$PROFILE" exec -T api wget -qO- http://127.0.0.1:8080/healthz >/dev/null 2>&1; then
    HEALTHY=1
    break
  fi
  sleep 2
done

if [[ "$HEALTHY" -ne 1 ]]; then
  err "Health check timed out. Inspect logs with: docker compose --profile ${PROFILE} logs -f api caddy"
  exit 1
fi

# 6. Verify Web SPA responds 200 through Caddy
if ! curl -fsS -o /dev/null "${LOCAL_EDGE}/" 2>/dev/null; then
  warn "Caddy Edge is warming up; check status with: docker compose --profile ${PROFILE} ps"
fi

echo ""
ok "=========================================================="
ok "  Sonara Music Server deployed & running!"
ok "=========================================================="
echo "  Install Dir   : ${ROOT_DIR}"
echo "  Listening Port: ${EDGE_PORT:-22795}"
echo "  Web App       : ${PUBLIC_API_URL:-http://localhost:${EDGE_PORT:-22795}}"
echo "  API Reference : ${PUBLIC_API_URL:-http://localhost:${EDGE_PORT:-22795}}/docs"
echo "  iOS / Ext URL : ${PUBLIC_API_URL:-http://localhost:${EDGE_PORT:-22795}}"
echo ""
if [[ "$FIRST_DEPLOY" -eq 1 ]]; then
  echo "  Initial Admin Account (Personal Mode — public signup disabled):"
  echo "    Email       : ${ADMIN_EMAIL:-admin@sonara.com}"
  echo "    Password    : ${ADMIN_PASSWORD}"
  echo "    Note        : Đổi mật khẩu ngay tại Cài đặt -> Đổi mật khẩu sau khi đăng nhập."
  echo ""
else
  echo "  Admin Account : ${ADMIN_EMAIL:-admin@sonara.com} (đăng ký công khai đang tắt)"
  echo ""
fi
echo "  1-Command Update:"
echo "    curl -fsSL https://raw.githubusercontent.com/thaonv7995/sonara-music/main/scripts/install.sh | bash -s -- --update"
echo "=========================================================="
