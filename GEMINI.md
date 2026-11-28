# Project Overview: Sonara — Personal Music Streaming Platform (v2)

**Sonara** (`https://github.com/thaonv7995/sonara-music.git`) is a self-hosted, high-resolution music streaming monorepo built for personal music ingestion, organization, and playback across **Web**, **Pure Native iOS 18+**, and **Browser Extension**.

## 1. Architecture & Components

- **Web App (`apps/web`, `@music/web`)**: React 19, Vite 6, Tailwind v4, Zustand, `hls.js`, WebAudio 5-band EQ, live FFT wave visualizer, and 5 synchronized themes (`obsidian`, `emerald`, `midnight`, `vinyl`, `daylight`).
- **Native iOS 18+ (`apps/ios`, `PersonalMusicKit`)**: Pure Swift 6 + SwiftUI + `AVFoundation` (`AVQueuePlayer`, `AVAssetDownloadURLSession` offline HLS downloads, Lock Screen/Dynamic Island/AirPods controls, background playback, CarPlay, and Share Extension).
- **Browser Extension (`apps/extension`, `@music/extension`)**: Manifest V3 companion for YouTube, YouTube Music, SoundCloud, and Bandcamp with minimalist icon-only native inline injection, batch playlist capture, and matching 5-theme UI.
- **Core API (`services/api`, `@music/api`)**: Hono + `@hono/zod-openapi` (OpenAPI 3.1 + Scalar `/docs`), Drizzle ORM (PostgreSQL 17 + `pgvector`), Valkey 8 BullMQ queues, S3 SigV4 presigned uploads, Path-Embedded HMAC media verification (`/internal/verify-media`), and SSE realtime events.
- **Media Worker (`services/worker-media`, `@music/worker-media`)**: BullMQ consumer running single-pass FFmpeg 7 Apple CMAF fMP4 transcoding (`aac_64`, `opus_160`, `aac_256`, `alac_lossless`) and `yt-dlp` external link ingestion.
- **Audio Analysis Worker (`services/audio-ai`)**: Python 3.12 (`uv`) worker computing EBU R128 loudness, 512-dim `pgvector` embeddings for similar-track radio, and synced lyrics lookup.
- **Shared Packages (`packages/`)**: `@music/audio-core`, `@music/contracts`, `@music/db`.
- **Edge & Storage (`infra/`)**: Caddy 2 HTTP/3 gateway (`infra/caddy/Caddyfile`, default port `22795`) serving Web SPA, API/SSE, HMAC-verified `/media/*` HLS cache, and SigV4 presigned `PUT` uploads; SeaweedFS S3-compatible object storage (`infra/s3/seaweed-s3.json`).

## 2. Deployment & Development Commands

- **1-Command Server Deploy (`curl`):** `curl -fsSL https://raw.githubusercontent.com/thaonv7995/sonara-music/main/scripts/install.sh | bash` (default port `22795`)
- **1-Command Server Update (`curl`):** `curl -fsSL https://raw.githubusercontent.com/thaonv7995/sonara-music/main/scripts/install.sh | bash -s -- --update`
- **Local Verification:** `pnpm lint:fix && pnpm build && pnpm typecheck && pnpm test`
- **iOS Package Check:** `cd apps/ios && swift run PersonalMusicKitSelfCheck`
- **Legacy v1 Archive:** Preserved on Git branch `prod`.
