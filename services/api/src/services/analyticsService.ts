/**
 * Analytics Service
 * Track play history, favorites, and provide stats
 */

import { pool } from '../db/pool.js';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';

export interface PlayEvent {
  trackId: number;
  durationPlayed?: number;
  completed?: boolean;
  source?: string;
}

export interface TrackStats {
  trackId: number;
  playCount: number;
  lastPlayedAt: string | null;
  firstPlayedAt: string | null;
  totalPlayDuration: number;
  completionRate: number;
  isFavorite?: boolean;
}

export interface PlayHistoryItem {
  id: number;
  trackId: number;
  playedAt: string;
  durationPlayed: number | null;
  completed: boolean;
  source: string | null;
  track?: any;
}

/**
 * Record a play event
 */
export async function recordPlay(event: PlayEvent): Promise<void> {
  const {
    trackId,
    durationPlayed = null,
    completed = false,
    source = 'web'
  } = event;

  await pool.query(
    `INSERT INTO play_history (track_id, duration_played, completed, source)
     VALUES (?, ?, ?, ?)`,
    [trackId, durationPlayed, completed, source]
  );
  // Trigger will automatically update track_stats
}

/**
 * Get track statistics
 */
export async function getTrackStats(trackId: number): Promise<TrackStats | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
      ts.*,
      EXISTS(SELECT 1 FROM favorites WHERE track_id = ts.track_id) as is_favorite
    FROM track_stats ts
    WHERE ts.track_id = ?`,
    [trackId]
  );

  if (rows.length === 0) {
    return null;
  }

  const row = rows[0];
  return {
    trackId: row.track_id,
    playCount: row.play_count,
    lastPlayedAt: row.last_played_at,
    firstPlayedAt: row.first_played_at,
    totalPlayDuration: Number(row.total_play_duration),
    completionRate: Number(row.completion_rate),
    isFavorite: Boolean(row.is_favorite)
  };
}

/**
 * Get popular tracks (most played)
 */
export async function getPopularTracks(
  limit: number = 20
): Promise<Array<TrackStats & { track: any }>> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
      ts.*,
      t.id as track_id,
      t.title,
      t.duration_sec,
      t.hls_master_key,
      t.status,
      EXISTS(SELECT 1 FROM favorites WHERE track_id = ts.track_id) as is_favorite
    FROM track_stats ts
    INNER JOIN tracks t ON ts.track_id = t.id
    WHERE t.status = 'ready'
    ORDER BY ts.play_count DESC
    LIMIT ?`,
    [limit]
  );

  return rows.map((row) => ({
    trackId: row.track_id,
    playCount: row.play_count,
    lastPlayedAt: row.last_played_at,
    firstPlayedAt: row.first_played_at,
    totalPlayDuration: Number(row.total_play_duration),
    completionRate: Number(row.completion_rate),
    isFavorite: Boolean(row.is_favorite),
    track: {
      id: row.track_id,
      title: row.title,
      durationSec: row.duration_sec,
      hlsMasterKey: row.hls_master_key,
      status: row.status
    }
  }));
}

/**
 * Get recently played tracks
 */
export async function getRecentlyPlayed(
  limit: number = 20
): Promise<PlayHistoryItem[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
      ph.*,
      t.id as track_id,
      t.title,
      t.duration_sec,
      t.hls_master_key,
      t.status
    FROM play_history ph
    INNER JOIN tracks t ON ph.track_id = t.id
    WHERE t.status = 'ready'
    ORDER BY ph.played_at DESC
    LIMIT ?`,
    [limit]
  );

  return rows.map((row) => ({
    id: row.id,
    trackId: row.track_id,
    playedAt: row.played_at,
    durationPlayed: row.duration_played,
    completed: Boolean(row.completed),
    source: row.source,
    track: {
      id: row.track_id,
      title: row.title,
      durationSec: row.duration_sec,
      hlsMasterKey: row.hls_master_key,
      status: row.status
    }
  }));
}

/**
 * Add track to favorites
 */
export async function addFavorite(trackId: number): Promise<void> {
  // Use INSERT IGNORE to prevent duplicates
  await pool.query(
    'INSERT IGNORE INTO favorites (track_id) VALUES (?)',
    [trackId]
  );
}

/**
 * Remove track from favorites
 */
export async function removeFavorite(trackId: number): Promise<void> {
  await pool.query(
    'DELETE FROM favorites WHERE track_id = ?',
    [trackId]
  );
}

/**
 * Check if track is favorited
 */
export async function isFavorite(trackId: number): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT 1 FROM favorites WHERE track_id = ? LIMIT 1',
    [trackId]
  );

  return rows.length > 0;
}

/**
 * Get all favorite tracks
 */
export async function getFavorites(
  limit: number = 50,
  offset: number = 0
): Promise<{ items: any[]; total: number }> {
  // Get total count
  const [countRows] = await pool.query<RowDataPacket[]>(
    'SELECT COUNT(*) as total FROM favorites'
  );
  const total = countRows[0].total;

  // Get favorites with track details
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
      f.*,
      t.id as track_id,
      t.title,
      t.duration_sec,
      t.hls_master_key,
      t.status,
      ts.play_count,
      ts.last_played_at
    FROM favorites f
    INNER JOIN tracks t ON f.track_id = t.id
    LEFT JOIN track_stats ts ON t.id = ts.track_id
    WHERE t.status = 'ready'
    ORDER BY f.favorited_at DESC
    LIMIT ? OFFSET ?`,
    [limit, offset]
  );

  const items = rows.map((row) => ({
    id: row.id,
    trackId: row.track_id,
    favoritedAt: row.favorited_at,
    track: {
      id: row.track_id,
      title: row.title,
      durationSec: row.duration_sec,
      hlsMasterKey: row.hls_master_key,
      status: row.status,
      playCount: row.play_count || 0,
      lastPlayedAt: row.last_played_at
    }
  }));

  return { items, total };
}

/**
 * Get listening statistics (overview)
 */
export async function getListeningStats(): Promise<{
  totalPlays: number;
  totalTracks: number;
  totalDuration: number;
  favoriteCount: number;
}> {
  const [statsRows] = await pool.query<RowDataPacket[]>(
    `SELECT
      (SELECT COUNT(*) FROM play_history) as total_plays,
      (SELECT COUNT(DISTINCT track_id) FROM track_stats) as total_tracks,
      (SELECT COALESCE(SUM(total_play_duration), 0) FROM track_stats) as total_duration,
      (SELECT COUNT(*) FROM favorites) as favorite_count`
  );

  const stats = statsRows[0];

  return {
    totalPlays: Number(stats.total_plays),
    totalTracks: Number(stats.total_tracks),
    totalDuration: Number(stats.total_duration),
    favoriteCount: Number(stats.favorite_count)
  };
}
