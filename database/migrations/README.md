# Database Migrations

This folder contains SQL migration scripts for the music streaming platform database.

## Automatic Migration

**Migrations are now automatically applied when services start!**

Both the API (`services/api`) and Worker (`services/worker`) services will automatically:
1. Check for pending migrations on startup
2. Apply them in order (sorted by filename)
3. Track applied migrations in the `schema_migrations` table

You no longer need to manually apply migrations unless you want to run them independently.

## Manual Migration (Optional)

If you need to apply migrations manually:

```bash
# Connect to your database
mysql -u app -p music

# Apply migration
source /path/to/migrations/001_add_retry_count.sql
```

## Migration List

| # | File | Description | Date |
|---|------|-------------|------|
| 001 | `001_add_retry_count.sql` | Add retry count and last_attempted_at for job retry logic | 2025-01-01 |
| 002 | `002_add_mix_tables.sql` | Add mixes, mix_tracks, and mix_analysis tables for track mixing feature | 2025-01-02 |
| 003 | `003_add_music_analysis.sql` | Add music analysis fields (BPM, key, energy, waveform) to tracks table | 2025-11-04 |
| 004 | `004_add_playlists_and_analytics.sql` | Add playlists, play_history, track_stats, and favorites tables | 2025-11-04 |
| 005 | `005_add_authentication.sql` | Add users and refresh_tokens tables for JWT authentication | 2025-11-04 |

## Creating New Migrations

1. Create a new file with naming pattern: `NNN_description.sql`
2. Include rollback instructions in comments
3. Update this README with migration details
4. Test migration on local database first

## Rollback Instructions

### 001_add_retry_count.sql

```sql
-- Rollback migration 001
DROP INDEX IF EXISTS idx_ingestion_jobs_retry ON ingestion_jobs;
ALTER TABLE ingestion_jobs DROP COLUMN last_attempted_at;
ALTER TABLE ingestion_jobs DROP COLUMN retry_count;
```

### 003_add_music_analysis.sql

```sql
-- Rollback migration 003
DROP INDEX IF EXISTS idx_tracks_energy ON tracks;
DROP INDEX IF EXISTS idx_tracks_key ON tracks;
DROP INDEX IF EXISTS idx_tracks_bpm ON tracks;
ALTER TABLE tracks DROP COLUMN analyzed_at;
ALTER TABLE tracks DROP COLUMN analysis_version;
ALTER TABLE tracks DROP COLUMN waveform_key;
ALTER TABLE tracks DROP COLUMN energy;
ALTER TABLE tracks DROP COLUMN key_signature;
ALTER TABLE tracks DROP COLUMN bpm;
```

### 004_add_playlists_and_analytics.sql

```sql
-- Rollback migration 004
DROP TRIGGER IF EXISTS after_play_history_insert;
DROP TABLE IF EXISTS favorites;
DROP TABLE IF EXISTS track_stats;
DROP TABLE IF EXISTS play_history;
DROP TABLE IF EXISTS playlist_tracks;
DROP TABLE IF EXISTS playlists;
```

### 005_add_authentication.sql

```sql
-- Rollback migration 005
-- First remove foreign key constraints added to existing tables
ALTER TABLE playlists DROP FOREIGN KEY playlists_ibfk_1;
ALTER TABLE playlists DROP COLUMN user_id;
ALTER TABLE favorites DROP FOREIGN KEY favorites_ibfk_2;
ALTER TABLE favorites DROP COLUMN user_id;
ALTER TABLE play_history DROP FOREIGN KEY play_history_ibfk_2;
ALTER TABLE play_history DROP COLUMN user_id;

-- Then drop authentication tables
DROP TRIGGER IF EXISTS after_refresh_token_insert;
DROP TABLE IF EXISTS refresh_tokens;
DROP TABLE IF EXISTS users;
```
