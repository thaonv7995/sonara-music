/**
 * Playlist Service
 * Manages user playlists and playlist tracks
 */

import { pool } from '../db/pool.js';
import type { RowDataPacket, ResultSetHeader } from 'mysql2';
import { Errors } from '../utils/errors.js';

export interface Playlist {
  id: number;
  title: string;
  description: string | null;
  coverKey: string | null;
  isPublic: boolean;
  createdAt: string;
  updatedAt: string;
  trackCount?: number;
}

export interface PlaylistTrack {
  id: number;
  playlistId: number;
  trackId: number;
  position: number;
  addedAt: string;
  track?: any; // Full track details
}

export interface CreatePlaylistInput {
  title: string;
  description?: string;
  isPublic?: boolean;
}

export interface UpdatePlaylistInput {
  title?: string;
  description?: string;
  coverKey?: string;
  isPublic?: boolean;
}

/**
 * Create a new playlist
 */
export async function createPlaylist(input: CreatePlaylistInput): Promise<number> {
  const { title, description, isPublic = true } = input;

  const [result] = await pool.query<ResultSetHeader>(
    'INSERT INTO playlists (title, description, is_public) VALUES (?, ?, ?)',
    [title, description || null, isPublic]
  );

  return result.insertId;
}

/**
 * Get playlist by ID
 */
export async function getPlaylistById(id: number): Promise<Playlist | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
      p.*,
      COUNT(pt.id) as trackCount
    FROM playlists p
    LEFT JOIN playlist_tracks pt ON p.id = pt.playlist_id
    WHERE p.id = ?
    GROUP BY p.id`,
    [id]
  );

  if (rows.length === 0) return null;

  const row = rows[0];
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    coverKey: row.cover_key,
    isPublic: Boolean(row.is_public),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    trackCount: Number(row.trackCount)
  };
}

/**
 * List playlists with pagination
 */
export async function listPlaylists(
  filters: {
    isPublic?: boolean;
    page?: number;
    limit?: number;
  } = {}
): Promise<{ items: Playlist[]; total: number; page: number; limit: number }> {
  const page = filters.page || 1;
  const limit = Math.min(filters.limit || 20, 100);
  const offset = (page - 1) * limit;

  let whereClause = '';
  const params: any[] = [];

  if (filters.isPublic !== undefined) {
    whereClause = 'WHERE p.is_public = ?';
    params.push(filters.isPublic);
  }

  // Get total count
  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) as total FROM playlists p ${whereClause}`,
    params
  );
  const total = countRows[0].total;

  // Get playlists
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
      p.*,
      COUNT(pt.id) as trackCount
    FROM playlists p
    LEFT JOIN playlist_tracks pt ON p.id = pt.playlist_id
    ${whereClause}
    GROUP BY p.id
    ORDER BY p.updated_at DESC
    LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const items = rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    coverKey: row.cover_key,
    isPublic: Boolean(row.is_public),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    trackCount: Number(row.trackCount)
  }));

  return { items, total, page, limit };
}

/**
 * Update playlist
 */
export async function updatePlaylist(
  id: number,
  input: UpdatePlaylistInput
): Promise<Playlist | null> {
  const updates: string[] = [];
  const params: any[] = [];

  if (input.title !== undefined) {
    updates.push('title = ?');
    params.push(input.title);
  }
  if (input.description !== undefined) {
    updates.push('description = ?');
    params.push(input.description || null);
  }
  if (input.coverKey !== undefined) {
    updates.push('cover_key = ?');
    params.push(input.coverKey || null);
  }
  if (input.isPublic !== undefined) {
    updates.push('is_public = ?');
    params.push(input.isPublic);
  }

  if (updates.length === 0) {
    return getPlaylistById(id);
  }

  params.push(id);

  await pool.query(
    `UPDATE playlists SET ${updates.join(', ')} WHERE id = ?`,
    params
  );

  return getPlaylistById(id);
}

/**
 * Delete playlist
 */
export async function deletePlaylist(id: number): Promise<void> {
  await pool.query('DELETE FROM playlists WHERE id = ?', [id]);
}

/**
 * Get tracks in playlist
 */
export async function getPlaylistTracks(playlistId: number): Promise<PlaylistTrack[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
      pt.*,
      t.id as track_id,
      t.title as track_title,
      t.duration_sec,
      t.status as track_status,
      t.hls_master_key
    FROM playlist_tracks pt
    INNER JOIN tracks t ON pt.track_id = t.id
    WHERE pt.playlist_id = ?
    ORDER BY pt.position ASC`,
    [playlistId]
  );

  return rows.map((row) => ({
    id: row.id,
    playlistId: row.playlist_id,
    trackId: row.track_id,
    position: row.position,
    addedAt: row.added_at,
    track: {
      id: row.track_id,
      title: row.track_title,
      durationSec: row.duration_sec,
      status: row.track_status,
      hlsMasterKey: row.hls_master_key
    }
  }));
}

/**
 * Add track to playlist
 */
export async function addTrackToPlaylist(
  playlistId: number,
  trackId: number
): Promise<void> {
  // Check if track already in playlist
  const [existing] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?',
    [playlistId, trackId]
  );

  if (existing.length > 0) {
    throw Errors.conflict('Track already in playlist');
  }

  // Get max position
  const [maxPos] = await pool.query<RowDataPacket[]>(
    'SELECT COALESCE(MAX(position), -1) as maxPos FROM playlist_tracks WHERE playlist_id = ?',
    [playlistId]
  );

  const nextPosition = maxPos[0].maxPos + 1;

  await pool.query(
    'INSERT INTO playlist_tracks (playlist_id, track_id, position) VALUES (?, ?, ?)',
    [playlistId, trackId, nextPosition]
  );
}

/**
 * Remove track from playlist
 */
export async function removeTrackFromPlaylist(
  playlistId: number,
  trackId: number
): Promise<void> {
  const [result] = await pool.query<ResultSetHeader>(
    'DELETE FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?',
    [playlistId, trackId]
  );

  if (result.affectedRows === 0) {
    throw Errors.notFound('Track not found in playlist');
  }

  // Reorder remaining tracks
  await pool.query(
    `UPDATE playlist_tracks pt
    INNER JOIN (
      SELECT id, ROW_NUMBER() OVER (ORDER BY position) - 1 as new_position
      FROM playlist_tracks
      WHERE playlist_id = ?
    ) AS ordered ON pt.id = ordered.id
    SET pt.position = ordered.new_position`,
    [playlistId]
  );
}

/**
 * Reorder tracks in playlist
 */
export async function reorderPlaylistTracks(
  playlistId: number,
  trackIds: number[]
): Promise<void> {
  // Verify all tracks belong to this playlist
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT track_id FROM playlist_tracks WHERE playlist_id = ?',
    [playlistId]
  );

  const existingTrackIds = new Set(rows.map((r) => r.track_id));
  const providedTrackIds = new Set(trackIds);

  if (existingTrackIds.size !== providedTrackIds.size ||
      ![...existingTrackIds].every(id => providedTrackIds.has(id))) {
    throw Errors.badRequest('Track IDs do not match playlist tracks');
  }

  // Update positions
  for (let i = 0; i < trackIds.length; i++) {
    await pool.query(
      'UPDATE playlist_tracks SET position = ? WHERE playlist_id = ? AND track_id = ?',
      [i, playlistId, trackIds[i]]
    );
  }
}
