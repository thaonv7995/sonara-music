# Sonara — Personal Music Streaming Platform

**Sonara** là hệ thống nghe nhạc tự lưu trữ (self-hosted) hiện đại dành cho thư viện âm nhạc cá nhân: tải tệp nhạc Hi-Res hoặc lưu nhanh từ **YouTube, YouTube Music, SoundCloud, Bandcamp**, tự động chuyển đổi sang **Apple CMAF HLS / ALAC Lossless**, hỗ trợ lời bài hát đồng bộ và phát nhạc mượt trên **Web**, **Pure Native iOS 18+ (Swift 6 + CarPlay)** và **Browser Extension**.

---

## Tính năng nổi bật

- **Phát nhạc chất lượng cao:** Single-pass FFmpeg 7 tạo luồng Apple CMAF fMP4 đa mức (`64k HE-AAC`, `160k Opus`, `256k AAC`, `ALAC Lossless`), chuẩn hoá âm lượng tự động và bảo vệ link phát bằng chữ ký HMAC nhúng đường dẫn.
- **Tải nhạc & Lưu liên kết thông minh:** Kéo-thả tệp `.flac / .wav / .mp3 / .m4a` chống trùng bằng SHA-256 tức thì, hoặc dán link / bấm 1 nút từ trình duyệt để lưu bài lẻ & trọn bộ Playlist.
- **Giao diện chuyên nghiệp với 5 chủ đề đồng bộ:** *Đêm sâu*, *Spotify Xanh*, *Xanh Đêm*, *Đĩa Than Ấm* và *Ánh Sáng* đồng bộ trên cả Web, Native iOS và Extension.
- **Pure Native iOS 18+ & CarPlay:** `AVQueuePlayer` phát nền / tắt màn hình, điều khiển Màn hình khoá / Dynamic Island / AirPods, tải nhạc ngoại tuyến (`AVAssetDownloadURLSession`), lời bài hát đồng bộ và tiếp nối nghe nhạc giữa Web ↔ iPhone.
- **Một cổng duy nhất (Single Edge Gateway):** Caddy 2 hỗ trợ tự động cấp SSL HTTPS (Let's Encrypt) + HTTP/3, phục vụ trọn gói Web App, API, SSE realtime, luồng phát HLS và presigned upload qua 1 tên miền duy nhất.

---

## Triển khai trên Server (1 lệnh duy nhất)

**Yêu cầu trên server (Ubuntu / Debian / macOS):** Đã cài `git`, `docker`, `docker compose` (v2) và `curl`.

### Cách 1: Chạy trực tiếp với tên miền riêng (Tự động HTTPS + HTTP/3)
Trỏ DNS `A Record` của tên miền (ví dụ `music.yourdomain.com`) về IP server, mở cổng `80` và `443`, sau đó chạy **đúng 1 lệnh**:

```bash
git clone -b v2 <URL_REPO_GITHUB_CUA_BAN> sonara && cd sonara && ./scripts/deploy.sh --domain music.yourdomain.com
```

### Cách 2: Chạy qua IP Server hoặc sau Cloudflare Tunnel / Nginx sẵn có
```bash
git clone -b v2 <URL_REPO_GITHUB_CUA_BAN> sonara && cd sonara && ./scripts/deploy.sh --url https://music.yourdomain.com --port 8088
```
*(Nếu chạy nội bộ / LAN không dùng domain, thay `--url` bằng `http://<IP-SERVER>:8088`.)*

> `scripts/deploy.sh` sẽ **tự động** khởi tạo `.env`, sinh chuỗi bí mật ngẫu nhiên chuẩn production (`POSTGRES_PASSWORD`, `JWT_ACCESS_SECRET`, `MEDIA_SIGNING_SECRET`), build & khởi chạy toàn bộ cụm container và kiểm tra `/healthz`.

---

## Cập nhật phiên bản mới trên Server (1 lệnh duy nhất)

Mỗi khi push code mới lên GitHub, SSH vào thư mục `sonara` trên server và chạy **đúng 1 lệnh**:

```bash
./scripts/update.sh
```

Script tự động thực hiện trọn gói:
1. `git pull --ff-only` lấy code mới nhất.
2. Build và khởi động lại duy nhất các container có thay đổi (`--remove-orphans`).
3. Đồng bộ schema PostgreSQL 17 + `pgvector` an toàn (không mất dữ liệu).
4. Kiểm tra sức khoẻ API (`/healthz`) và dọn dẹp image Docker cũ để giải phóng ổ cứng.

---

## Quản trị nhanh trên Server

```bash
make status      # Xem trạng thái tất cả container
make logs        # Xem log realtime (api, worker-media, audio-ai, caddy)
make backup-db   # Sao lưu PostgreSQL nén .sql.gz vào thư mục backups/
make restart     # Khởi động lại toàn bộ dịch vụ
make stop        # Tạm dừng hệ thống
```

> **Lưu ý AI Profile (Tuỳ chọn):** Mặc định chạy profile `core` gọn nhẹ. Nếu muốn bật thêm Meilisearch và nhận diện lời nhạc bằng Whisper, chạy `./scripts/deploy.sh --profile ai` hoặc `./scripts/update.sh --profile ai`.

---

## Cài đặt Client (Web, Extension & Native iOS)

### 1. Web App & Tài liệu API
- **Web App:** Truy cập trực tiếp tên miền/URL sau khi deploy (ví dụ `https://music.yourdomain.com` hoặc `http://localhost:8088`).
- **OpenAPI 3.1 Docs:** `<URL>/docs`

### 2. Tiện ích trình duyệt (Chrome / Arc / Brave / Edge)
```bash
pnpm install && pnpm --filter @music/extension build
```
1. Mở `chrome://extensions` → bật **Developer mode**.
2. Chọn **Load unpacked** → trỏ tới thư mục `apps/extension/dist`.
3. Mở biểu tượng **Sonara** → nhập địa chỉ máy chủ và đăng nhập để hiện nút icon tối giản ngay trên thanh hành động YouTube / SoundCloud và hỗ trợ phím tắt `⌘⇧Q` / `Ctrl+Shift+Q`.

### 3. Ứng dụng Native iOS 18+ (Swift 6 + Xcode)
1. Mở `apps/ios/PersonalMusic.xcodeproj` bằng Xcode 16+.
2. Chọn Apple Developer **Team** cho 2 target (`PersonalMusic` và `PersonalMusicShareExtension`).
3. Bấm **`Cmd + R`** để cài lên iPhone / iPad; nhập địa chỉ máy chủ Sonara ngay tại nút **Đổi địa chỉ máy chủ** ở màn hình Đăng nhập.

---

## Kiến trúc Monorepo

```text
sonara/
├── apps/
│   ├── web/              # React 19 + Vite 6 + Tailwind v4 + Zustand + WebAudio EQ
│   ├── ios/              # Pure Native iOS 18+ (Swift 6, SwiftUI, AVFoundation, CarPlay, Share Extension)
│   └── extension/        # Chrome Manifest V3 (YouTube, YT Music, SoundCloud, Bandcamp)
├── services/
│   ├── api/              # Hono + Zod OpenAPI 3.1 + Drizzle ORM + Valkey BullMQ + SSE Hub
│   ├── worker-media/     # FFmpeg 7 Single-Pass Apple CMAF HLS/ALAC + yt-dlp
│   └── audio-ai/         # Python 3.12 (uv) DSP Loudness, Audio Embeddings (pgvector) & Lyrics
├── packages/
│   ├── audio-core/       # Chuẩn hoá tìm kiếm tiếng Việt, LRC parser, Path-Embedded HMAC Signing
│   ├── contracts/        # Zod OpenAPI 3.1 Single Source of Truth
│   └── db/               # PostgreSQL 17 + pgvector HNSW schema & migrator từ v1
├── infra/
│   ├── caddy/            # Caddy 2 HTTP/3 Edge Gateway + forward_auth HMAC Media Cache
│   └── s3/               # SeaweedFS S3-compatible IAM config
└── scripts/              # deploy.sh, update.sh, backup-db.sh
```

*(Phiên bản v1 cũ vẫn được giữ nguyên vẹn trong lịch sử Git tại nhánh `prod`.)*

---

## Phát triển cục bộ (Local Development)

```bash
pnpm install
pnpm lint:fix
pnpm build
pnpm typecheck
pnpm test

# Kiểm tra Swift 6 package
cd apps/ios && swift run PersonalMusicKitSelfCheck
```
