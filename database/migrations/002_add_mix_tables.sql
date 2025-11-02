-- Migration: Add tables for track mixing feature
-- Created: 2025-01-02

-- Create mixes table
CREATE TABLE IF NOT EXISTS mixes (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  title VARCHAR(255) NOT NULL,
  status ENUM('pending', 'processing', 'ready', 'failed') DEFAULT 'pending',
  master_key VARCHAR(512) NULL,
  hls_master_key VARCHAR(512) NULL,
  duration_sec INT NULL,
  bpm SMALLINT NULL,
  key_signature VARCHAR(32) NULL,
  mix_type ENUM('manual', 'auto') NOT NULL DEFAULT 'manual',
  created_by BIGINT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_mixes_status (status),
  INDEX idx_mixes_type (mix_type),
  INDEX idx_mixes_created_at (created_at)
);

-- Create mix_tracks table (junction table for tracks in a mix)
CREATE TABLE IF NOT EXISTS mix_tracks (
  mix_id BIGINT NOT NULL,
  track_id BIGINT NOT NULL,
  segment_start DECIMAL(10, 3) DEFAULT 0.0,
  segment_end DECIMAL(10, 3) NULL,
  mix_position DECIMAL(10, 3) DEFAULT 0.0,
  fade_in DECIMAL(5, 2) DEFAULT 0.0,
  fade_out DECIMAL(5, 2) DEFAULT 0.0,
  volume DECIMAL(3, 2) DEFAULT 1.0,
  order_index INT NOT NULL,
  PRIMARY KEY (mix_id, order_index),
  FOREIGN KEY (mix_id) REFERENCES mixes(id) ON DELETE CASCADE,
  FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE,
  INDEX idx_mix_tracks_track_id (track_id),
  INDEX idx_mix_tracks_order (mix_id, order_index)
);

-- Create mix_analysis table (stores audio analysis results)
CREATE TABLE IF NOT EXISTS mix_analysis (
  mix_id BIGINT PRIMARY KEY,
  bpm_analysis JSON NULL,
  key_analysis JSON NULL,
  beat_grid JSON NULL,
  harmonic_compatibility JSON NULL,
  structure_analysis JSON NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (mix_id) REFERENCES mixes(id) ON DELETE CASCADE
);

