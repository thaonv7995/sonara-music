# Yêu cầu kỹ thuật - Nâng cấp trải nghiệm người dùng

## I. Web Client

### 1. Lyrics đồng bộ (LRC)

#### Database Schema
```sql
CREATE TABLE IF NOT EXISTS lyrics (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  track_id BIGINT NOT NULL,
  content TEXT NOT NULL,
  type ENUM('plain', 'lrc', 'enhanced_lrc') NOT NULL DEFAULT 'plain',
  source VARCHAR(255) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
);

CREATE INDEX idx_lyrics_track_id ON lyrics(track_id);
```

#### API Endpoints
- `GET /api/v1/tracks/:id/lyrics` - Lấy lyrics cho track
- `POST /api/v1/tracks/:id/lyrics` - Upload/update lyrics cho track
- `DELETE /api/v1/tracks/:id/lyrics` - Xóa lyrics của track

#### LRC Format
```
[00:12.00]Lời bài hát dòng 1
[00:18.50]Lời bài hát dòng 2
```

#### Thư viện và công nghệ
- LRC Parser: Custom implementation hoặc sử dụng thư viện như `lrc-parser`
- Rendering: React component với CSS animations
- Storage: MariaDB + API caching

### 2. Gapless Playback & Crossfade

#### Yêu cầu kỹ thuật
- Sử dụng Web Audio API để xử lý crossfade
- Preload bài tiếp theo khi bài hiện tại còn 15-30 giây
- Crossfade duration: 0-12 giây (mặc định: 2 giây)
- Buffer management để giảm độ trễ giữa các bài hát

#### Thuật toán Crossfade
```javascript
// Pseudocode
function setupCrossfade(currentAudio, nextAudio, duration) {
  const audioContext = new AudioContext();
  const currentSource = audioContext.createMediaElementSource(currentAudio);
  const nextSource = audioContext.createMediaElementSource(nextAudio);
  
  const currentGain = audioContext.createGain();
  const nextGain = audioContext.createGain();
  
  currentSource.connect(currentGain);
  nextSource.connect(nextGain);
  
  currentGain.connect(audioContext.destination);
  nextGain.connect(audioContext.destination);
  
  // Fade out current track
  currentGain.gain.linearRampToValueAtTime(1, audioContext.currentTime);
  currentGain.gain.linearRampToValueAtTime(0, audioContext.currentTime + duration);
  
  // Fade in next track
  nextGain.gain.linearRampToValueAtTime(0, audioContext.currentTime);
  nextGain.gain.linearRampToValueAtTime(1, audioContext.currentTime + duration);
  
  // Start playing next track
  nextAudio.play();
}
```

#### Cấu trúc dữ liệu cho Gapless Playback
```javascript
{
  isGapless: true, // Flag cho album có gapless playback
  tracks: [
    {
      id: 1,
      title: "Track 1",
      gaplessData: {
        startSample: 0,
        endSample: 4410000 // 100 seconds @ 44.1kHz
      }
    },
    // ...
  ]
}
```

### 3. Dark/Light Mode

#### CSS Variables
```css
:root {
  /* Light theme (default) */
  --color-bg-primary: #ffffff;
  --color-bg-secondary: #f5f5f5;
  --color-text-primary: #121212;
  --color-text-secondary: #595959;
  --color-accent: #2196f3;
  --color-border: #e0e0e0;
  
  /* Common variables */
  --border-radius: 8px;
  --transition-speed: 0.3s;
}

[data-theme="dark"] {
  --color-bg-primary: #121212;
  --color-bg-secondary: #1e1e1e;
  --color-text-primary: #ffffff;
  --color-text-secondary: #b3b3b3;
  --color-accent: #90caf9;
  --color-border: #333333;
}
```

#### Theme Switching
```javascript
// Theme toggle component
function ThemeToggle() {
  const [theme, setTheme] = useState(() => {
    const savedTheme = localStorage.getItem('theme');
    return savedTheme || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  });
  
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);
  
  return (
    <button onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>
      {theme === 'light' ? '🌙' : '☀️'}
    </button>
  );
}
```

### 4. Responsive Design

#### Breakpoints
```css
/* Mobile first approach */
/* Base styles for mobile */

/* Tablet (768px and up) */
@media (min-width: 768px) {
  /* Tablet styles */
}

/* Desktop (1024px and up) */
@media (min-width: 1024px) {
  /* Desktop styles */
}

/* Large Desktop (1440px and up) */
@media (min-width: 1440px) {
  /* Large desktop styles */
}
```

#### Grid Layout
```css
.tracks-container {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 16px;
}

@media (max-width: 767px) {
  .tracks-container {
    grid-template-columns: 1fr;
  }
}
```

### 5. Audio Visualizer

#### Canvas-based Visualizer
```javascript
function setupVisualizer(audioElement) {
  const audioContext = new AudioContext();
  const analyser = audioContext.createAnalyser();
  const source = audioContext.createMediaElementSource(audioElement);
  
  source.connect(analyser);
  analyser.connect(audioContext.destination);
  
  analyser.fftSize = 256;
  const bufferLength = analyser.frequencyBinCount;
  const dataArray = new Uint8Array(bufferLength);
  
  const canvas = document.getElementById('visualizer');
  const canvasCtx = canvas.getContext('2d');
  
  function draw() {
    requestAnimationFrame(draw);
    
    analyser.getByteFrequencyData(dataArray);
    
    canvasCtx.fillStyle = 'rgb(0, 0, 0)';
    canvasCtx.fillRect(0, 0, canvas.width, canvas.height);
    
    const barWidth = (canvas.width / bufferLength) * 2.5;
    let x = 0;
    
    for(let i = 0; i < bufferLength; i++) {
      const barHeight = dataArray[i] / 2;
      
      canvasCtx.fillStyle = `rgb(${dataArray[i]}, 50, 50)`;
      canvasCtx.fillRect(x, canvas.height - barHeight, barWidth, barHeight);
      
      x += barWidth + 1;
    }
  }
  
  draw();
}
```

## II. Mobile Client

### 1. React Native Track Player

#### Cấu hình
```javascript
import TrackPlayer, { Capability } from 'react-native-track-player';

async function setupPlayer() {
  await TrackPlayer.setupPlayer({
    waitForBuffer: true,
    maxCacheSize: 1024 * 10, // 10MB
  });
  
  await TrackPlayer.updateOptions({
    capabilities: [
      Capability.Play,
      Capability.Pause,
      Capability.SkipToNext,
      Capability.SkipToPrevious,
      Capability.SeekTo,
    ],
    compactCapabilities: [
      Capability.Play,
      Capability.Pause,
      Capability.SkipToNext,
    ],
    notificationCapabilities: [
      Capability.Play,
      Capability.Pause,
      Capability.SkipToNext,
      Capability.SkipToPrevious,
    ],
    androidStopForegroundOnPause: false,
  });
}
```

#### Track Format
```javascript
{
  id: '1',
  url: 'https://example.com/track.mp3',
  title: 'Track Title',
  artist: 'Artist Name',
  album: 'Album Name',
  artwork: 'https://example.com/artwork.jpg',
  duration: 180, // seconds
}
```

### 2. Offline Mode

#### Local Storage Schema
```dart
// Hive box structure
class OfflineTrack {
  final int id;
  final String title;
  final String artist;
  final String album;
  final String localFilePath;
  final int durationSec;
  final DateTime downloadedAt;
  
  OfflineTrack({
    required this.id,
    required this.title,
    required this.artist,
    required this.album,
    required this.localFilePath,
    required this.durationSec,
    required this.downloadedAt,
  });
  
  // Hive type adapters...
}
```

#### Download Manager
```dart
class DownloadManager {
  final Queue<DownloadTask> _queue = Queue();
  bool _isProcessing = false;
  
  Future<void> enqueueDownload(Track track) async {
    final task = DownloadTask(track: track);
    _queue.add(task);
    
    if (!_isProcessing) {
      _processQueue();
    }
  }
  
  Future<void> _processQueue() async {
    if (_queue.isEmpty) {
      _isProcessing = false;
      return;
    }
    
    _isProcessing = true;
    final task = _queue.removeFirst();
    
    try {
      await _downloadTrack(task.track);
    } catch (e) {
      // Handle error
    }
    
    _processQueue();
  }
  
  Future<void> _downloadTrack(Track track) async {
    // Download implementation
  }
}
```

### 3. UI/UX và Animations

#### Hero Animations
```dart
// Navigation with hero animation
Navigator.of(context).push(
  MaterialPageRoute(
    builder: (context) => TrackDetailPage(track: track),
  ),
);

// In list item
Hero(
  tag: 'track-${track.id}',
  child: Image.network(track.artworkUrl),
)

// In detail page
Hero(
  tag: 'track-${track.id}',
  child: Image.network(track.artworkUrl),
)
```

#### Shared Element Transitions
```dart
// Using shared element transitions for smooth navigation
final pageRouteBuilder = PageRouteBuilder(
  pageBuilder: (context, animation, secondaryAnimation) => TrackDetailPage(track: track),
  transitionsBuilder: (context, animation, secondaryAnimation, child) {
    return SharedAxisTransition(
      animation: animation,
      secondaryAnimation: secondaryAnimation,
      transitionType: SharedAxisTransitionType.horizontal,
      child: child,
    );
  },
);

Navigator.of(context).push(pageRouteBuilder);
```

### 4. Playlist Sync

#### API Endpoints
- `GET /api/v1/playlists` - Lấy danh sách playlists
- `GET /api/v1/playlists/:id` - Lấy chi tiết playlist
- `POST /api/v1/playlists` - Tạo playlist mới
- `PUT /api/v1/playlists/:id` - Cập nhật playlist
- `DELETE /api/v1/playlists/:id` - Xóa playlist
- `POST /api/v1/playlists/:id/tracks` - Thêm track vào playlist
- `DELETE /api/v1/playlists/:id/tracks/:trackId` - Xóa track khỏi playlist

#### Sync Algorithm
```dart
Future<void> syncPlaylists() async {
  // 1. Get local playlists
  final localPlaylists = await _playlistRepository.getLocalPlaylists();
  
  // 2. Get remote playlists
  final remotePlaylistsResponse = await _apiService.fetchPlaylists();
  final remotePlaylists = remotePlaylistsResponse.items;
  
  // 3. Compare and sync
  for (final localPlaylist in localPlaylists) {
    if (localPlaylist.lastModified > localPlaylist.lastSynced) {
      // Local changes need to be pushed to server
      await _apiService.updatePlaylist(
        localPlaylist.id,
        localPlaylist.toApiModel(),
      );
    }
  }
  
  // 4. Pull remote changes
  for (final remotePlaylist in remotePlaylists) {
    final localPlaylist = localPlaylists.firstWhere(
      (p) => p.id == remotePlaylist.id,
      orElse: () => null,
    );
    
    if (localPlaylist == null) {
      // New remote playlist, save locally
      await _playlistRepository.savePlaylist(
        Playlist.fromApiModel(remotePlaylist),
      );
    } else if (remotePlaylist.updatedAt > localPlaylist.lastSynced) {
      // Remote changes need to be pulled
      await _playlistRepository.savePlaylist(
        Playlist.fromApiModel(remotePlaylist),
      );
    }
  }
  
  // 5. Update sync timestamps
  await _playlistRepository.updateSyncTimestamps();
}
```

### 5. Playback Speed

#### Playback Speed Options
```dart
enum PlaybackSpeed {
  x0_5(0.5, '0.5x'),
  x0_75(0.75, '0.75x'),
  x1_0(1.0, 'Normal'),
  x1_25(1.25, '1.25x'),
  x1_5(1.5, '1.5x'),
  x1_75(1.75, '1.75x'),
  x2_0(2.0, '2x');
  
  final double value;
  final String label;
  
  const PlaybackSpeed(this.value, this.label);
}
```

#### Pitch Correction
```dart
Future<void> setPlaybackSpeed(double speed) async {
  await _player.setSpeed(speed);
  
  // Enable/disable pitch correction based on speed
  if (speed != 1.0) {
    await _player.setPitch(1.0); // Keep pitch normal regardless of speed
  }
}
```

## III. YouTube Extension

### 1. UI/UX Improvements

#### Button Styling
```css
.personal-music-button {
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: #2196f3;
  color: white;
  border: none;
  border-radius: 18px;
  padding: 8px 16px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.2s, transform 0.1s;
}

.personal-music-button:hover {
  background-color: #1976d2;
}

.personal-music-button:active {
  transform: scale(0.95);
}

.personal-music-button.loading {
  background-color: #bbdefb;
  cursor: wait;
}

.personal-music-button.exists {
  background-color: #4caf50;
}

.personal-music-button.error {
  background-color: #f44336;
}
```

#### Toast Notifications
```javascript
function showToast(message, success = true) {
  const toast = document.createElement('div');
  toast.className = `personal-music-toast ${success ? 'success' : 'error'}`;
  toast.textContent = message;
  
  document.body.appendChild(toast);
  
  setTimeout(() => {
    toast.classList.add('show');
  }, 10);
  
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => {
      document.body.removeChild(toast);
    }, 300);
  }, 3000);
}
```

### 2. Mở rộng tính năng

#### YouTube Playlist Support
```javascript
async function queueYouTubePlaylist() {
  const playlistId = extractPlaylistId(window.location.href);
  if (!playlistId) return;
  
  const videos = await fetchPlaylistVideos(playlistId);
  
  const payload = {
    type: 'playlist',
    platform: 'youtube',
    id: playlistId,
    title: document.title,
    videos: videos.map(video => ({
      url: `https://youtube.com/watch?v=${video.id}`,
      title: video.title
    })),
    note: `Queued from YouTube playlist via browser extension at ${new Date().toISOString()}`,
    license: 'personal'
  };
  
  const response = await ApiClient.queuePlaylist(payload);
  // Handle response
}

function extractPlaylistId(url) {
  const match = url.match(/[?&]list=([^&]+)/);
  return match ? match[1] : null;
}

async function fetchPlaylistVideos(playlistId) {
  // Use YouTube API or scrape playlist page to get videos
  // Return array of { id, title } objects
}
```

#### Multi-platform Support
```javascript
// content.js
const PLATFORM_CONFIGS = {
  youtube: {
    matches: [
      'https://www.youtube.com/*',
      'https://youtube.com/*',
      'https://m.youtube.com/*'
    ],
    buttonContainer: '#top-level-buttons-computed',
    extractVideoId: extractYouTubeVideoId,
    extractTitle: extractYouTubeTitle
  },
  soundcloud: {
    matches: [
      'https://soundcloud.com/*'
    ],
    buttonContainer: '.soundActions',
    extractTrackId: extractSoundCloudTrackId,
    extractTitle: extractSoundCloudTitle
  },
  bandcamp: {
    matches: [
      'https://*.bandcamp.com/*'
    ],
    buttonContainer: '.inline_player',
    extractTrackId: extractBandcampTrackId,
    extractTitle: extractBandcampTitle
  }
};

// Determine current platform and apply appropriate config
function detectPlatform() {
  const url = window.location.href;
  
  for (const [platform, config] of Object.entries(PLATFORM_CONFIGS)) {
    if (config.matches.some(pattern => {
      const regex = new RegExp(pattern.replace(/\*/g, '.*'));
      return regex.test(url);
    })) {
      return { platform, config };
    }
  }
  
  return null;
}
```

### 3. Reliability Improvements

#### Retry Logic
```javascript
async function fetchWithRetry(url, options, maxRetries = 3) {
  let retries = 0;
  
  while (retries < maxRetries) {
    try {
      const response = await fetch(url, options);
      
      if (response.ok) {
        return response;
      }
      
      if (response.status === 429) {
        // Rate limited, retry with backoff
        const retryAfter = response.headers.get('Retry-After') || Math.pow(2, retries);
        await sleep(retryAfter * 1000);
        retries++;
        continue;
      }
      
      if (response.status >= 500) {
        // Server error, retry with backoff
        await sleep(Math.pow(2, retries) * 1000);
        retries++;
        continue;
      }
      
      // Client error, don't retry
      return response;
    } catch (error) {
      // Network error, retry with backoff
      await sleep(Math.pow(2, retries) * 1000);
      retries++;
      
      if (retries === maxRetries) {
        throw error;
      }
    }
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
```

#### Offline Queueing
```javascript
class OfflineQueue {
  constructor() {
    this.queue = JSON.parse(localStorage.getItem('offlineQueue') || '[]');
    
    window.addEventListener('online', () => {
      this.processQueue();
    });
  }
  
  add(item) {
    this.queue.push(item);
    this.saveQueue();
    
    if (navigator.onLine) {
      this.processQueue();
    }
  }
  
  async processQueue() {
    if (!navigator.onLine || this.queue.length === 0) {
      return;
    }
    
    const item = this.queue[0];
    
    try {
      await ApiClient.queueVideo(item.payload);
      
      // Success, remove from queue
      this.queue.shift();
      this.saveQueue();
      
      // Process next item
      if (this.queue.length > 0) {
        this.processQueue();
      }
    } catch (error) {
      // If error is not connectivity related, remove from queue to avoid infinite retries
      if (error.name !== 'NetworkError') {
        this.queue.shift();
        this.saveQueue();
      }
    }
  }
  
  saveQueue() {
    localStorage.setItem('offlineQueue', JSON.stringify(this.queue));
  }
}
```

### 4. Xác thực

#### Token Management
```javascript
class TokenManager {
  constructor() {
    this.token = localStorage.getItem('authToken');
    this.refreshToken = localStorage.getItem('refreshToken');
    this.tokenExpiry = localStorage.getItem('tokenExpiry');
  }
  
  isLoggedIn() {
    return !!this.token;
  }
  
  isTokenExpired() {
    if (!this.tokenExpiry) return true;
    
    const expiry = new Date(this.tokenExpiry);
    const now = new Date();
    
    // Consider token expired 5 minutes before actual expiry
    return expiry.getTime() - now.getTime() < 5 * 60 * 1000;
  }
  
  async getValidToken() {
    if (!this.isLoggedIn()) {
      throw new Error('Not logged in');
    }
    
    if (this.isTokenExpired()) {
      await this.refreshAccessToken();
    }
    
    return this.token;
  }
  
  async refreshAccessToken() {
    if (!this.refreshToken) {
      throw new Error('No refresh token available');
    }
    
    try {
      const response = await fetch('https://api-be-music.thaonv.site/api/v1/auth/refresh', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          refreshToken: this.refreshToken
        })
      });
      
      if (!response.ok) {
        throw new Error('Failed to refresh token');
      }
      
      const data = await response.json();
      
      this.token = data.token;
      this.refreshToken = data.refreshToken;
      this.tokenExpiry = data.expiry;
      
      localStorage.setItem('authToken', this.token);
      localStorage.setItem('refreshToken', this.refreshToken);
      localStorage.setItem('tokenExpiry', this.tokenExpiry);
    } catch (error) {
      // Clear tokens on refresh failure
      this.logout();
      throw error;
    }
  }
  
  logout() {
    this.token = null;
    this.refreshToken = null;
    this.tokenExpiry = null;
    
    localStorage.removeItem('authToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('tokenExpiry');
  }
}
```

---

*Cập nhật lần cuối: 14/10/2025*
