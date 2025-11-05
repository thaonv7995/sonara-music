-- Migration 004: Playlists and Analytics
-- Add playlist feature and track analytics/tracking

-- ============================================
-- PLAYLISTS
-- ============================================

CREATE TABLE IF NOT EXISTS playlists (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  description TEXT NULL,
  cover_key VARCHAR(512) NULL COMMENT 'S3 key for playlist cover image',
  is_public BOOLEAN DEFAULT TRUE COMMENT 'Public playlists are discoverable',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  INDEX idx_playlists_public (is_public, created_at),
  INDEX idx_playlists_updated (updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS playlist_tracks (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  playlist_id INT UNSIGNED NOT NULL,
  track_id BIGINT NOT NULL,
  position INT UNSIGNED NOT NULL COMMENT 'Order in playlist (0-based)',
  added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
  FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE,
  UNIQUE KEY unique_playlist_track (playlist_id, track_id),
  INDEX idx_playlist_tracks_playlist (playlist_id, position),
  INDEX idx_playlist_tracks_track (track_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- ANALYTICS & TRACKING
-- ============================================

-- Track play history
CREATE TABLE IF NOT EXISTS play_history (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  track_id BIGINT NOT NULL,
  played_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  duration_played INT UNSIGNED NULL COMMENT 'Seconds of track played',
  completed BOOLEAN DEFAULT FALSE COMMENT 'Did user listen to completion',
  source VARCHAR(50) NULL COMMENT 'web, mobile, api',

  FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE,
  INDEX idx_play_history_track (track_id, played_at DESC),
  INDEX idx_play_history_time (played_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Track statistics (aggregated for performance)
CREATE TABLE IF NOT EXISTS track_stats (
  track_id BIGINT PRIMARY KEY,
  play_count INT UNSIGNED DEFAULT 0,
  last_played_at TIMESTAMP NULL,
  first_played_at TIMESTAMP NULL,
  total_play_duration BIGINT UNSIGNED DEFAULT 0 COMMENT 'Total seconds played',
  completion_rate DECIMAL(5,2) DEFAULT 0 COMMENT 'Percentage of plays that completed',
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE,
  INDEX idx_track_stats_plays (play_count DESC),
  INDEX idx_track_stats_last_played (last_played_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Favorites/likes
CREATE TABLE IF NOT EXISTS favorites (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  track_id BIGINT NOT NULL,
  favorited_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE,
  UNIQUE KEY unique_favorite_track (track_id),
  INDEX idx_favorites_time (favorited_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- TRIGGERS FOR ANALYTICS
-- ============================================
-- NOTE: Triggers commented out due to migration runner limitations
-- Create manually via MySQL CLI if needed

-- -- Trigger to update track_stats when play_history is inserted
-- CREATE TRIGGER after_play_history_insert
-- AFTER INSERT ON play_history
-- FOR EACH ROW
-- BEGIN
--   -- Insert or update track_stats
--   INSERT INTO track_stats (
--     track_id,
--     play_count,
--     last_played_at,
--     first_played_at,
--     total_play_duration,
--     completion_rate
--   ) VALUES (
--     NEW.track_id,
--     1,
--     NEW.played_at,
--     NEW.played_at,
--     COALESCE(NEW.duration_played, 0),
--     IF(NEW.completed, 100, 0)
--   )
--   ON DUPLICATE KEY UPDATE
--     play_count = play_count + 1,
--     last_played_at = NEW.played_at,
--     total_play_duration = total_play_duration + COALESCE(NEW.duration_played, 0),
--     completion_rate = (
--       SELECT
--         ROUND((SUM(IF(completed, 1, 0)) / COUNT(*)) * 100, 2)
--       FROM play_history
--       WHERE track_id = NEW.track_id
--     );
-- END;
