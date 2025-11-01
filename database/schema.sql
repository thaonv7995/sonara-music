CREATE TABLE IF NOT EXISTS artists (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(255) NOT NULL,
  alt_names JSON NULL,
  country VARCHAR(64) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS genres (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(128) NOT NULL UNIQUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS albums (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  title VARCHAR(255) NOT NULL,
  release_year SMALLINT NULL,
  cover_key VARCHAR(512) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tracks (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  title VARCHAR(255) NOT NULL,
  album_id BIGINT NULL,
  primary_artist_id BIGINT NULL,
  release_year SMALLINT NULL,
  duration_sec INT NULL,
  status ENUM('pending','ready','blocked') DEFAULT 'pending',
  source_type ENUM('upload','rss','catalog','embed') NOT NULL,
  source_ref VARCHAR(512) NULL,
  master_key VARCHAR(512) NULL,
  hls_master_key VARCHAR(512) NULL,
  bitrate_default SMALLINT DEFAULT 128,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (album_id) REFERENCES albums(id),
  FOREIGN KEY (primary_artist_id) REFERENCES artists(id)
);

CREATE TABLE IF NOT EXISTS track_artists (
  track_id BIGINT NOT NULL,
  artist_id BIGINT NOT NULL,
  role VARCHAR(64) DEFAULT 'primary',
  PRIMARY KEY (track_id, artist_id, role),
  FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE,
  FOREIGN KEY (artist_id) REFERENCES artists(id)
);

CREATE TABLE IF NOT EXISTS track_genres (
  track_id BIGINT NOT NULL,
  genre_id BIGINT NOT NULL,
  PRIMARY KEY (track_id, genre_id),
  FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE,
  FOREIGN KEY (genre_id) REFERENCES genres(id)
);

CREATE TABLE IF NOT EXISTS quick_playlists (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  type ENUM('favorites','recent') NOT NULL,
  title VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS quick_playlist_items (
  quick_playlist_id BIGINT NOT NULL,
  track_id BIGINT NOT NULL,
  position INT NOT NULL,
  PRIMARY KEY (quick_playlist_id, track_id),
  FOREIGN KEY (quick_playlist_id) REFERENCES quick_playlists(id) ON DELETE CASCADE,
  FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS ingestion_jobs (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  type ENUM('upload','rss_import','catalog_import','embed_only') NOT NULL,
  payload_json JSON NOT NULL,
  status ENUM('queued','processing','done','failed') DEFAULT 'queued',
  err_msg TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  started_at TIMESTAMP NULL,
  finished_at TIMESTAMP NULL
);

CREATE INDEX IF NOT EXISTS idx_tracks_title ON tracks(title);
CREATE INDEX IF NOT EXISTS idx_tracks_release_year ON tracks(release_year);
CREATE INDEX IF NOT EXISTS idx_artists_name ON artists(name);
CREATE INDEX IF NOT EXISTS idx_albums_title ON albums(title);
CREATE INDEX IF NOT EXISTS idx_genres_name ON genres(name);

-- Tối ưu bảng `tracks`
CREATE INDEX IF NOT EXISTS idx_tracks_album_id ON tracks(album_id);
CREATE INDEX IF NOT EXISTS idx_tracks_primary_artist_id ON tracks(primary_artist_id);
CREATE INDEX IF NOT EXISTS idx_tracks_status ON tracks(status);

-- Tối ưu bảng `track_artists` (bảng nối track và nghệ sĩ)
CREATE INDEX IF NOT EXISTS idx_track_artists_artist_id ON track_artists(artist_id);

-- Tối ưu bảng `track_genres` (bảng nối track và thể loại)
CREATE INDEX IF NOT EXISTS idx_track_genres_genre_id ON track_genres(genre_id);

-- Tối ưu bảng `quick_playlist_items` (bảng nối playlist và track)
CREATE INDEX IF NOT EXISTS idx_quick_playlist_items_track_id ON quick_playlist_items(track_id);

-- Tối ưu bảng `ingestion_jobs` (rất quan trọng cho worker)
CREATE INDEX IF NOT EXISTS idx_ingestion_jobs_status ON ingestion_jobs(status);

-- Composite indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_tracks_status_created ON tracks(status, created_at);
CREATE INDEX IF NOT EXISTS idx_tracks_source ON tracks(source_type, source_ref(255));

-- Fulltext index for better search performance
CREATE FULLTEXT INDEX IF NOT EXISTS idx_tracks_title_ft ON tracks(title);
