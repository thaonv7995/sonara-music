# Personal Music Streaming API Documentation

This directory contains comprehensive API documentation for the Personal Music Streaming service.

## Documentation Files

- **openapi.yaml** - Complete OpenAPI 3.0 specification for all API endpoints

## Viewing the Documentation

### Option 1: Swagger UI (Recommended)

Visit [Swagger Editor](https://editor.swagger.io/) and paste the contents of `openapi.yaml` to view an interactive API documentation.

### Option 2: Redoc

```bash
npx @redocly/cli preview-docs openapi.yaml
```

### Option 3: Swagger UI Server

```bash
npx swagger-ui-watcher openapi.yaml
```

## API Overview

### Base URL
All endpoints are prefixed with `/api/v1`

**Development**: `http://localhost:3000/api/v1`

### Main Features

#### 1. Track Management
- Upload and ingest audio files (MP3, FLAC, WAV, etc.)
- YouTube and SoundCloud link ingestion
- Advanced search with BPM, key, and energy filters
- Metadata management

#### 2. Smart Auto-Mixing
- Harmonic compatibility using Camelot Wheel
- BPM matching with ±6% tolerance
- Energy flow control (consistent/progressive/dynamic)
- Dynamic EQ and loudness matching

#### 3. Playlists
- Create and manage playlists
- Reorder tracks
- Public/private playlists
- Track position management

#### 4. Analytics
- Play tracking
- Popular and recently played tracks
- Favorites system
- Listening statistics

#### 5. Streaming
- HLS adaptive streaming
- Multi-bitrate support
- Efficient delivery

## Authentication

Currently, the API does not require authentication. Future versions will implement JWT-based authentication.

## Rate Limiting

The API implements three tiers of rate limiting:

- **General**: 100 requests per 15 minutes
- **Upload**: 10 requests per 15 minutes
- **HLS**: 1000 requests per 15 minutes

## Error Responses

All errors follow a standardized format:

```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Track not found",
    "details": {}
  },
  "timestamp": "2025-11-04T12:00:00.000Z",
  "path": "/api/v1/tracks/123"
}
```

### Error Codes

- `BAD_REQUEST` - Invalid input
- `UNAUTHORIZED` - Authentication required
- `FORBIDDEN` - Insufficient permissions
- `NOT_FOUND` - Resource not found
- `CONFLICT` - Resource conflict
- `VALIDATION_ERROR` - Input validation failed
- `INTERNAL_ERROR` - Server error

## Example Requests

### Create an Auto-Mix

```bash
curl -X POST http://localhost:3000/api/v1/mixes/auto \
  -H "Content-Type: application/json" \
  -d '{
    "count": 5,
    "filters": {
      "minBPM": 120,
      "maxBPM": 130,
      "minEnergy": 0.6,
      "maxEnergy": 0.9,
      "energyFlow": "progressive"
    }
  }'
```

### Search Tracks by BPM and Key

```bash
curl "http://localhost:3000/api/v1/tracks?minBPM=120&maxBPM=130&keySignature=A%20minor&sortBy=energy&sortOrder=desc"
```

### Create a Playlist

```bash
curl -X POST http://localhost:3000/api/v1/playlists \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Evening Chill",
    "description": "Relaxing tracks for the evening",
    "isPublic": true
  }'
```

### Record a Play Event

```bash
curl -X POST http://localhost:3000/api/v1/analytics/play \
  -H "Content-Type: application/json" \
  -d '{
    "trackId": 123,
    "durationPlayed": 180,
    "completed": true,
    "source": "web"
  }'
```

### Upload an Audio File

```bash
curl -X POST http://localhost:3000/api/v1/ingest/upload \
  -F "file=@/path/to/audio.mp3" \
  -F "title=My Song"
```

## Music Analysis Features

Tracks are automatically analyzed during ingestion for:

- **BPM**: Tempo detection
- **Key Signature**: Musical key (Camelot Wheel)
- **Energy**: Track energy level (0-1)
- **Waveform**: Visual waveform data
- **Quality Validation**: Audio quality checks

## Mixing Algorithm

The auto-mix feature uses advanced audio processing:

1. **Track Selection**
   - Harmonic compatibility (Camelot Wheel)
   - BPM matching (±6% tolerance)
   - Energy flow matching
   - Genre/artist diversity

2. **Audio Processing**
   - Dynamic EQ (7-band frequency analysis)
   - Loudness normalization (-14 LUFS target)
   - Beat-sync crossfades with equal-power curves
   - Professional intro/outro fades

3. **Quality Assurance**
   - Prevents frequency masking
   - Smooth volume transitions
   - Harmonic compatibility

## Support

For issues or questions:
- GitHub Issues: https://github.com/minhthaodev95/personal-music/issues
- Email: support@example.com

## Version History

- **v1.0.0** (2025-11-04)
  - Initial API release
  - Complete track management
  - Smart auto-mixing with harmonic compatibility
  - Playlist management
  - Analytics and favorites
  - Advanced search filters
