# MIGRATION từ `mobile/` sang `mobile-app/`

Theo dõi checklist chi tiết tại: `../docs/mobile_migration_checklist.md`.

## Lộ trình ngắn gọn
1. Scaffold dự án mới (hoàn tất)
2. Cập nhật dependencies và cấu hình iOS/Android tối thiểu
3. Di trú domain: models, services (API), state (Provider)
4. Di trú playback core (`TrackPlayerService`) và background
5. Di trú UI: Home/Feed, PlayerBar, PlayerPage, Settings, Playlists
6. Offline download & cache
7. Kiểm thử và build release

## Ghi chú kỹ thuật
- Biến `API_BASE`: dùng compile-time `--dart-define` hoặc file cấu hình riêng.
- iOS: bật Background Modes (Audio), Remote events; iOS target 13+
- Android: foreground service `mediaPlayback`, targetSdk 34
