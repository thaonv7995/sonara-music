# Personal Music Platform — Version 2

Self-hosted Hi-Res & AI Audio Streaming Platform with a **Pure Native iOS 18 App (Swift 6 + SwiftUI)**, **Studio Web Client (React 19 + Web Audio Dual-Deck)**, **Apple CMAF HLS / ALAC Lossless Pipeline**, and **Warm Python Audio DSP & `pgvector` Track Radio**.

---

## Architecture & Monorepo Layout

```text
music-stream/
├── apps/
│   ├── ios/                  # Pure Native iOS 18+ (Swift 6, SwiftUI MeshGradient, AVQueuePlayer, AVAssetDownloadURLSession, CarPlay, Share Ext)
│   ├── web/                  # Studio Web v2 (React 19, Vite 6, Tailwind v4, Zustand, 5-band Parametric EQ & Dual-Deck Crossfade)
│   └── extension/            # Universal Manifest V3 Clipper (YouTube, YT Music, SoundCloud, Bandcamp)
├── services/
│   ├── api/                  # Core API v2 (Hono + Zod OpenAPI 3.1 + Drizzle ORM + Valkey BullMQ + S3 Presigned + SSE Realtime Hub)
│   ├── worker-media/         # Stage 1 Fast Media Worker (FFmpeg 7 Single-Pass Apple CMAF fMP4: HE-AAC 64k, AAC 256k, Opus 160k, ALAC Lossless + yt-dlp)
│   └── audio-ai/             # Stage 2 Warm Audio AI Engine (Python 3.12 uv + Pedalboard C++ + Librosa Numba JIT + 512-dim pgvector + LRCLIB/Whisper)
├── packages/
│   ├── audio-core/           # Shared Vietnamese search normalizer, Camelot harmonic wheel, LRC binary-search parser, HMAC media signing
│   ├── contracts/            # Single Source of Truth Zod + exported OpenAPI 3.1 (`openapi.yaml` for Xcode swift-openapi-generator)
│   └── db/                   # PostgreSQL 17 + pgvector HNSW schema, Drizzle migrations & Zero-Data-Loss MariaDB v1 -> v2 migrator
├── infra/
│   └── caddy/                # Caddy 2 HTTP/3 QUIC Edge Gateway + HMAC Signed Media Cache
└── legacy/v1/                # Archived Version 1 codebase & SQL reference
```

---

## Quick Start

### 1. Local Development & Verification
```bash
pnpm install
pnpm build
pnpm typecheck
pnpm test
pnpm openapi:generate

# Verify Pure Native iOS Swift 6 Package
cd apps/ios && swift test
```

### 2. Run Full Self-Hosted Stack (Docker Compose v2)
```bash
cp .env.example .env

# Lightweight Core Profile (PostgreSQL 17 pgvector, Valkey 8, S3, API, Media Worker, Audio AI, Web, Caddy HTTP/3)
docker compose --profile core up -d --build

# Full AI Profile (+ Meilisearch & optional Faster-Whisper transcription)
ENABLE_WHISPER=true docker compose --profile ai up -d --build
```

- **Studio Web UI:** `http://localhost:8088`
- **Interactive OpenAPI 3.1 Docs (Scalar):** `http://localhost:8088/docs`
- **OpenAPI Spec:** `http://localhost:8088/openapi.json` (exported to `packages/contracts/openapi.yaml`)

### 3. Migrate Existing Data from MariaDB v1
```bash
V1_MYSQL_URL="mysql://app:app@localhost:13307/music" \
DATABASE_URL="postgresql://music:music_secret@localhost:5432/personal_music_v2" \
pnpm db:migrate-v1
```
