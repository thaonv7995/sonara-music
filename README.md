# Personal Music

Self-hosted Personal Music ingestion and streaming stack inspired by the spec in `docs/personal_music_spec_starter_kit.md`. The project is organised into a lightweight backend API, a background worker for ingestion/transcoding, a React web client, and a Flutter mobile app for LAN playback.

## Components

- **API (`services/api`)** – Express + MariaDB + MinIO integration. Provides CRUD-lite endpoints for tracks, ingestion, metadata management, and exposes HLS playback URLs.
- **Worker (`services/worker`)** – Node worker that watches the ingestion queue, downloads masters from MinIO, runs `ffmpeg` to create HLS renditions, pushes them back to MinIO, and updates metadata/duration in MariaDB.
- **Web (`web`)** – Vite + React application with search, quick playlists (recent/favorites), queue management, and an HLS-enabled audio player using `hls.js`.
- **Mobile (`mobile`)** – Flutter client for LAN playback with a minimal queue, using `just_audio` for HLS streaming and background playback helpers.
- **Infrastructure** – `docker-compose.yml` orchestrates MariaDB, MinIO, API, Worker, and the Nginx-based web origin. Nginx proxies `/api` to the API container and `/media` to MinIO.

## Getting Started

### 1. Prerequisites

- Docker + Docker Compose
- `ffmpeg` available locally if you plan to run the worker outside Docker
- (Optional) Node.js 18+ if you want to run the services without containers

### 2. Environment Variables

Copy `.env.example` to `.env` (or configure variables via Docker Compose environment settings):

```bash
cp .env.example .env
```

### 3. Database Schema

Apply the MariaDB schema defined in `database/schema.sql` to the `music` database:

```bash
# Inside the mariadb container after docker compose up
mysql -u root -p music < /path/to/repo/database/schema.sql
```

### 4. Run the Stack

```bash
docker compose up --build
```

Services exposed:

- Web UI: http://localhost/
- API: http://localhost/api/v1
- MinIO console: http://localhost:9001 (user `minio`, password `minio123`)
- MariaDB: localhost:3306 (`app`/`app`)

Create the MinIO bucket `music-media` via the console (or let the API/worker create it on first run).

### 5. Upload & Transcode Flow

1. POST `/api/v1/ingest/upload` with a file (`file` form field). The API stores the master object in MinIO, creates a track shell, and enqueues an ingestion job.
2. The worker picks the job, downloads the master, extracts metadata with `ffprobe`, runs three `ffmpeg` passes (64/128/256 kbps) to generate HLS playlists + segments, uploads them, and updates the track to `ready`.
3. Web/Mobile clients list the new track; playback uses `/media/audio/hls/{trackId}/index.m3u8` proxied by Nginx.

## API Highlights

Base URL: `/api/v1`

- `GET /tracks` – Filterable listing (`query`, `genre`, `artist`, `year`, pagination)
- `GET /tracks/:id` – Track detail with artists/genres/playback info
- `POST /tracks` – Create a track shell (manual metadata entry)
- `POST /tracks/:id/upload` – Multipart upload for an existing track
- `POST /ingest/upload` – One-step upload + enqueue
- `POST /ingest/link` – Register external/embedded sources (auto-detects YouTube & SoundCloud)
- `GET /tracks/source?type=embed&ref=` – Resolve an existing track by canonicalised source reference (e.g. YouTube video ID)
- `POST /tracks/:id/metadata` – Update title/album/artist/genres/year/status
- `GET /tracks/:id/stream` – Return playback data (`{ type: 'hls', url: ... }`)
- `GET /artists`, `GET /albums`, `GET /genres` – Catalog helpers

See `docs/personal_music_spec_starter_kit.md` for the full functional requirements.

## Worker Notes

- Requires `ffmpeg` in the container (`apk add ffmpeg` handled in Dockerfile)
- Downloads masters to `/tmp`, cleans up after processing
- Normalises metadata (artist/album/genres/year) by creating missing rows and falling back to `Unknown` entries when necessary
- Marks tracks as `blocked` with the error message if ingestion fails

## Frontend Features

### Web

- Search bar with pagination
- Quick playlists (recently added + favorites stored client-side)
- Queue management with `Play`/`Queue`/`Remove` actions
- Mini-player with HLS playback via `hls.js`

### Mobile

- Fetches up to 100 tracks from the API
- Simple playback queue with play/pause/next controls
- Uses Expo Audio (`expo-av`) for HLS streaming; configure `extra.mediaBase` in `app.json` for LAN builds

## Development Tips

- Run `npm install` inside each service (`services/api`, `services/worker`, `web`, `mobile`) if you prefer local development
- `services/api`: `npm run dev`
- `services/worker`: `npm run dev`
- `web`: `npm run dev`
- `mobile`: `npm run start` (Expo)

Remember to keep MinIO and MariaDB running (via Docker or locally) so that the API/worker can connect.

## Backlog Ideas

- Implement RSS/catalog ingestion flows
- Persist play history & smart playlists
- Integrate `react-native-track-player` for full background controls on mobile
- Add search normalisation indexes or switch to Meilisearch as per spec appendix
