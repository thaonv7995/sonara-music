## Checklist di trú mobile app (Flutter)

Gợi ý thực hiện theo phases. Tick vào các ô khi hoàn tất.

### Phase 0 — Chuẩn bị & Kiểm kê
- [ ] Xác nhận phiên bản Flutter/Dart cài đặt (khuyến nghị Flutter 3.24.x, Dart 3.5.x)
- [ ] Kiểm tra build hiện tại của app cũ (android/ios) để baseline
- [ ] Khoá thay đổi trên nhánh chính cho tới khi hoàn tất Phase 1-2
- [ ] Rà soát API backend đang dùng và URL cấu hình `API_BASE`

### Phase 1 — Scaffold dự án mới `mobile-app`
- [ ] Tạo thư mục `mobile-app/`
- [ ] Khởi tạo dự án Flutter sạch
```bash
flutter create --org com.thaonv --project-name personal_music_mobile mobile-app
```
- [ ] Cấu trúc lại thư mục `lib/` cơ bản: `app.dart`, `main.dart`, `core/`, `features/`
- [ ] Tạo `README.md` và `MIGRATION.md` trong `mobile-app/`
- [ ] Thiết lập `pubspec.yaml` (SDK: ">=3.24.0 <4.0.0")

### Phase 2 — Cập nhật dependencies & cấu hình tối thiểu
- [ ] Cập nhật packages: `just_audio`, `audio_service`, `just_audio_background`, `provider`, `http`, `connectivity_plus`, `path_provider`, `sqflite`, `hive(_flutter)` lên bản ổn định mới nhất tương thích 3.24
- [ ] Thiết lập `flutter_launcher_icons` và icon app (nếu cần)
- [ ] iOS: đặt Deployment Target >= 13.0, cấu hình `Podfile`
- [ ] Android: cập nhật AGP, Kotlin, `compileSdk`/`targetSdk` 34

### Phase 3 — Cấu hình nền tảng (permissions, background audio)
- [ ] iOS `Info.plist`: quyền mạng, Background Modes: Audio, Remote control
- [ ] Android `AndroidManifest.xml`: Foreground service type `mediaPlayback`, quyền mạng, wakelock (nếu cần)
- [ ] Kiểm thử init `just_audio_background` và thông báo nền

### Phase 4 — Di trú domain: models + services + state
- [ ] Di trú models: `track`, `playlist`, `ingest_job`
- [ ] Di trú `ApiService` (điểm cuối `/v1/tracks`, `/v1/playlists/*`, `/v1/ingest/*`)
- [ ] Thiết kế lại `AppState` (Provider) với luồng tải: tracks, jobs, queue
- [ ] Thêm cấu hình `API_BASE` qua biến compile-time hoặc `.env`

### Phase 5 — Playback core
- [ ] Di trú `TrackPlayerService` sử dụng `just_audio` + streams
- [ ] Tích hợp `audio_service`/`just_audio_background` (media notification, controls)
- [ ] Seek, loop, queue, shuffle, progress stream

### Phase 6 — UI tính năng chính
- [ ] Trang Home/Feed: tìm kiếm, phân trang, các section (Quick picks, Favourites, Recently played, Newly added, Random)
- [ ] `TrackTile`/components: item layout, hành động play
- [ ] Thanh `PlayerBar`: tiêu đề, nghệ sĩ, slider, prev/play/next, repeat
- [ ] `PlayerPage`: ảnh bìa, info, tốc độ phát, yêu thích, tải offline, chia sẻ, up-next
- [ ] `SettingsPage`: Quick import link, upload local audio, danh sách jobs

### Phase 7 — Offline & bộ nhớ
- [ ] Di trú `OfflineManager` (đường dẫn lưu, kiểm tra file, xoá cache)
- [ ] Tải offline file trực tiếp (không HLS); xử lý trạng thái đang tải/đã tải
- [ ] Tối ưu cache với `flutter_cache_manager` hoặc giải pháp tuỳ chỉnh

### Phase 8 — Playlists (nếu dùng)
- [ ] API playlists: danh sách, chi tiết, thêm/xoá bài
- [ ] Giao diện chọn playlist (bottom sheet/modal)

### Phase 9 — Kiểm thử & Build
- [ ] Smoke test trên iOS Simulator & Android Emulator
- [ ] Build Android `release` (aab/apk) và iOS `archive`
- [ ] Thử nghiệm nền: phát nền, khoá màn hình, tai nghe, gián đoạn cuộc gọi

### Phase 10 — Polish & phát hành
- [ ] Icon, splash, theme thống nhất
- [ ] Kiểm tra quyền riêng tư & license packages
- [ ] Tài liệu hoá `README`, cập nhật `MIGRATION.md`
- [ ] Chuẩn bị metadata phát hành (nếu đưa lên store/TestFlight)

---

### Ghi chú phiên bản đề xuất
- Flutter SDK: 3.24.x (Dart 3.5.x)
- iOS Deployment Target: 13.0+
- Android: targetSdk 34
- Packages audio: dùng bản ổn định mới nhất tương thích 3.24 (tham khảo changelog khi cài)

### Lệnh tham khảo
```bash
# Tạo dự án mới
flutter create --org com.thaonv --project-name personal_music_mobile mobile-app

# Chạy app
cd mobile-app
flutter pub get
flutter run
```


