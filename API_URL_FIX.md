# API URL Duplicate /v1 Fix

## Issue Summary

The application was experiencing API errors due to duplicate `/v1` prefixes in URLs:
- **Incorrect URL**: `http://localhost:31881/api/v1/v1/tracks`
- **Correct URL**: `http://localhost:31881/api/v1/tracks`

## Root Cause

1. **Backend routes** are mounted at `/api/v1`:
   ```javascript
   apiRouter.use('/api/v1', tracksRouter);
   apiRouter.use('/api/v1', authRouter);
   ```

2. **Frontend API_BASE** was set to `/api/v1`:
   ```javascript
   const API_BASE = '/api/v1';
   ```

3. **Frontend API calls** included `/v1/` in the path:
   ```javascript
   apiRequest('/v1/tracks')  // Wrong!
   ```

4. **Result**: `/api/v1` + `/v1/tracks` = `/api/v1/v1/tracks` ❌

## Solution

### Changed API Call Patterns

**Before:**
```javascript
apiRequest('/v1/tracks')
apiRequest('/v1/ingest/upload')
apiRequest('/v1/mixes')
fetch(apiUrl('/v1/tracks', params))
```

**After:**
```javascript
apiRequest('/tracks')
apiRequest('/ingest/upload')
apiRequest('/mixes')
fetch(apiUrl('/tracks', params))
```

### Standardized API_BASE Configuration

All files now use consistent API_BASE:
```javascript
const API_BASE = (import.meta.env.VITE_API_BASE ?? 'https://api-be-music.thaonv.site/api/v1').replace(/\/$/, '');
```

## Files Modified

1. **web/src/App.tsx**
   - Removed `/v1/` from 6 API calls:
     - `/v1/tracks` → `/tracks`
     - `/v1/ingest/jobs` → `/ingest/jobs`
     - `/v1/ingest/upload` → `/ingest/upload`
     - `/v1/ingest/link` → `/ingest/link`

2. **web/src/App.js**
   - Removed `/v1/` from 8 API calls
   - Updated API_BASE from `/api` to `/api/v1`

3. **web/src/components/MixCreator.tsx**
   - Removed `/v1/` from 2 API calls:
     - `/v1/mixes` → `/mixes`
     - `/v1/mixes/auto` → `/mixes/auto`

4. **web/src/components/MixCreator.js**
   - Updated API_BASE from `/api` to `/api/v1`

5. **web/src/components/MixGallery.js**
   - Updated API_BASE from `/api` to `/api/v1`

## API Endpoint Reference

### Backend Routes (services/api/src/routes/index.ts)

All routes are mounted at `/api/v1`:

```javascript
apiRouter.use('/api/v1', authRouter);       // /api/v1/auth/*
apiRouter.use('/api/v1', tracksRouter);     // /api/v1/tracks/*
apiRouter.use('/api/v1', catalogRouter);    // /api/v1/catalog/*
apiRouter.use('/api/v1/mixes', mixesRouter);
apiRouter.use('/api/v1/playlists', playlistsRouter);
apiRouter.use('/api/v1/analytics', analyticsRouter);
```

### Frontend Should Call

| Frontend Path | Full URL | Backend Route |
|--------------|----------|---------------|
| `/auth/login` | `/api/v1/auth/login` | ✅ |
| `/auth/register` | `/api/v1/auth/register` | ✅ |
| `/tracks` | `/api/v1/tracks` | ✅ |
| `/tracks/:id` | `/api/v1/tracks/:id` | ✅ |
| `/ingest/upload` | `/api/v1/ingest/upload` | ✅ |
| `/ingest/jobs` | `/api/v1/ingest/jobs` | ✅ |
| `/mixes` | `/api/v1/mixes` | ✅ |
| `/playlists` | `/api/v1/playlists` | ✅ |
| `/analytics/*` | `/api/v1/analytics/*` | ✅ |

## Testing

After these changes, all API endpoints should work correctly:

```bash
# Test tracks endpoint
curl http://localhost:31880/api/v1/tracks?limit=10

# Test login endpoint
curl -X POST http://localhost:31880/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"emailOrUsername":"admin","password":"admin123"}'

# Test from frontend
# The frontend will automatically prepend API_BASE (/api/v1)
# So calling apiRequest('/tracks') becomes /api/v1/tracks
```

## Additional Notes

### Why This Happened

The inconsistency arose because:
1. Some files (App.js, MixCreator.js) used `/api` without `/v1`
2. Other files (App.tsx, utils/api.ts) used `/api/v1` with `/v1`
3. API calls were sometimes including `/v1/` and sometimes not
4. This created confusion about where the version prefix should be

### Best Practice

- **API_BASE should include the version**: `/api/v1`
- **API calls should NOT include version**: `/tracks`, `/auth/login`
- **Result**: Clean, consistent URLs throughout the app

### Environment Variables

The application respects the `VITE_API_BASE` environment variable:

```bash
# Development (with Vite proxy)
VITE_API_BASE=/api/v1

# Production
VITE_API_BASE=https://api-be-music.thaonv.site/api/v1
```

## Verification

To verify the fix is working:

1. Start the backend API server
2. Open browser DevTools → Network tab
3. Trigger any API request
4. Check the request URL - it should be `/api/v1/tracks`, NOT `/api/v1/v1/tracks`

## Related Issues

This fix also resolves:
- 404 errors on tracks endpoints
- 404 errors on ingest endpoints
- Authentication issues (if they were related to URL problems)
