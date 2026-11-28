#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

mkdir -p backups
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT_FILE="backups/sonara-db-${STAMP}.sql.gz"

echo "[Sonara] Backing up PostgreSQL database to ${OUT_FILE}..."
docker compose --profile core exec -T postgres \
  pg_dump -U "${POSTGRES_USER:-music}" -d "${POSTGRES_DB:-personal_music_v2}" \
  | gzip -9 > "$OUT_FILE"

echo "[Sonara] Backup saved ($(du -h "$OUT_FILE" | cut -f1)): ${OUT_FILE}"
