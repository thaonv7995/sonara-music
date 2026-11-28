-- Migration 006: Add Track Ownership
-- Description: Adds user ownership to tracks table and assigns existing tracks to default admin user

-- Add user ownership to tracks table
ALTER TABLE tracks
  ADD COLUMN user_id INT UNSIGNED NULL AFTER id,
  ADD INDEX idx_tracks_user_id (user_id);

-- Add foreign key constraint (using separate statement for compatibility)
ALTER TABLE tracks
  ADD CONSTRAINT fk_tracks_user_id
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;

-- Update all existing tracks to be owned by the default admin user (id=1)
-- This assumes the admin user was created in migration 005
UPDATE tracks
SET user_id = 1
WHERE user_id IS NULL;

-- Optional: Make user_id NOT NULL after assigning all existing tracks
-- Uncomment the following line if you want to enforce ownership for all tracks
-- ALTER TABLE tracks MODIFY COLUMN user_id INT UNSIGNED NOT NULL;

-- Add composite index for better query performance (user + status)
CREATE INDEX idx_tracks_user_status ON tracks(user_id, status);

-- Add composite index for user + created_at (for sorting user's tracks)
CREATE INDEX idx_tracks_user_created ON tracks(user_id, created_at DESC);

-- Comments
ALTER TABLE tracks COMMENT = 'Music tracks with user ownership support';
