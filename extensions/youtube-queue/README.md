# Personal Music – YouTube Queue Extension

Chrome extension that adds a "Queue to Personal Music" button on YouTube video pages and sends the current URL to the ingestion API.

## 🎯 Features

- ✅ **One-click queueing** from YouTube to your Personal Music library
- ✅ **Keyboard shortcut** - Queue videos with `Ctrl+Shift+Q` (or `Cmd+Shift+Q` on Mac)
- ✅ **Context menu integration** - Right-click on YouTube videos to queue
- ✅ **Popup UI** - Quick access to queue status, history, stats, and settings
- ✅ **Queue History** - View your last 50 queued videos with thumbnails and timestamps
- ✅ **Enhanced Statistics** - Track queuing activity (24h, 7 days, 30 days, all time)
- ✅ **Smart duplicate detection** - checks if video already exists before queueing
- ✅ **Login authentication** - secure login with username/password (no manual token entry!)
- ✅ **Auto-refresh tokens** - access token automatically refreshed every 15 minutes
- ✅ **Persistent sessions** - stay logged in for 7 days with refresh tokens
- ✅ **Session statistics** - Track queued videos in current session
- ✅ **Configurable API endpoint** - works with your own API instance
- ✅ **Visual feedback** - toast notifications and button states
- ✅ **Retry logic** - automatic retry with exponential backoff
- ✅ **Fallback button** - floating button when YouTube DOM changes
- ✅ **Modular architecture** - clean, maintainable code structure

## 📁 Project Structure

```
youtube-queue/
├── manifest.json                 # Extension manifest (v3)
├── background.js                 # Service worker with token refresh
├── options.html                  # Settings page UI
├── options.js                    # Settings page logic
├── shared/                       # Shared modules
│   ├── api-client.js            # API client with retry logic and auth
│   ├── auth-manager.js          # Token and session management
│   ├── history-manager.js       # Queue history storage and statistics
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
1. **Login with your credentials** - Enter your username/email and password
2. **Configure your API endpoint** (default: `https://api-be-music.thaonv.site/api/v1`)
3. That's it! Your session will remain active for 7 days

## ⚙️ Configuration

### Settings Page

Access via:
- Right-click extension icon → **Options**
- Or visit `chrome://extensions` → Personal Music → **Details** → **Extension options**

**Authentication Section:**
- **Login**: Enter username/email and password to authenticate
- **User Profile**: View your username, email, and token expiry
- **Logout**: Clear your session and tokens
- **Register**: Opens registration page in new tab

**API Configuration:**
- **API Base URL**: Your Personal Music API endpoint (default: `https://api-be-music.thaonv.site/api/v1`)

### How It Works

1. **Authentication**: User logs in via settings page, tokens stored securely in browser storage
2. **Auto-refresh**: Background service worker automatically refreshes access token every 5 minutes (if needed)
3. **Button Injection**: Extension finds YouTube's action buttons container and injects a custom button
4. **Duplicate Check**: Before showing "ready" state, checks if video already exists via `GET /tracks/source`
5. **Queue Request**: On click, sends video data to `POST /ingest/link` with auth token
6. **Visual Feedback**: Shows toast notification and updates button state

## 📡 API Integration

### Endpoints Used

```javascript
// Login
POST {baseUrl}/auth/login
Headers: {
  Content-Type: 'application/json'
}
Body: {
  emailOrUsername: string,
  password: string
}
Response: {
  success: true,
  data: {
    user: { id, username, email, ... },
    accessToken: string,  // Valid for 15 minutes
    refreshToken: string  // Valid for 7 days
  }
}

// Refresh access token
POST {baseUrl}/auth/refresh
Headers: {
  Content-Type: 'application/json'
}
Body: {
  refreshToken: string
}
Response: {
  success: true,
  data: {
    accessToken: string  // New access token
  }
}

// Check if track exists
GET {baseUrl}/tracks/source?type=embed&ref={videoUrl}
Headers: {
  Accept: 'application/json',
  Authorization: 'Bearer {accessToken}'
}

// Queue video for ingestion
POST {baseUrl}/ingest/link
Headers: {
  Content-Type: 'application/json',
  Authorization: 'Bearer {accessToken}'
}
Body: {
  url: string,
  title: string,
  note: string,
  license: 'personal'
}

// Logout
POST {baseUrl}/auth/logout
Headers: {
  Content-Type: 'application/json'
}
Body: {
  refreshToken: string
}
```

### Response Handling

- **200 OK**: Request successful
- **401 Unauthorized**: Token expired or invalid → auto-refresh token and retry
- **404 Not Found**: Track doesn't exist (ready to queue)
- **Other errors**: Retry with exponential backoff (up to 3 attempts)

### Token Management

- **Access Token**: Valid for 15 minutes, stored in `chrome.storage.sync`
- **Refresh Token**: Valid for 7 days, used to get new access tokens
- **Auto-refresh**: Background worker checks every 5 minutes and refreshes if token expires in < 2 minutes
- **Security**: Tokens encrypted by Chrome, never exposed in console logs

## 🔧 Architecture

### Modular Design

The extension uses ES6 modules for clean separation of concerns:

- **`shared/`**: Reusable code across content and background scripts
  - `api-client.js`: Centralized API calls with retry logic and authentication
  - `auth-manager.js`: Token storage, refresh logic, and session management
  - `constants.js`: Configuration and constants
  - `utils.js`: Helper functions (storage, retry, formatting)

- **`content/`**: Content script modules
  - `content.js`: Main orchestrator
  - `state.js`: Centralized state management with pub/sub
  - `ui.js`: Button rendering and toast notifications
  - `platforms/youtube.js`: YouTube-specific DOM queries

- **Background**: Service worker for:
  - API call proxying (avoid CORS)
  - Token auto-refresh (every 5 minutes)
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
3. Login via extension settings
4. Click to queue video
5. Verify toast notification appears
6. Check API request in Network tab
7. Reload page - button should show "Already queued"

### Debugging

```javascript
// Enable verbose logging
console.log('[Personal Music Extension] ...');

// Check auth status
chrome.storage.sync.get(null, console.log)

// Test login
ApiClient.login('username', 'password')

// Check API client status
chrome.runtime.sendMessage({ type: 'CHECK_TRACK', url: '...' })
```

## 🔒 Security

- **Secure Login**: Username/password only sent once during login, not stored locally
- **Token Storage**: Access and refresh tokens stored in `chrome.storage.sync` (encrypted by Chrome)
- **Token Expiry**: Access tokens expire after 15 minutes, refresh tokens after 7 days
- **Auto-logout**: User must re-login after 7 days
- **CORS Handling**: API calls proxied through background script
- **Input Validation**: URL and credential validation before API calls
- **No Plaintext Passwords**: Passwords never stored, only tokens

## 🐛 Known Limitations

- **YouTube Only**: Currently only supports YouTube (can be extended to SoundCloud, etc.)
- **No Offline Support**: Requires active internet connection
- **Chrome/Edge Only**: Manifest V3 only (Firefox requires V2 version)
- **API Availability**: Assumes API endpoint is available
- **Session Expiry**: Must re-login after 7 days

## 🚧 Future Enhancements

- [ ] SoundCloud support
- [ ] Batch queueing from playlists
- [ ] Firefox support (Manifest V2)
- [ ] Remember me checkbox (extend session beyond 7 days)
- [ ] Playlist auto-queue mode
- [ ] Export history to CSV/JSON

## 📝 Changelog

### v1.2.0 (2024-11-05) 📊 **HISTORY & STATS RELEASE**

**Phase 2 complete!** Added comprehensive queue history tracking and enhanced statistics for better insight into your queueing activity.

#### New Features:
- 📜 **Queue History** - View your recent queueing activity
  - Last 50 queued videos with thumbnails
  - Shows video title, status (queued/already/requeued), and time ago
  - Click any history item to open video in new tab
  - Clear history with confirmation dialog
  - Persistent storage (keeps last 100 entries)
  - Auto-refresh every 30 seconds when viewing history

- 📊 **Enhanced Statistics** - Track your queueing patterns
  - **Total videos queued** (all time)
  - **Last 24 hours** activity
  - **Last 7 days** activity
  - **Last 30 days** activity
  - **Success count** (successfully queued)
  - **Already queued count** (duplicates detected)
  - Real-time updates as you queue videos

- 🎯 **Redesigned Popup UI** - Three-tab interface
  - **Overview tab**: Login status, session stats, quick actions
  - **History tab**: Scrollable list of recent queues
  - **Stats tab**: Visual statistics grid
  - Consistent modern design with dark theme
  - Responsive layout with smooth transitions

#### Improvements:
- 💾 History stored in `chrome.storage.local` for better capacity
- 🖼️ YouTube thumbnails cached from `i.ytimg.com`
- ⏱️ Human-readable timestamps ("2 hours ago", "just now")
- 🔄 Real-time updates via storage listeners
- 🎨 Status badges for queue states (success/already/requeued)

#### Why v1.2.0:
This release focuses on **visibility and insights**. Users can now review their queueing history, track patterns, and understand their usage over time. Perfect for power users who queue multiple videos daily.

#### Upgrade from v1.1.0:
No breaking changes. Simply reload the extension to get history tracking. Previous session data will be preserved.

---

### v1.1.0 (2024-11-05) ⚡ **UX ENHANCEMENT RELEASE**

**Phase 1 complete!** Added three highly-requested UX improvements for faster, more convenient queueing.

#### New Features:
- ⌨️ **Keyboard Shortcut** - Queue current video with `Ctrl+Shift+Q` (or `Cmd+Shift+Q` on Mac)
  - Works on any YouTube video page
  - No need to click the button
  - Instant queueing with visual feedback

- 🖱️ **Context Menu Integration** - Right-click anywhere on YouTube video pages
  - New "Queue to Personal Music" context menu item
  - Alternative to keyboard shortcut
  - Works seamlessly with existing button

- 🎯 **Popup UI** - Click extension icon for quick access
  - View login status and user info
  - See session statistics (videos queued this session)
  - Quick access to Settings and Logout
  - Shows keyboard shortcuts reference
  - Real-time token expiry countdown

#### Improvements:
- 📊 Session queue counter tracks videos queued in current session
- 🔄 Better integration between all queueing methods (button, shortcut, context menu)
- 💫 Consistent user experience across all entry points

#### Why v1.1.0:
This release focuses on **user convenience** and **accessibility**. Multiple ways to queue videos means users can choose their preferred workflow - whether that's clicking, keyboard shortcuts, or right-click menus.

#### Upgrade from v1.0.0:
No breaking changes. Simply reload the extension to get new features.

---

### v1.0.0 (2024-11-05) 🎉 **PRODUCTION RELEASE**

**First stable production release!** The extension is now production-ready with a complete, secure authentication system.

#### What's Ready for Production:
- ✅ **Full-featured authentication** - Complete login/logout system with token management
- ✅ **Auto token refresh** - Seamless 15-minute access token refresh
- ✅ **7-day persistent sessions** - Stay logged in with secure refresh tokens
- ✅ **Production-grade security** - Encrypted token storage, no password persistence
- ✅ **Robust error handling** - Retry logic with exponential backoff
- ✅ **Clean architecture** - Modular, maintainable, well-documented codebase
- ✅ **User-friendly UI** - Modern settings page with profile display
- ✅ **Smart duplicate detection** - Prevents re-queueing existing tracks
- ✅ **Visual feedback** - Toast notifications and button states

#### Why v1.0.0:
This release marks the extension as **production-ready** and **feature-complete** for its core functionality. All major features have been implemented, tested, and documented. The codebase is stable, secure, and ready for daily use.

#### Upgrade from v0.3.0:
No breaking changes. Simply reload the extension in Chrome.

---

### v0.3.0 (2024-11-05)
- ✨ **MAJOR**: Added full login authentication system
- ✨ Login with username/password (no more manual token entry!)
- ✨ Auto-refresh access tokens every 15 minutes
- ✨ Persistent sessions with refresh tokens (7 days)
- ✨ User profile display in settings
- ✨ Token management with AuthManager
- ✨ Background token refresh scheduler
- ✨ Logout functionality
- 🔐 Enhanced security with token-based auth
- 📖 Updated documentation

### v0.2.0 (2024-11-01)
- ✨ Complete refactor with modular architecture
- ✨ Added settings/options page
- ✨ Added authentication support (bearer token)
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
