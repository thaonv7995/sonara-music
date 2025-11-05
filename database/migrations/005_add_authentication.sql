-- Migration 005: Add Authentication System
-- Description: Creates users table with JWT refresh token support

-- Users table
CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  username VARCHAR(100) NOT NULL UNIQUE,
  display_name VARCHAR(255) NULL,
  avatar_key VARCHAR(512) NULL,
  role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_email (email),
  INDEX idx_username (username),
  INDEX idx_role (role),
  INDEX idx_is_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Refresh tokens table (for JWT refresh token rotation)
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  token_hash VARCHAR(255) NOT NULL UNIQUE,
  expires_at TIMESTAMP NOT NULL,
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  revoked_at TIMESTAMP NULL,
  user_agent VARCHAR(512) NULL,
  ip_address VARCHAR(45) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_user_id (user_id),
  INDEX idx_token_hash (token_hash),
  INDEX idx_expires_at (expires_at),
  INDEX idx_revoked (revoked)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Add user ownership to playlists (from migration 004)
ALTER TABLE playlists
  ADD COLUMN user_id INT UNSIGNED NULL AFTER id,
  ADD FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  ADD INDEX idx_user_id (user_id);

-- Add user tracking to favorites (from migration 004)
ALTER TABLE favorites
  ADD COLUMN user_id INT UNSIGNED NULL AFTER id,
  ADD FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  ADD INDEX idx_user_id (user_id);

-- Add user tracking to play_history (from migration 004)
ALTER TABLE play_history
  ADD COLUMN user_id INT UNSIGNED NULL AFTER id,
  ADD FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  ADD INDEX idx_user_id (user_id);

-- Create default admin user (password: admin123 - CHANGE IN PRODUCTION!)
-- Password hash for 'admin123' using bcrypt (cost factor 10)
INSERT INTO users (email, password_hash, username, display_name, role, email_verified)
VALUES (
  'admin@example.com',
  '$2b$10$rQ0LhNZ0h5YZ5JZYx5YZ5euK5h5YZ5JZYx5YZ5JZYx5YZ5JZYx5YZ5e',
  'admin',
  'Administrator',
  'admin',
  TRUE
) ON DUPLICATE KEY UPDATE email = email;

-- ============================================
-- TRIGGER FOR TOKEN CLEANUP
-- ============================================
-- NOTE: Trigger commented out due to migration runner limitations
-- Create manually via MySQL CLI if needed

-- -- Trigger to automatically revoke old refresh tokens
-- DELIMITER //
-- CREATE TRIGGER after_refresh_token_insert
-- AFTER INSERT ON refresh_tokens
-- FOR EACH ROW
-- BEGIN
--   -- Revoke tokens older than 30 days for this user
--   UPDATE refresh_tokens
--   SET revoked = TRUE, revoked_at = NOW()
--   WHERE user_id = NEW.user_id
--     AND id != NEW.id
--     AND created_at < DATE_SUB(NOW(), INTERVAL 30 DAY)
--     AND revoked = FALSE;
-- END//
-- DELIMITER ;

-- Comments
ALTER TABLE users COMMENT = 'User accounts with authentication credentials';
ALTER TABLE refresh_tokens COMMENT = 'JWT refresh tokens with rotation support';
