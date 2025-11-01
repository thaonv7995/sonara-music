# Personal Music – YouTube Queue Extension

Chrome extension that adds a "Queue to Personal Music" button on YouTube video pages and sends the current URL to the ingestion API.

## 🎯 Features

- ✅ **One-click queueing** from YouTube to your Personal Music library
- ✅ **Smart duplicate detection** - checks if video already exists before queueing
- ✅ **Configurable API endpoint** - works with your own API instance
- ✅ **Optional authentication** - supports bearer token authentication
- ✅ **Visual feedback** - toast notifications and button states
- ✅ **Retry logic** - automatic retry with exponential backoff
- ✅ **Fallback button** - floating button when YouTube DOM changes
- ✅ **Modular architecture** - clean, maintainable code structure

## 📁 Project Structure

```
youtube-queue/
├── manifest.json                 # Extension manifest (v3)
├── background.js                 # Service worker
├── options.html                  # Settings page UI
├── options.js                    # Settings page logic
├── shared/                       # Shared modules
│   ├── api-client.js            # API client with retry logic
│   ├── constants.js             # Shared constants
│   └── utils.js                 # Utility functions
├── content/                      # Content scripts
│   ├── content.js               # Main orchestrator
│   ├── state.js                 # State management
│   ├── ui.js                    # UI components
│   └── platforms/
│       └── youtube.js           # YouTube-specific integration
└── icons/
    └── icon-128.png             # Extension icon
```

## 🚀 Installation

### For Development

1. Open Chrome and navigate to `chrome://extensions`
2. Enable **Developer mode** (top right toggle)
3. Click **Load unpacked**
4. Select the `extensions/youtube-queue` folder from this repository
5. Visit any `youtube.com/watch` page

### First Time Setup

On first install, the extension will automatically open the settings page where you can:
- Configure your API endpoint (default: `https://api-be-music.thaonv.site/api/v1`)
- Add authentication token if required (optional)

## ⚙️ Configuration

### Settings Page

Access via:
- Right-click extension icon → **Options**
- Or visit `chrome://extensions` → Personal Music → **Details** → **Extension options**

**Available settings:**
- **API Base URL**: Your Personal Music API endpoint
- **Authentication Token**: Bearer token for authenticated requests (optional)

### How It Works

1. **Button Injection**: Extension finds YouTube's action buttons container and injects a custom button
2. **Duplicate Check**: Before showing "ready" state, checks if video already exists via `GET /tracks/source`
3. **Queue Request**: On click, sends video data to `POST /ingest/link`
4. **Visual Feedback**: Shows toast notification and updates button state

## 📡 API Integration

### Endpoints Used

```javascript
// Check if track exists
GET {baseUrl}/tracks/source?type=embed&ref={videoUrl}
Headers: {
  Accept: 'application/json',
  Authorization: 'Bearer {token}' // if configured
}

// Queue video for ingestion
POST {baseUrl}/ingest/link
Headers: {
  Content-Type: 'application/json',
  Authorization: 'Bearer {token}' // if configured
}
Body: {
  url: string,
  title: string,
  note: string,
  license: 'personal'
}
```

### Response Handling

- **200 OK**: Track queued successfully
- **404 Not Found**: Track doesn't exist (ready to queue)
- **Other errors**: Retry with exponential backoff (up to 3 attempts)

## 🔧 Architecture

### Modular Design

The extension uses ES6 modules for clean separation of concerns:

- **`shared/`**: Reusable code across content and background scripts
  - `api-client.js`: Centralized API calls with retry logic
  - `constants.js`: Configuration and constants
  - `utils.js`: Helper functions (storage, retry, formatting)

- **`content/`**: Content script modules
  - `content.js`: Main orchestrator
  - `state.js`: Centralized state management with pub/sub
  - `ui.js`: Button rendering and toast notifications
  - `platforms/youtube.js`: YouTube-specific DOM queries

- **Background**: Service worker for:
  - API call proxying (avoid CORS)
  - Settings management
  - Extension lifecycle events

### State Management

Uses a simple pub/sub pattern:

```javascript
// Subscribe to state changes
StateManager.subscribe((state) => {
  console.log('State changed:', state);
});

// Update state
StateManager.setAvailabilityState(AVAILABILITY_STATE.READY);
```

### Button States

- **Checking**: Verifying if track exists
- **Ready**: Available to queue
- **Already queued**: Track exists (with status)
- **Error**: Verification failed (can still queue)
- **Loading**: Queue request in progress

## 🛠️ Development

### Local Development

```bash
# Make changes to any file
# Then reload extension in chrome://extensions

# Or use watch mode
cd extensions/youtube-queue
# Make changes and reload extension
```

### Testing

1. Visit YouTube video page
2. Check button appears in action bar
3. Click to queue video
4. Verify toast notification appears
5. Check API request in Network tab
6. Reload page - button should show "Already queued"

### Debugging

```javascript
// Enable verbose logging
console.log('[Personal Music Extension] ...');

// Check API client status
chrome.runtime.sendMessage({ type: 'CHECK_TRACK', url: '...' })

// View stored settings
chrome.storage.sync.get(null, console.log)
```

## 🔒 Security

- **Token Storage**: Auth tokens stored in `chrome.storage.sync` (encrypted by browser)
- **CORS Handling**: API calls proxied through background script
- **Input Validation**: URL validation before API calls
- **No Sensitive Data**: No passwords or sensitive data in extension code

## 🐛 Known Limitations

- **YouTube Only**: Currently only supports YouTube (can be extended to SoundCloud, etc.)
- **No Offline Support**: Requires active internet connection
- **Chrome/Edge Only**: Manifest V3 only (Firefox requires V2 version)
- **API Availability**: Assumes API endpoint is available

## 🚧 Future Enhancements

- [ ] Add popup UI showing queue status
- [ ] Keyboard shortcut (Ctrl+Shift+Q)
- [ ] Context menu integration
- [ ] SoundCloud support
- [ ] Batch queueing from playlists
- [ ] Queue history viewer
- [ ] Firefox support (Manifest V2)

## 📝 Changelog

### v0.2.0 (2024-11-01)
- ✨ Complete refactor with modular architecture
- ✨ Added settings/options page
- ✨ Added authentication support
- ✨ Added background service worker
- ✨ Added retry logic with exponential backoff
- ✨ Platform abstraction for future multi-platform support
- 🐛 Fixed code duplication issues
- 🐛 Fixed module import issues

### v0.1.0 (Initial)
- ✨ Basic button injection
- ✨ API integration
- ✨ Duplicate detection

## 📄 License

Part of Personal Music platform - for personal use only.
