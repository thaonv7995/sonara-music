# Sonara — Personal Music Streaming Platform

**Sonara** là hệ thống nghe nhạc tự lưu trữ (self-hosted) hiện đại dành cho thư viện âm nhạc cá nhân: tải tệp nhạc Hi-Res hoặc lưu nhanh từ **YouTube, YouTube Music, SoundCloud, Bandcamp**, tự động chuyển đổi sang **Apple CMAF HLS / ALAC Lossless**, hỗ trợ lời bài hát đồng bộ và phát nhạc mượt trên **Web**, **Pure Native iOS 18+ (Swift 6 + CarPlay)** và **Browser Extension**.

- **Repository:** https://github.com/thaonv7995/sonara-music.git
- **Cổng mặc định (Edge Gateway):** `22795`

---

## Triển khai trên Server chỉ với 1 lệnh `curl`

Script [install.sh](scripts/install.sh) tự động làm trọn gói trên server mới (Ubuntu, Debian, CentOS, Rocky, AlmaLinux, Fedora, Alpine, Arch, macOS):
1. Kiểm tra hệ điều hành (OS/Arch), RAM và dung lượng ổ đĩa.
2. Tự động kiểm tra và cài đặt các công cụ còn thiếu (`git`, `curl`, `openssl`, **Docker Engine** & **Docker Compose v2**), bật dịch vụ Docker.
3. Clone mã nguồn từ GitHub vào `/opt/sonara` (hoặc `~/sonara`), sinh khóa bảo mật ngẫu nhiên chuẩn production và tự khởi tạo tài khoản quản trị cá nhân **`admin@sonara.com`** kèm mật khẩu mạnh ngẫu nhiên trong `.env` (tắt hoàn toàn đăng ký công khai `ALLOW_REGISTRATION=false`).
4. Tự nhận diện IP server, mở firewall cổng **`22795`** (UFW / firewalld nếu đang bật), build & khởi chạy toàn bộ cụm dịch vụ, kiểm tra `/healthz` và in thông tin đăng nhập lần đầu.

### 1. Deploy mới (chạy mặc định trên port `22795`)
```bash
curl -fsSL https://raw.githubusercontent.com/thaonv7995/sonara-music/main/scripts/install.sh | bash
```
> **Tài khoản đăng nhập lần đầu:** Khi deploy lần đầu, hệ thống tự tạo tài khoản **`admin@sonara.com`** với mật khẩu ngẫu nhiên (hiển thị ngay cuối màn hình cài đặt và lưu trong `.env`). Sau khi đăng nhập trên Web hoặc iOS, bạn có thể đổi mật khẩu mới trực tiếp tại **Cài đặt → Đổi mật khẩu**.

**Tùy chọn khi chạy sau Nginx / Cloudflare Tunnel hoặc dùng Domain trực tiếp:**
```bash
# Chạy sau Nginx / Cloudflare Tunnel (app vẫn lắng nghe ở port 22795)
curl -fsSL https://raw.githubusercontent.com/thaonv7995/sonara-music/main/scripts/install.sh | bash -s -- --url https://music.yourdomain.com --port 22795

# Hoặc chạy trực tiếp trên VPS với tên miền riêng (Caddy tự cấp SSL HTTPS cổng 80/443)
curl -fsSL https://raw.githubusercontent.com/thaonv7995/sonara-music/main/scripts/install.sh | bash -s -- --domain music.yourdomain.com
```

### 2. Cập nhật phiên bản mới trên Server (1 lệnh `curl` duy nhất)
Chạy từ bất kỳ thư mục nào trên server — tự tìm thư mục cài đặt, `git pull`, build lại container thay đổi, đồng bộ schema PostgreSQL 17 an toàn (không mất dữ liệu), kiểm tra `/healthz` và dọn image Docker cũ:

```bash
curl -fsSL https://raw.githubusercontent.com/thaonv7995/sonara-music/main/scripts/install.sh | bash -s -- --update
```
*(Nếu đang ở sẵn trong thư mục dự án trên server, bạn cũng có thể chạy nhanh `./scripts/update.sh`.)*

---

## Tính năng nổi bật

- **Phát nhạc chất lượng cao:** Single-pass FFmpeg 7 tạo luồng Apple CMAF fMP4 đa mức (`64k HE-AAC`, `160k Opus`, `256k AAC`, `ALAC Lossless`), chuẩn hoá âm lượng tự động và bảo vệ link phát bằng chữ ký HMAC nhúng đường dẫn.
- **Tải nhạc & Lưu liên kết thông minh:** Kéo-thả tệp `.flac / .wav / .mp3 / .m4a` chống trùng bằng SHA-256 tức thì, hoặc bấm 1 icon ngay trên thanh hành động YouTube / SoundCloud để lưu bài lẻ & trọn bộ Playlist.
- **5 Chủ đề giao diện đồng bộ:** *Đêm sâu*, *Spotify Xanh*, *Xanh Đêm*, *Đĩa Than Ấm* và *Ánh Sáng* đồng bộ trên cả Web, Native iOS và Extension.
- **Pure Native iOS 18+ & CarPlay:** `AVQueuePlayer` phát nền / tắt màn hình, điều khiển Màn hình khoá / Dynamic Island / AirPods, tải nhạc ngoại tuyến, sóng nhạc động trên Mini-Player, lời bài hát đồng bộ và tiếp nối nghe nhạc Web ↔ iPhone.
- **An toàn cổng cho VPS dùng chung:** Các cổng nội bộ (`postgres: 22791`, `valkey: 22792`, `s3: 22793`, `s3-console: 22794`) chỉ bind `127.0.0.1` — không đụng cổng dịch vụ khác và không lộ ra Internet. Chỉ duy nhất cổng Edge **`22795`** phục vụ trọn gói Web, API, SSE, HLS và Presigned Upload.

---

## Quản trị nhanh trên Server

```bash
cd /opt/sonara   # hoặc ~/sonara nếu cài bằng non-root user

make status      # Xem trạng thái tất cả container
make logs        # Xem log realtime (api, worker-media, audio-ai, caddy)
make backup-db   # Sao lưu PostgreSQL nén .sql.gz vào backups/
make update      # Cập nhật bản mới
make restart     # Khởi động lại dịch vụ
make stop        # Tạm dừng hệ thống
```

> **Profile AI mở rộng (tuỳ chọn):** Thêm `--profile ai` để bật thêm Meilisearch & Whisper (`... | bash -s -- --profile ai`).

---

## Cài đặt Client (Web, Extension & Native iOS)

### 1. Web App & Tài liệu API
- **Web App:** `http://<IP-SERVER>:22795` (hoặc tên miền HTTPS của bạn)
- **OpenAPI 3.1 Docs:** `http://<IP-SERVER>:22795/docs`

### 2. Tiện ích trình duyệt (Chrome / Arc / Brave / Edge)
```bash
pnpm install && pnpm --filter @music/extension build
```
1. Mở `chrome://extensions` → bật **Developer mode**.
2. Chọn **Load unpacked** → trỏ tới thư mục `apps/extension/dist`.
3. Mở biểu tượng **Sonara** → nhập địa chỉ máy chủ (vd: `http://<IP-SERVER>:22795`) và đăng nhập.

### 3. Ứng dụng Native iOS 18+ (Swift 6 + Xcode)
1. Mở `apps/ios/PersonalMusic.xcodeproj` bằng Xcode 16+.
2. Chọn Apple Developer **Team** cho 2 target (`PersonalMusic` và `PersonalMusicShareExtension`).
3. Bấm **`Cmd + R`** để cài lên iPhone / iPad; nhập địa chỉ máy chủ Sonara ngay tại nút **Đổi địa chỉ máy chủ** trên màn hình Đăng nhập (hoặc trong tab **Cài đặt**).

---

## Kiến trúc Monorepo

```text
sonara-music/
├── apps/
│   ├── web/              # React 19 + Vite 6 + Tailwind v4 + Zustand + WebAudio EQ & Live FFT Wave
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
└── scripts/              # install.sh (curl 1-liner), deploy.sh, update.sh, backup-db.sh
```

---

## Phát triển cục bộ (Local Development)

```bash
git clone https://github.com/thaonv7995/sonara-music.git
cd sonara-music
pnpm install
pnpm lint:fix && pnpm build && pnpm typecheck && pnpm test

# Kiểm tra Swift 6 package
cd apps/ios && swift run PersonalMusicKitSelfCheck
```
