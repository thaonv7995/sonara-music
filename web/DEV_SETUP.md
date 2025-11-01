# 🚀 Hot Reload Development Setup

Có 2 cách để chạy với hot reload:

## Cách 1: Chạy Dev Server Trực Tiếp (Khuyến nghị - Nhanh nhất) ⚡

### Yêu cầu:
- Node.js đã cài đặt
- Docker compose đang chạy (API, DB, Worker)

### Cách chạy:

```bash
cd web
npm install  # Chỉ cần chạy lần đầu
npm run dev
```

Hoặc dùng script:
```bash
./web/dev-start.sh
```

**Web sẽ chạy tại:** http://localhost:5174

✅ **Ưu điểm:**
- Nhanh nhất
- Hot reload tự động
- Không cần rebuild Docker
- Dễ debug

❌ **Nhược điểm:**
- Cần Node.js cài đặt

---

## Cách 2: Dev Server trong Docker 🐳

### Cách chạy:

```bash
# Build dev container (chỉ cần lần đầu)
docker-compose build web-dev --profile dev

# Start dev server
docker-compose up web-dev --profile dev
```

**Web sẽ chạy tại:** http://localhost:5174

### Dừng dev server:
```bash
docker-compose stop web-dev
```

✅ **Ưu điểm:**
- Không cần Node.js local
- Tất cả trong Docker
- Hot reload tự động

❌ **Nhược điểm:**
- Hơi chậm hơn cách 1
- Cần rebuild image khi thay đổi dependencies

---

## 💡 Khuyến nghị

**Khi phát triển:** Dùng **Cách 1** (npm run dev) - nhanh và tiện nhất

**Khi deploy:** Dùng build production (docker-compose build web)

---

## 🔄 So sánh

| Tính năng | Cách 1 (npm run dev) | Cách 2 (Docker) |
|-----------|---------------------|----------------|
| Tốc độ | ⚡⚡⚡ Rất nhanh | ⚡⚡ Nhanh |
| Hot reload | ✅ Có | ✅ Có |
| Cần Node.js | ✅ Cần | ❌ Không |
| Setup | ✅ Đơn giản | ⚡ Trung bình |
| Debug | ✅ Dễ | ⚡ Trung bình |

