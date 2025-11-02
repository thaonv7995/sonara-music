# Mix Feature Backend Testing Guide

## Build Status
✅ **API Service**: Build successful
✅ **Worker Service**: Build successful
✅ **Python Scripts**: Basic validation passed

## Pre-requisites

1. **Database**: Migrations will run automatically on service startup
2. **Python Dependencies**: Will be installed in Docker container
   - librosa, numpy, scipy, soundfile ✅ (librosa tested)
   - keyfinder ⚠️ (optional, has fallback)

## Test Steps

### 1. Start Services
```bash
cd "/Users/thaonv/Desktop/music stream platform"
docker-compose up -d
```

### 2. Verify Database Migration
```bash
# Check if mix tables exist
mysql -u app -papp -h 127.0.0.1 -P 3307 music -e "SHOW TABLES LIKE 'mix%';"
```

Expected output:
- mixes
- mix_tracks
- mix_analysis

### 3. Test API Endpoints

#### 3.1 List Mixes
```bash
curl http://localhost:31880/api/v1/mixes
```

Expected: Empty array or existing mixes

#### 3.2 Create Mix (Manual)
```bash
curl -X POST http://localhost:31880/api/v1/mixes \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Test Mix",
    "trackIds": [1, 2],
    "mixType": "manual"
  }'
```

Expected: `{"mixId": X, "jobId": Y, "status": "queued"}`

**Note**: Replace `[1, 2]` with actual track IDs from your database

#### 3.3 Get Mix Details
```bash
curl http://localhost:31880/api/v1/mixes/1
```

Expected: Mix details with tracks array

#### 3.4 List Mixes with Filters
```bash
curl "http://localhost:31880/api/v1/mixes?status=ready&page=1&limit=20"
```

### 4. Verify Worker Processing

#### 4.1 Check Worker Logs
```bash
docker logs -f personal-music-worker
```

Look for:
- "starting mix processing"
- Python script execution
- "mix processing completed"

#### 4.2 Check Mix Status
```bash
curl http://localhost:31880/api/v1/mixes/1 | jq '.status'
```

Status progression:
1. `pending` → when created
2. `processing` → when worker picks up job
3. `ready` → when mix is complete
4. `failed` → if error occurred

### 5. Test Python Scripts (Optional - Direct Testing)

```bash
# Test BPM analysis (requires audio file)
python3 services/worker/scripts/analyze_bpm.py /path/to/audio.mp3

# Test compatibility calculator
python3 services/worker/scripts/analyze_compatibility.py '[{"key":"C major","bpm":128},{"key":"G major","bpm":130}]'
```

Expected: JSON output with analysis results

## Expected Behavior

### Mix Creation Flow:
1. **POST /api/v1/mixes** → Creates mix record, enqueues job
2. **Worker picks up job** → Only 1 mixing job runs at a time
3. **Processing steps**:
   - Download master files
   - Analyze audio (BPM, key, beats, structure)
   - Calculate compatibility
   - Time-stretch if BPM mismatch > 2 BPM
   - Pitch-shift if key mismatch
   - Beat-align segments
   - Apply crossfades
   - Normalize loudness
   - Generate HLS variants
   - Upload to storage
4. **Mix marked as ready** → Can be streamed

### Job Concurrency:
- Only **1 mixing job** runs at a time (to fit 16GB RAM)
- Other jobs (upload, embed) can run concurrently
- Mixing jobs queue until previous one completes

## Troubleshooting

### Build Errors
- ✅ Fixed: TypeScript compilation errors
- ✅ Fixed: Import issues with node: modules
- ✅ Fixed: Validation schema format

### Python Script Errors
- ✅ Key detection has fallback if keyfinder not installed
- ⚠️ Ensure librosa, numpy, scipy are installed in Docker

### Database Errors
- Migrations run automatically on startup
- Check logs for migration errors

### Worker Errors
- Check worker logs for Python script errors
- Verify Python dependencies are installed
- Check file permissions for scripts

## Next Steps

After backend testing:
1. ✅ Backend API working
2. ⏳ Implement auto-mix algorithm
3. ⏳ Build frontend UI (MixCreator, MixGallery)
4. ⏳ Integrate mix playback in player

