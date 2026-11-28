# Lộ trình migrate mã từ `mobile/` sang `mobile-app/`

## Cấu trúc thư mục mới
```
lib/
├── main.dart                 # Entry point
├── app.dart                  # MaterialApp setup
├── core/                     # Hạ tầng chung
│   ├── constants/            # API_BASE, theme colors
│   ├── network/             # ApiService, HTTP client
│   ├── storage/             # OfflineManager, cache
│   └── audio/               # TrackPlayerService, background
├── features/                # Tính năng theo domain
│   ├── feed/                # Home page, search, filters
│   ├── player/              # PlayerPage, PlayerBar, controls
│   ├── settings/            # SettingsPage, ingest jobs
│   └── playlists/           # Playlist management
└── shared/                  # Components dùng chung
    ├── models/              # Track, Playlist, IngestionJob
    ├── widgets/             # TrackTile, common UI
    └── utils/               # Helpers, formatters
```

## Thứ tự migrate (theo dependency)

### Phase 1: Core Infrastructure
1. **Constants & Config** (`lib/core/constants/`)
   - API_BASE configuration
   - Theme colors, dimensions
   - App constants

2. **Models** (`lib/shared/models/`)
   - `track.dart` - Track model với PlaybackInfo
   - `playlist.dart` - Playlist, PlaylistItem
   - `ingest_job.dart` - IngestionJob

3. **Network Layer** (`lib/core/network/`)
   - `api_service.dart` - HTTP client, endpoints
   - Error handling, response parsing

### Phase 2: Audio Infrastructure  
4. **Audio Service** (`lib/core/audio/`)
   - `track_player_service.dart` - just_audio wrapper
   - Background audio setup
   - Progress streams, queue management

5. **Storage** (`lib/core/storage/`)
   - `offline_manager.dart` - Download, cache management
   - Local database setup (sqflite/hive)

### Phase 3: State Management
6. **App State** (`lib/core/state/`)
   - `app_state.dart` - Provider-based state
   - Track loading, search, queue management
   - Integration với audio service

### Phase 4: UI Components
7. **Shared Widgets** (`lib/shared/widgets/`)
   - `track_tile.dart` - Track list item
   - `player_controls.dart` - Play/pause/seek controls
   - Common UI components

8. **Features** (`lib/features/`)
   - `feed/` - Home page, search, filters
   - `player/` - PlayerPage, PlayerBar
   - `settings/` - SettingsPage, ingest jobs
   - `playlists/` - Playlist management

## Dependencies cần cập nhật

### Core Audio Packages
```yaml
dependencies:
  just_audio: ^0.9.41
  audio_service: ^0.18.14
  just_audio_background: ^0.0.1-beta.17  # hoặc bản stable mới
```

### State & Network
```yaml
dependencies:
  provider: ^6.1.2
  http: ^1.2.2
  connectivity_plus: ^5.0.2
```

### Storage & Cache
```yaml
dependencies:
  path_provider: ^2.1.2
  sqflite: ^2.3.2
  hive: ^2.2.3
  hive_flutter: ^1.1.0
  flutter_cache_manager: ^3.3.1
```

### UI & Utils
```yaml
dependencies:
  flutter_animate: ^4.5.0
  audio_video_progress_bar: ^2.0.1
  file_picker: ^10.2.0
  url_launcher: ^6.3.0
```

## Migration Strategy

### Bước 1: Copy & Adapt Models
- Copy models từ `mobile/lib/models/`
- Cập nhật imports, dependencies
- Test parsing JSON

### Bước 2: Setup Network Layer  
- Copy `ApiService` từ `mobile/lib/services/`
- Cập nhật error handling
- Test API calls

### Bước 3: Audio Service Migration
- Copy `TrackPlayerService` 
- Setup background audio
- Test playback, queue, progress

### Bước 4: State Management
- Copy `AppState` logic
- Integrate với audio service
- Test state updates

### Bước 5: UI Migration
- Copy widgets từ `mobile/lib/widgets/`
- Copy pages từ `mobile/lib/pages/`
- Update theme, styling
- Test navigation

## Testing Strategy
1. Unit tests cho models, services
2. Widget tests cho components
3. Integration tests cho audio playback
4. Manual testing trên device

## Notes
- Giữ nguyên API endpoints từ app cũ
- Maintain backward compatibility với backend
- Progressive migration - có thể chạy song song
- Focus vào stability trước khi thêm features mới
