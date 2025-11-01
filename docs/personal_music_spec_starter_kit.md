# Personal Music – Spec & Starter Kit

> Scope: **personal-only** music collection/streaming (no multi-user auth, no admin portal). One Web app + one Mobile app + a lightweight Backend. Files stored in **MinIO**; metadata in **MariaDB**; streaming via **HLS** like Spotify’s UX.

---

## 1) Product & Scope

### 1.1 Goals
- Collect music **automatically** (RSS/CC catalogs) or **manually** (file upload, paste link to supported sources).
- Normalize metadata (artist, genre, year) – if missing → `Unknown`.
- Transcode to HLS (64/128/256 kbps) for smooth seek/continue.
- Personal library features: search, albums, artists, quick playlists (favorites, recently added), play queue.

### 1.2 Out of scope (for now)
- Accounts, auth, permissions, admin dashboard, collaborative playlists.

---

## 2) Architecture (Personal Edition)

```
[Web]      [Mobile]
   \         /
    \       /
     [Lightweight API]
            |
   -----------------------
   |         |          |
[MariaDB]  [Redis]*  [Worker]
   |                    |
 [MinIO] <--------------|
        (master+HLS)

Nginx (HLS origin) → (optional) CDN → Web/Mobile
```
*Redis optional (cache + background queue). For minimal setup, worker can be triggered by API without a queue.

### 2.1 Components
- **API (REST)**: Tracks/Albums/Artists/Genres CRUD-lite, Search, Stream URL, Ingestion jobs.
- **Worker**: ffprobe → metadata → ffmpeg transcode → HLS → MinIO → DB update.
- **Storage**: MinIO buckets/keys (see §5).
- **DB**: MariaDB tables (see §3) – simplified (no `users`, `likes`, `history` optional).
- **Origin**: Nginx serves HLS (.m3u8/.ts) from MinIO via proxy; signed URLs optional.

---

## 3) Data Model (ERD & DDL)

### 3.1 Entities (personal)
- `artists(id, name, alt_names, country, created_at, updated_at)`
- `genres(id, name, created_at, updated_at)`
- `albums(id, title, release_year, cover_key, created_at, updated_at)`
- `tracks(id, title, album_id, primary_artist_id, release_year, duration_sec, status, source_type, source_ref, master_key, hls_master_key, bitrate_default, created_at, updated_at)`
- `track_artists(track_id, artist_id, role)`
- `track_genres(track_id, genre_id)`
- (Optional convenience) `quick_playlists(id, type, title, created_at)` and `quick_playlist_items(quick_playlist_id, track_id, position)` for Favorites/Recent.
- `ingestion_jobs(id, type, payload_json, status, err_msg, created_at, updated_at, started_at, finished_at)`

### 3.2 DDL (MariaDB)
```sql
CREATE TABLE artists (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(255) NOT NULL,
  alt_names JSON NULL,
  country VARCHAR(64) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE genres (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(128) NOT NULL UNIQUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE albums (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  title VARCHAR(255) NOT NULL,
  release_year SMALLINT NULL,
  cover_key VARCHAR(512) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE tracks (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  title VARCHAR(255) NOT NULL,
  album_id BIGINT NULL,
  primary_artist_id BIGINT NULL,
  release_year SMALLINT NULL,
  duration_sec INT NULL,
  status ENUM('pending','ready','blocked') DEFAULT 'pending',
  source_type ENUM('upload','rss','catalog','embed') NOT NULL,
  source_ref VARCHAR(512) NULL,
  master_key VARCHAR(512) NULL,
  hls_master_key VARCHAR(512) NULL,
  bitrate_default SMALLINT DEFAULT 128,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (album_id) REFERENCES albums(id),
  FOREIGN KEY (primary_artist_id) REFERENCES artists(id)
);

CREATE TABLE track_artists (
  track_id BIGINT NOT NULL,
  artist_id BIGINT NOT NULL,
  role VARCHAR(64) DEFAULT 'primary',
  PRIMARY KEY (track_id, artist_id, role),
  FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE,
  FOREIGN KEY (artist_id) REFERENCES artists(id)
);

CREATE TABLE track_genres (
  track_id BIGINT NOT NULL,
  genre_id BIGINT NOT NULL,
  PRIMARY KEY (track_id, genre_id),
  FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE,
  FOREIGN KEY (genre_id) REFERENCES genres(id)
);

CREATE TABLE ingestion_jobs (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  type ENUM('upload','rss_import','catalog_import','embed_only') NOT NULL,
  payload_json JSON NOT NULL,
  status ENUM('queued','processing','done','failed') DEFAULT 'queued',
  err_msg TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  started_at TIMESTAMP NULL,
  finished_at TIMESTAMP NULL
);
```
**Unknown policy**: if artist/genre/year missing, create/use artist "Unknown Artist", genre "Unknown", and keep `release_year` NULL.

---

## 4) API (REST, personal)

**Base**: `/api/v1`

### 4.1 Tracks
- `GET /tracks?query=&genre=&artist=&year=&limit=&page=`
- `GET /tracks/:id`
- `POST /tracks` → create track shell (title?)
- `POST /tracks/:id/upload` → multipart upload or S3-compatible pre-signed URL; server enqueues ingestion job
- `POST /ingest/upload` → (simple path) directly upload file (dev only)
- `POST /ingest/link` → body `{ url, note, license:"personal" }` (for **metadata-only** or permitted catalogs)
- `GET /tracks/:id/stream` → returns `{type:'hls', url:'/media/audio/hls/{trackId}/index.m3u8'}`

### 4.2 Catalog helpers
- `GET /artists?query=` / `GET /albums?query=` / `GET /genres`
- `POST /tracks/:id/metadata` → set artist/album/genre/year (manual fix)

**Response sample**
```json
{
  "id": 42,
  "title": "My Song",
  "artists": [{"id":1,"name":"Unknown Artist"}],
  "album": {"id":7,"title":"Unknown Album","coverUrl":null},
  "genres": [{"id":1,"name":"Unknown"}],
  "releaseYear": null,
  "durationSec": 215,
  "status":"ready",
  "playback":{"type":"hls","url":"/media/audio/hls/42/index.m3u8"}
}
```

---

## 5) MinIO Layout

**Bucket**: `music-media` (personal)
```
audio/master/{trackId}/{uuid}.flac|wav|mp3
audio/hls/{trackId}/index.m3u8
audio/hls/{trackId}/v064/seg_00001.ts
audio/hls/{trackId}/v128/seg_00001.ts
audio/hls/{trackId}/v256/seg_00001.ts
cover/{albumId}/cover.jpg
waveform/{trackId}/waveform.json
```

---

## 6) Ingestion & Transcoding Flow (personal)

1) API receives upload/link → creates `tracks` (status `pending`) + `ingestion_jobs`.
2) Worker pulls job:
   - If **file upload**: put master → `audio/master/{trackId}/...`.
   - If **link**: fetch if legally permitted; otherwise metadata-only (`source_type='embed'`) and **no local copy**.
   - Run **ffprobe** → duration, tags. If missing tags → map to `Unknown`.
   - **ffmpeg** transcode: AAC/Opus 44.1kHz, segments 6s @ 64/128/256 kbps → write HLS into MinIO.
   - Generate `index.m3u8` (variant/master) and optional waveform preview JSON.
   - Update `tracks.status='ready'`, set `hls_master_key`.

**ffmpeg example**
```bash
ffmpeg -i input.flac -filter:a loudnorm \
  -map 0:a -vn -ac 2 -ar 44100 \
  -b:a 64k  -hls_time 6 -hls_segment_type mpegts -hls_playlist_type vod \
  -hls_segment_filename v064/seg_%05d.ts v064/index.m3u8
# repeat for 128k / 256k then write a master m3u8 referencing all variants
```

---

## 7) Nginx Origin (dev) – simple

```nginx
worker_processes auto;
events { worker_connections 1024; }
http {
  sendfile on;
  server {
    listen 80;
    server_name _;

    # Proxy API
    location /api/ {
      proxy_pass http://api:8080/;
    }

    # Serve MinIO media via proxy (no auth for personal LAN)
    location /media/ {
      proxy_buffering on;
      proxy_pass http://minio:9000/music-media/;
    }

    # Static web build (optional)
    location / {
      root /usr/share/nginx/html;
      try_files $uri /index.html;
    }
  }
}
```

> For home/LAN only. For public exposure, add TLS and signed URLs.

---

## 8) Docker Compose (dev, minimal)

```yaml
version: "3.9"
services:
  mariadb:
    image: mariadb:10.6
    environment:
      MYSQL_ROOT_PASSWORD: root
      MYSQL_DATABASE: music
      MYSQL_USER: app
      MYSQL_PASSWORD: app
    volumes:
      - db_data:/var/lib/mysql
    ports: ["3306:3306"]

  minio:
    image: minio/minio:latest
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: minio
      MINIO_ROOT_PASSWORD: minio123
    volumes:
      - minio_data:/data
    ports: ["39000:9000","39001:9001"]

  api:
    build: ./services/api
    environment:
      DB_HOST: mariadb
      DB_USER: app
      DB_PASSWORD: app
      DB_NAME: music
      MINIO_ENDPOINT: http://minio:9000
      MINIO_ACCESS_KEY: minio
      MINIO_SECRET_KEY: minio123
      BUCKET_NAME: music-media
    depends_on: [mariadb, minio]
    ports: ["31880:8080"]

  worker:
    build: ./services/worker
    environment:
      MINIO_ENDPOINT: http://minio:9000
      MINIO_ACCESS_KEY: minio
      MINIO_SECRET_KEY: minio123
      BUCKET_NAME: music-media
      DB_HOST: mariadb
      DB_USER: app
      DB_PASSWORD: app
      DB_NAME: music
    depends_on: [mariadb, minio]

  nginx:
    image: nginx:alpine
    volumes:
      - ./deploy/nginx.conf:/etc/nginx/nginx.conf:ro
      - ./web/build:/usr/share/nginx/html:ro
    depends_on: [api]
    ports: ["31881:80"]

volumes:
  db_data:
  minio_data:
```

**.env (suggested)**
```
DB_HOST=mariadb
DB_NAME=music
DB_USER=app
DB_PASSWORD=app
MINIO_ENDPOINT=http://minio:9000
MINIO_ACCESS_KEY=minio
MINIO_SECRET_KEY=minio123
BUCKET_NAME=music-media
```

---

## 9) API Implementation Sketch (NestJS example)

```ts
// POST /api/v1/ingest/upload (multipart)
@Post('ingest/upload')
@UseInterceptors(FileInterceptor('file'))
async upload(@UploadedFile() file: Express.Multer.File) {
  const trackId = await this.tracksService.createShell(file.originalname);
  await this.minio.putObject(`${trackId}`, file.buffer, `audio/master/${trackId}/${uuidv4()}.flac`);
  await this.jobs.enqueue({ type: 'upload', trackId });
  return { trackId };
}

// GET /api/v1/tracks/:id/stream
@Get('tracks/:id/stream')
async stream(@Param('id') id: number) {
  const t = await this.tracksService.findOne(id);
  if (t.status !== 'ready') return { status: t.status };
  return { type: 'hls', url: `/media/${t.hls_master_key}` };
}
```

---

## 10) Web & Mobile Playback

- **Web**: React + `hls.js` → pass `/media/audio/hls/{trackId}/index.m3u8` to player. Add mini-player, queue, next/prev, repeat/shuffle.
- **Mobile**: React Native `react-native-video` (iOS uses AVPlayer, Android uses ExoPlayer). Background audio + lockscreen controls via `react-native-track-player`.

**Web Player pseudo**
```js
import Hls from 'hls.js';
const audio = document.getElementById('audio');
if (Hls.isSupported()) {
  const hls = new Hls();
  hls.loadSource('/media/audio/hls/42/index.m3u8');
  hls.attachMedia(audio);
}
```

---

## 11) Search & Organization (simple)

- DB indexes on `tracks.title`, `artists.name`, `genres.name`, `albums.title`, `release_year`.
- Text normalization (remove Vietnamese diacritics) for a `search_normalized` field to speed up LIKE queries.
- Prebuilt views: `recently_added`, `by_genre`, `by_artist`, `by_year`.

---

## 12) Home-Lab Deployment Notes

- Run Compose on Ubuntu home server; expose Nginx `:80` on LAN.
- If exposing to Internet: put a reverse proxy (Nginx/Traefik) + TLS; consider **signed URLs** or IP allowlist.
- Backups: `mysqldump` nightly; MinIO `mc mirror` to another disk.

---

## 13) Legal & Source Links (Personal)

- For personal, keep originals you **own** or content licensed for download (CC/Public Domain/your own rips).
- For YouTube and similar: using **embedding** or saving **metadata only** stays within ToS; avoid downloading unless you have explicit rights.

---

## 14) Future Upgrades

- Lyrics (LRC), gapless playback, crossfade.
- Meilisearch for fuzzy search.
- Smart playlists (auto rules), play history & stats.
- Optional multi-user auth + admin portal.

---

## 15) Quick Checklist to Go Live (Personal)

- [ ] `docker compose up -d` for MariaDB/MinIO/API/Worker/Nginx
- [ ] Run DDL to create tables
- [ ] Create bucket `music-media` in MinIO
- [ ] Test `POST /ingest/upload` with 1 file → verify HLS in MinIO
- [ ] Web player loads `/media/audio/hls/{trackId}/index.m3u8`
- [ ] Create minimal mobile app with RN and test playback over LAN

---

### Appendix A – Minimal Master/Variant M3U8
```m3u8
#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=80000,CODECS="mp4a.40.2"
v064/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=160000,CODECS="mp4a.40.2"
v128/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=320000,CODECS="mp4a.40.2"
v256/index.m3u8
```

### Appendix B – Simple Transcode Script (bash)
```bash
#!/usr/bin/env bash
set -euo pipefail
IN="$1"; OUT_DIR="$2"; mkdir -p "$OUT_DIR"/{v064,v128,v256}
ffmpeg -y -i "$IN" -ac 2 -ar 44100 \
  -b:a 64k  -hls_time 6 -hls_playlist_type vod -hls_segment_filename "$OUT_DIR"/v064/seg_%05d.ts "$OUT_DIR"/v064/index.m3u8
ffmpeg -y -i "$IN" -ac 2 -ar 44100 \
  -b:a 128k -hls_time 6 -hls_playlist_type vod -hls_segment_filename "$OUT_DIR"/v128/seg_%05d.ts "$OUT_DIR"/v128/index.m3u8
ffmpeg -y -i "$IN" -ac 2 -ar 44100 \
  -b:a 256k -hls_time 6 -hls_playlist_type vod -hls_segment_filename "$OUT_DIR"/v256/seg_%05d.ts "$OUT_DIR"/v256/index.m3u8
cat > "$OUT_DIR"/index.m3u8 <<EOF
#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=80000,CODECS="mp4a.40.2"
v064/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=160000,CODECS="mp4a.40.2"
v128/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=320000,CODECS="mp4a.40.2"
v256/index.m3u8
EOF
```
