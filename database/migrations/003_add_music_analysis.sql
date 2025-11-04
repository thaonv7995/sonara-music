-- Add music analysis fields to tracks table
-- Migration 003: Music Analysis & Waveform Support

ALTER TABLE tracks
  ADD COLUMN bpm SMALLINT NULL COMMENT 'Detected BPM (beats per minute)',
  ADD COLUMN key_signature VARCHAR(32) NULL COMMENT 'Detected musical key (e.g., C major, A minor)',
  ADD COLUMN energy DECIMAL(3,2) NULL COMMENT 'Energy level (0.00-1.00)',
  ADD COLUMN waveform_key VARCHAR(512) NULL COMMENT 'S3 key for waveform image',
  ADD COLUMN analysis_version TINYINT DEFAULT 1 COMMENT 'Version of analysis algorithm used',
  ADD COLUMN analyzed_at TIMESTAMP NULL COMMENT 'When music analysis was performed';

-- Add index for BPM-based queries (e.g., find tracks with similar BPM)
CREATE INDEX idx_tracks_bpm ON tracks(bpm);

-- Add index for key-based queries (e.g., harmonic mixing)
CREATE INDEX idx_tracks_key ON tracks(key_signature);

-- Add index for energy-based queries (e.g., workout playlists)
CREATE INDEX idx_tracks_energy ON tracks(energy);
