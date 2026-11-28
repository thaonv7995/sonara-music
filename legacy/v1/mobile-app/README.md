# Personal Music Mobile (clean scaffold)

Dự án Flutter sạch để di trú từ `mobile/` hiện tại. Xem `../docs/mobile_migration_checklist.md` để theo dõi checklist.

## Yêu cầu
- Flutter 3.24.x, Dart 3.5.x
- iOS 13+, Android targetSdk 34

## Bắt đầu
```bash
flutter pub get
flutter run
```

## Cấu trúc
- `lib/app.dart`: Khởi tạo MaterialApp, theme
- `lib/main.dart`: entrypoint
- `lib/core/`: hạ tầng chung (sẽ thêm dần)
- `lib/features/`: nhóm tính năng (feed, player, settings, playlists…)

## Ghi chú migrate
- Cập nhật gói audio (`just_audio`, `audio_service`, `just_audio_background`) khi di trú playback
- Đồng nhất theme và layout theo thiết kế mới
- Thiết lập biến cấu hình `API_BASE`
