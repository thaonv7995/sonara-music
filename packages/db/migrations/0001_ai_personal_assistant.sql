-- Sonara AI Personal Music Assistant (Curator AI, Dual-Mode Providers & Discovery)
-- Idempotent migration safe for both fresh installs and `--update` upgrades.

ALTER TABLE play_history
  ADD COLUMN IF NOT EXISTS skipped_early BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE playlists
  ADD COLUMN IF NOT EXISTS is_ai_managed BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE playlists
  ADD COLUMN IF NOT EXISTS ai_slug VARCHAR(64);

CREATE INDEX IF NOT EXISTS idx_playlists_owner_ai_slug
  ON playlists (owner_id, ai_slug);

CREATE TABLE IF NOT EXISTS ai_settings (
  owner_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  default_provider VARCHAR(32) NOT NULL DEFAULT 'cli-agy',
  default_model VARCHAR(128) NOT NULL DEFAULT '',
  fallback_providers JSONB NOT NULL DEFAULT '["api-google","api-compatible"]'::jsonb,
  api_configs_encrypted TEXT,
  auto_review_on_ingest BOOLEAN NOT NULL DEFAULT TRUE,
  auto_clean_title BOOLEAN NOT NULL DEFAULT FALSE,
  auto_assign_playlists BOOLEAN NOT NULL DEFAULT TRUE,
  daily_cron_hour SMALLINT NOT NULL DEFAULT 3,
  timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
  taste_profile JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_track_reviews (
  track_id INTEGER PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider_used VARCHAR(32) NOT NULL DEFAULT 'heuristic',
  model_used VARCHAR(128) NOT NULL DEFAULT '',
  taste_match_score REAL NOT NULL DEFAULT 70,
  quality_score REAL NOT NULL DEFAULT 75,
  priority_score REAL NOT NULL DEFAULT 70,
  time_slots JSONB NOT NULL DEFAULT '["work","evening"]'::jsonb,
  homepage_pin BOOLEAN NOT NULL DEFAULT FALSE,
  cooldown_until TIMESTAMPTZ,
  moods JSONB NOT NULL DEFAULT '[]'::jsonb,
  contexts JSONB NOT NULL DEFAULT '[]'::jsonb,
  genres JSONB NOT NULL DEFAULT '[]'::jsonb,
  suggested_title VARCHAR(255),
  suggested_artist VARCHAR(255),
  summary TEXT NOT NULL DEFAULT '',
  possible_duplicate_track_id INTEGER REFERENCES tracks(id) ON DELETE SET NULL,
  raw_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_reviews_owner_priority
  ON ai_track_reviews (owner_id, priority_score DESC);

CREATE INDEX IF NOT EXISTS idx_ai_reviews_owner_pin
  ON ai_track_reviews (owner_id, homepage_pin);

CREATE TABLE IF NOT EXISTS ai_daily_digests (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  digest_date VARCHAR(16) NOT NULL,
  provider_used VARCHAR(32) NOT NULL DEFAULT 'heuristic',
  headline VARCHAR(255) NOT NULL,
  summary TEXT NOT NULL,
  stats_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  generated_playlist_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  homepage_shelves_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_digests_owner_created
  ON ai_daily_digests (owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ai_actions (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  track_id INTEGER REFERENCES tracks(id) ON DELETE CASCADE,
  action_type VARCHAR(48) NOT NULL,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  reason TEXT NOT NULL DEFAULT '',
  status VARCHAR(24) NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ai_actions_owner_status
  ON ai_actions (owner_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS ai_discovery_items (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seed_type VARCHAR(24) NOT NULL,
  seed_value VARCHAR(255) NOT NULL,
  title VARCHAR(255) NOT NULL,
  artist_name VARCHAR(255) NOT NULL,
  album_name VARCHAR(255),
  release_year SMALLINT,
  taste_match_score REAL NOT NULL DEFAULT 80,
  reason TEXT NOT NULL DEFAULT '',
  candidates_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  selected_candidate_idx SMALLINT NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'pending',
  ingested_track_id INTEGER REFERENCES tracks(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ai_discovery_owner_status
  ON ai_discovery_items (owner_id, status, created_at DESC);
