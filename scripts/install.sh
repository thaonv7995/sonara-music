#!/usr/bin/env bash
# ==============================================================================
# Sonara Music — 1-Command Server Installer & Updater
# Repo: https://github.com/thaonv7995/sonara-music.git
#
# Deploy:
#   curl -fsSL https://raw.githubusercontent.com/thaonv7995/sonara-music/main/scripts/install.sh | bash
#
# Update:
#   curl -fsSL https://raw.githubusercontent.com/thaonv7995/sonara-music/main/scripts/install.sh | bash -s -- --update
# ==============================================================================
set -euo pipefail

REPO_URL="${SONARA_REPO_URL:-https://github.com/thaonv7995/sonara-music.git}"
BRANCH="${SONARA_BRANCH:-main}"
INSTALL_DIR="${SONARA_DIR:-}"
MODE="deploy"
PASS_ARGS=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --update|-u)
      MODE="update"
      shift
      ;;
    --dir)
      INSTALL_DIR="${2:-}"
      shift 2
      ;;
    --branch)
      BRANCH="${2:-main}"
      PASS_ARGS+=("--branch" "$BRANCH")
      shift 2
      ;;
    --repo)
      REPO_URL="${2:-$REPO_URL}"
      shift 2
      ;;
    -h|--help)
      cat <<'EOF'
Sonara 1-Command Server Installer & Updater

Usage:
  Deploy (default port 22795):
    curl -fsSL https://raw.githubusercontent.com/thaonv7995/sonara-music/main/scripts/install.sh | bash

  Deploy with custom domain (Auto-HTTPS 80/443) or public URL (port 22795):
    curl -fsSL https://raw.githubusercontent.com/thaonv7995/sonara-music/main/scripts/install.sh | bash -s -- --domain music.example.com
    curl -fsSL https://raw.githubusercontent.com/thaonv7995/sonara-music/main/scripts/install.sh | bash -s -- --url https://music.example.com --port 22795

  Update existing server installation:
    curl -fsSL https://raw.githubusercontent.com/thaonv7995/sonara-music/main/scripts/install.sh | bash -s -- --update

Options:
  --update, -u          Update an existing Sonara installation
  --dir <path>          Install directory (default: /opt/sonara or ~/sonara)
  --branch <name>       Git branch to deploy/update (default: main)
  --port <port>         HTTP Edge port (default: 22795)
  --url <public-url>    Public URL when behind reverse proxy / Cloudflare Tunnel
  --domain <host>       Direct domain for automatic Let's Encrypt HTTPS (80/443)
  --profile <core|ai>   Docker Compose profile (default: core)
EOF
      exit 0
      ;;
    *)
      PASS_ARGS+=("$1")
      shift
      ;;
  esac
done

log()  { printf '\033[1;35m[Sonara]\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m[Sonara]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[Sonara]\033[0m %s\n' "$*"; }
err()  { printf '\033[1;31m[Sonara]\033[0m %s\n' "$*" >&2; }

# ------------------------------------------------------------------------------
# 1. Detect OS, Architecture & Privilege Helper
# ------------------------------------------------------------------------------
OS_KERNEL="$(uname -s)"
OS_ARCH="$(uname -m)"
DISTRO_ID="unknown"
DISTRO_NAME="$OS_KERNEL"

if [[ "$OS_KERNEL" == "Linux" ]]; then
  if [[ -r /etc/os-release ]]; then
    # shellcheck disable=SC1091
    source /etc/os-release
    DISTRO_ID="${ID:-linux}"
    DISTRO_NAME="${PRETTY_NAME:-$DISTRO_ID}"
  fi
elif [[ "$OS_KERNEL" == "Darwin" ]]; then
  DISTRO_ID="macos"
  DISTRO_NAME="macOS $(sw_vers -productVersion 2>/dev/null || true)"
else
  err "Unsupported operating system: ${OS_KERNEL}. Sonara requires Linux or macOS."
  exit 1
fi

case "$OS_ARCH" in
  x86_64|amd64|arm64|aarch64) ;;
  *)
    err "Unsupported CPU architecture: ${OS_ARCH}. Supported: x86_64/amd64, arm64/aarch64."
    exit 1
    ;;
esac

SUDO=""
if [[ "$(id -u)" -ne 0 ]]; then
  if command -v sudo >/dev/null 2>&1; then
    SUDO="sudo"
  elif [[ "$OS_KERNEL" == "Linux" ]]; then
    err "Root privileges or 'sudo' are required on Linux to install missing system packages."
    exit 1
  fi
fi

log "Detected system: ${DISTRO_NAME} (${OS_ARCH})"

# Check basic system resources (Linux)
if [[ "$OS_KERNEL" == "Linux" ]]; then
  TOTAL_RAM_MB="$(awk '/MemTotal/ { printf "%d", $2 / 1024 }' /proc/meminfo 2>/dev/null || echo 0)"
  AVAIL_DISK_GB="$(df -BG / | awk 'NR==2 { gsub(/G/, "", $4); print $4 }' 2>/dev/null || echo 0)"
  if [[ "$TOTAL_RAM_MB" -gt 0 && "$TOTAL_RAM_MB" -lt 1800 ]]; then
    warn "Server RAM is ${TOTAL_RAM_MB}MB (< 2GB). Consider adding 2GB swap for smooth media transcoding."
  fi
  if [[ "$AVAIL_DISK_GB" -gt 0 && "$AVAIL_DISK_GB" -lt 5 ]]; then
    warn "Available root disk space is ${AVAIL_DISK_GB}GB (< 5GB). Builds and audio storage may run low."
  fi
fi

# ------------------------------------------------------------------------------
# 2. Check & Auto-Install Missing Prerequisites (git, curl, openssl, docker)
# ------------------------------------------------------------------------------
install_linux_packages() {
  local pkgs=("$@")
  [[ ${#pkgs[@]} -eq 0 ]] && return 0

  log "Installing missing packages: ${pkgs[*]}..."
  if command -v apt-get >/dev/null 2>&1; then
    $SUDO env DEBIAN_FRONTEND=noninteractive apt-get update -qq
    $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "${pkgs[@]}"
  elif command -v dnf >/dev/null 2>&1; then
    $SUDO dnf install -y -q "${pkgs[@]}"
  elif command -v yum >/dev/null 2>&1; then
    $SUDO yum install -y -q "${pkgs[@]}"
  elif command -v apk >/dev/null 2>&1; then
    $SUDO apk add --no-cache "${pkgs[@]}"
  elif command -v pacman >/dev/null 2>&1; then
    $SUDO pacman -Sy --noconfirm "${pkgs[@]}"
  else
    err "Could not detect package manager (apt/dnf/yum/apk/pacman). Please install manually: ${pkgs[*]}"
    exit 1
  fi
}

MISSING_BASE=()
command -v curl >/dev/null 2>&1 || MISSING_BASE+=("curl")
command -v git >/dev/null 2>&1 || MISSING_BASE+=("git")
command -v openssl >/dev/null 2>&1 || MISSING_BASE+=("openssl")
command -v ca-certificates >/dev/null 2>&1 || true

if [[ ${#MISSING_BASE[@]} -gt 0 ]]; then
  if [[ "$OS_KERNEL" == "Linux" ]]; then
    install_linux_packages "${MISSING_BASE[@]}" ca-certificates
  else
    err "Missing required tools on macOS: ${MISSING_BASE[*]}. Run: xcode-select --install"
    exit 1
  fi
fi

# Ensure Docker Engine is installed
if ! command -v docker >/dev/null 2>&1; then
  if [[ "$OS_KERNEL" == "Linux" ]]; then
    log "Docker not found. Installing official Docker Engine + Compose v2..."
    curl -fsSL https://get.docker.com | $SUDO sh
    if command -v systemctl >/dev/null 2>&1; then
      $SUDO systemctl enable --now docker
    elif command -v service >/dev/null 2>&1; then
      $SUDO service docker start || true
    fi
    if [[ "$(id -u)" -ne 0 ]] && getent group docker >/dev/null 2>&1; then
      $SUDO usermod -aG docker "$USER" || true
      warn "Added '${USER}' to the 'docker' group (takes effect in future shells)."
    fi
  else
    err "Docker is not installed on macOS. Install Docker Desktop first: https://www.docker.com/products/docker-desktop/"
    exit 1
  fi
fi

# Determine whether current shell needs sudo to talk to Docker daemon
DOCKER_PREFIX=""
if ! docker info >/dev/null 2>&1; then
  if [[ "$OS_KERNEL" == "Linux" ]]; then
    if command -v systemctl >/dev/null 2>&1; then
      $SUDO systemctl start docker >/dev/null 2>&1 || true
    fi
    if $SUDO docker info >/dev/null 2>&1; then
      DOCKER_PREFIX="$SUDO"
    else
      err "Docker daemon is not running and could not be started automatically."
      exit 1
    fi
  else
    err "Docker Desktop is not running. Start Docker Desktop on macOS and re-run."
    exit 1
  fi
fi

# Ensure Docker Compose v2 plugin is available
if ! $DOCKER_PREFIX docker compose version >/dev/null 2>&1; then
  if [[ "$OS_KERNEL" == "Linux" ]]; then
    log "Installing Docker Compose v2 plugin..."
    install_linux_packages docker-compose-plugin || {
      err "Failed to install docker-compose-plugin. See https://docs.docker.com/compose/install/"
      exit 1
    }
  else
    err "Docker Compose v2 ('docker compose') is required."
    exit 1
  fi
fi

ok "Environment ready: $(git --version | head -n1), $($DOCKER_PREFIX docker --version), $($DOCKER_PREFIX docker compose version)"

# ------------------------------------------------------------------------------
# 3. Resolve Target Directory (existing repo, /opt/sonara, or ~/sonara)
# ------------------------------------------------------------------------------
if [[ -z "$INSTALL_DIR" ]]; then
  if [[ -f "./docker-compose.yml" && -f "./scripts/deploy.sh" ]]; then
    INSTALL_DIR="$(pwd)"
  elif [[ -d "/opt/sonara/.git" ]]; then
    INSTALL_DIR="/opt/sonara"
  elif [[ -d "${HOME}/sonara/.git" ]]; then
    INSTALL_DIR="${HOME}/sonara"
  elif [[ "$(id -u)" -eq 0 ]]; then
    INSTALL_DIR="/opt/sonara"
  else
    INSTALL_DIR="${HOME}/sonara"
  fi
fi

if [[ -d "${INSTALL_DIR}/.git" ]]; then
  log "Found existing Sonara installation at ${INSTALL_DIR}"
  cd "$INSTALL_DIR"
  chmod +x scripts/install.sh scripts/deploy.sh scripts/update.sh scripts/backup-db.sh 2>/dev/null || true
  if [[ "$MODE" == "update" ]]; then
    exec ./scripts/update.sh "${PASS_ARGS[@]}"
  fi
  log "Syncing latest changes before running deploy..."
  git pull --ff-only >/dev/null 2>&1 || true
else
  if [[ "$MODE" == "update" ]]; then
    warn "No existing installation found at ${INSTALL_DIR}; performing fresh deploy instead."
  fi
  log "Cloning Sonara from ${REPO_URL} into ${INSTALL_DIR}..."
  mkdir -p "$(dirname "$INSTALL_DIR")"
  if ! git clone --branch "$BRANCH" --single-branch "$REPO_URL" "$INSTALL_DIR" 2>/dev/null; then
    warn "Branch '${BRANCH}' not found on remote; cloning default branch..."
    git clone "$REPO_URL" "$INSTALL_DIR"
  fi
  cd "$INSTALL_DIR"
fi

chmod +x scripts/install.sh scripts/deploy.sh scripts/update.sh scripts/backup-db.sh 2>/dev/null || true

# ------------------------------------------------------------------------------
# 4. Run Full Deploy Script (default port 22795)
# ------------------------------------------------------------------------------
exec ./scripts/deploy.sh "${PASS_ARGS[@]}"
