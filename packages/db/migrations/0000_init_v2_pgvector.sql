-- Personal Music v2 — Initial PostgreSQL 17 + pgvector Schema
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('admin', 'member');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE resource_visibility AS ENUM ('private', 'shared', 'public_link');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE track_status AS ENUM ('uploading', 'queued', 'processing', 'ready', 'failed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE analysis_status AS ENUM ('pending', 'processing', 'done', 'skipped', 'failed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE track_source_type AS ENUM ('upload', 'youtube', 'youtube_music', 'soundcloud', 'bandcamp', 'external');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE lyric_source AS ENUM ('embedded', 'lrclib', 'whisper', 'manual');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE client_platform AS ENUM ('ios', 'ipados', 'macos', 'carplay', 'web', 'extension', 'api');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE repeat_mode AS ENUM ('off', 'all', 'one');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE mix_type AS ENUM ('manual', 'auto', 'stem_ai');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE mix_status AS ENUM ('queued', 'processing', 'ready', 'failed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE energy_flow AS ENUM ('consistent', 'progressive', 'peak_time');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  username VARCHAR(100) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  display_name VARCHAR(255),
  avatar_key VARCHAR(512),
  role user_role NOT NULL DEFAULT 'member',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  storage_quota_bytes BIGINT NOT NULL DEFAULT 53687091200,
  preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  device_name VARCHAR(255),
  client_platform client_platform NOT NULL DEFAULT 'web',
  ip_address VARCHAR(64),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens(user_id);

CREATE TABLE IF NOT EXISTS artists (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  search_normalized VARCHAR(255) NOT NULL,
  country VARCHAR(64),
  avatar_key VARCHAR(512),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_artists_search ON artists USING gin (search_normalized gin_trgm_ops);

CREATE TABLE IF NOT EXISTS genres (
  id SERIAL PRIMARY KEY,
  name VARCHAR(128) NOT NULL UNIQUE,
  search_normalized VARCHAR(128) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS albums (
  id SERIAL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  search_normalized VARCHAR(255) NOT NULL,
  primary_artist_id INTEGER REFERENCES artists(id) ON DELETE SET NULL,
  release_year SMALLINT,
  artwork_key VARCHAR(512),
  blurhash VARCHAR(128),
  is_gapless_album BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_albums_search ON albums USING gin (search_normalized gin_trgm_ops);

CREATE TABLE IF NOT EXISTS tracks (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  visibility resource_visibility NOT NULL DEFAULT 'shared',
  title VARCHAR(255) NOT NULL,
  search_normalized VARCHAR(512) NOT NULL,
  album_id INTEGER REFERENCES albums(id) ON DELETE SET NULL,
  primary_artist_id INTEGER REFERENCES artists(id) ON DELETE SET NULL,
  release_year SMALLINT,
  duration_ms INTEGER,
  status track_status NOT NULL DEFAULT 'queued',
  analysis_status analysis_status NOT NULL DEFAULT 'pending',
  source_type track_source_type NOT NULL DEFAULT 'upload',
  source_url TEXT,
  source_ref VARCHAR(512),
  content_hash_sha256 VARCHAR(64),
  file_size_bytes BIGINT,
  master_key VARCHAR(512),
  hls_cmaf_master_key VARCHAR(512),
  lossless_key VARCHAR(512),
  artwork_key VARCHAR(512),
  blurhash VARCHAR(128),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tracks_owner_visibility ON tracks(owner_id, visibility, status);
CREATE INDEX IF NOT EXISTS idx_tracks_search ON tracks USING gin (search_normalized gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_tracks_content_hash ON tracks(content_hash_sha256);
CREATE INDEX IF NOT EXISTS idx_tracks_source_ref ON tracks(source_ref);
CREATE INDEX IF NOT EXISTS idx_tracks_created_at ON tracks(created_at DESC);

CREATE TABLE IF NOT EXISTS track_artists (
  track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  artist_id INTEGER NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
  role VARCHAR(64) NOT NULL DEFAULT 'primary',
  PRIMARY KEY (track_id, artist_id, role)
);

CREATE TABLE IF NOT EXISTS track_genres (
  track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  genre_id INTEGER NOT NULL REFERENCES genres(id) ON DELETE CASCADE,
  PRIMARY KEY (track_id, genre_id)
);

CREATE TABLE IF NOT EXISTS track_audio_features (
  track_id INTEGER PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE,
  bpm REAL,
  musical_key VARCHAR(32),
  camelot_key VARCHAR(4),
  loudness_lufs REAL,
  true_peak_db REAL,
  energy REAL,
  danceability REAL,
  intro_end_sec REAL,
  outro_start_sec REAL,
  beat_grid JSONB DEFAULT '[]'::jsonb,
  sections JSONB DEFAULT '[]'::jsonb,
  waveform_key VARCHAR(512),
  stems_prefix_key VARCHAR(512),
  embedding vector(512),
  analyzed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audio_features_bpm ON track_audio_features(bpm);
CREATE INDEX IF NOT EXISTS idx_audio_features_camelot ON track_audio_features(camelot_key);
CREATE INDEX IF NOT EXISTS idx_audio_features_energy ON track_audio_features(energy);
CREATE INDEX IF NOT EXISTS idx_audio_features_embedding_hnsw ON track_audio_features USING hnsw (embedding vector_cosine_ops);

CREATE TABLE IF NOT EXISTS track_lyrics (
  id SERIAL PRIMARY KEY,
  track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  language VARCHAR(16) NOT NULL DEFAULT 'und',
  is_synced BOOLEAN NOT NULL DEFAULT FALSE,
  plain_text TEXT,
  lrc_content TEXT,
  source lyric_source NOT NULL DEFAULT 'manual',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (track_id, language)
);

CREATE TABLE IF NOT EXISTS playlists (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  visibility resource_visibility NOT NULL DEFAULT 'private',
  title VARCHAR(255) NOT NULL,
  search_normalized VARCHAR(255) NOT NULL,
  description TEXT,
  cover_key VARCHAR(512),
  blurhash VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_playlists_owner_vis ON playlists(owner_id, visibility);

CREATE TABLE IF NOT EXISTS playlist_tracks (
  playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (playlist_id, track_id)
);
CREATE INDEX IF NOT EXISTS idx_playlist_tracks_order ON playlist_tracks(playlist_id, position);

CREATE TABLE IF NOT EXISTS smart_playlists (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  rules JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_smart_playlists_owner ON smart_playlists(owner_id);

CREATE TABLE IF NOT EXISTS favorites (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  favorited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, track_id)
);
CREATE INDEX IF NOT EXISTS idx_favorites_user_time ON favorites(user_id, favorited_at DESC);

CREATE TABLE IF NOT EXISTS play_history (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  played_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  duration_played_ms INTEGER NOT NULL DEFAULT 0,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  client_platform client_platform NOT NULL DEFAULT 'ios'
);
CREATE INDEX IF NOT EXISTS idx_play_history_user_time ON play_history(user_id, played_at DESC);
CREATE INDEX IF NOT EXISTS idx_play_history_track ON play_history(track_id);

CREATE TABLE IF NOT EXISTS playback_sessions (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  current_track_id INTEGER REFERENCES tracks(id) ON DELETE SET NULL,
  position_ms INTEGER NOT NULL DEFAULT 0,
  is_playing BOOLEAN NOT NULL DEFAULT FALSE,
  repeat_mode repeat_mode NOT NULL DEFAULT 'off',
  shuffle_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  queue_track_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  active_device_id VARCHAR(128),
  active_device_name VARCHAR(255),
  active_platform client_platform NOT NULL DEFAULT 'ios',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mixes (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  visibility resource_visibility NOT NULL DEFAULT 'private',
  title VARCHAR(255) NOT NULL,
  description TEXT,
  mix_type mix_type NOT NULL DEFAULT 'auto',
  status mix_status NOT NULL DEFAULT 'queued',
  progress_percent SMALLINT NOT NULL DEFAULT 0,
  target_bpm REAL,
  energy_flow energy_flow NOT NULL DEFAULT 'progressive',
  duration_ms INTEGER,
  hls_cmaf_master_key VARCHAR(512),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mixes_owner_status ON mixes(owner_id, status);

CREATE TABLE IF NOT EXISTS mix_segments (
  id SERIAL PRIMARY KEY,
  mix_id INTEGER NOT NULL REFERENCES mixes(id) ON DELETE CASCADE,
  track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  position SMALLINT NOT NULL,
  start_sec REAL NOT NULL DEFAULT 0,
  end_sec REAL,
  crossfade_sec REAL NOT NULL DEFAULT 8,
  target_bpm REAL,
  pitch_shift_semitones REAL NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_mix_segments_mix_pos ON mix_segments(mix_id, position);
