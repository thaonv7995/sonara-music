import path from 'node:path';
import type { RowDataPacket } from 'mysql2';
import type { ResultSetHeader } from 'mysql2/promise';
import { pool, withTransaction } from '../db/pool.js';
import { getUnknownIds } from './referenceService.js';

export type TrackStatus = 'pending' | 'ready' | 'blocked';
export type TrackSourceType = 'upload' | 'rss' | 'catalog' | 'embed';

export interface TrackArtist {
  id: number;
  name: string;
  role: string;
}

export interface TrackGenre {
  id: number;
  name: string;
}

export interface TrackAlbum {
  id: number | null;
  title: string | null;
  coverKey: string | null;
}

export interface TrackPlayback {
  type: 'hls' | 'external';
  url: string;
}

export interface TrackDetail {
  id: number;
  title: string;
  userId: number | null; // Owner of the track
  album: TrackAlbum;
  artists: TrackArtist[];
  genres: TrackGenre[];
  releaseYear: number | null;
  durationSec: number | null;
  bpm: number | null;
  keySignature: string | null;
  energy: number | null;
  status: TrackStatus;
  sourceType: TrackSourceType;
  sourceRef: string | null;
  bitrateDefault: number;
  masterKey: string | null;
  hlsMasterKey: string | null;
  playback?: TrackPlayback;
  createdAt: string;
  updatedAt: string;
}

export interface TrackFilters {
  query?: string;
  genreId?: number;
  artistId?: number;
  year?: number;
  minBPM?: number;
  maxBPM?: number;
  keySignature?: string;
  minEnergy?: number;
  maxEnergy?: number;
  userId?: number; // Filter tracks by owner
  limit?: number;
  page?: number;
  sortBy?: 'createdAt' | 'title' | 'random' | 'playCount' | 'energy';
  sortOrder?: 'asc' | 'desc';
}

export interface CreateTrackShellInput {
  title: string;
  sourceType: TrackSourceType;
  sourceRef?: string | null;
  albumId?: number | null;
  primaryArtistId?: number | null;
  releaseYear?: number | null;
  durationSec?: number | null;
  bitrateDefault?: number | null;
  artistRoles?: Array<{ id: number; role?: string }>;
  genreIds?: number[];
  userId?: number | null; // User who owns this track
}

export interface UpdateTrackMetadataInput {
  title?: string;
  albumId?: number | null;
  primaryArtistId?: number | null;
  releaseYear?: number | null;
  durationSec?: number | null;
  bitrateDefault?: number | null;
  artistRoles?: Array<{ id: number; role?: string }>;
  genreIds?: number[];
  status?: TrackStatus;
  sourceRef?: string | null;
}

const mapTrackRow = (row: RowDataPacket): TrackDetail => {
  const status = row.status as TrackStatus;
  return {
    id: row.id as number,
    title: row.title as string,
    userId: row.user_id ?? null,
    album: {
      id: row.album_id ? (row.album_id as number) : null,
      title: row.album_title ?? null,
      coverKey: row.cover_key ?? null
    },
    artists: [],
    genres: [],
    releaseYear: row.release_year ?? null,
    durationSec: row.duration_sec ?? null,
    bpm: row.bpm ?? null,
    keySignature: row.key_signature ?? null,
    energy: row.energy ?? null,
    status,
    sourceType: row.source_type as TrackSourceType,
    sourceRef: row.source_ref ?? null,
    bitrateDefault: row.bitrate_default ?? 128,
    masterKey: row.master_key ?? null,
    hlsMasterKey: row.hls_master_key ?? null,
    playback: (() => {
      if (status !== 'ready') return undefined;
      if (row.hls_master_key) {
        const hlsKey = row.hls_master_key as string;
        const manifest = path.posix.basename(hlsKey);
        return { type: 'hls', url: `/api/v1/tracks/${row.id}/hls/${manifest}` };
      }
      if (row.source_type === 'embed' && row.source_ref) {
        return { type: 'external', url: row.source_ref as string };
      }
      return undefined;
    })(),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : (row.created_at as string),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : (row.updated_at as string)
  };
};

export async function getTrackById(id: number): Promise<TrackDetail | null> {
  // Optimized: Single query with JOINs instead of N+1 queries
  const sql = `
    SELECT
      t.*,
      a.title AS album_title,
      a.cover_key,
      pa.name AS primary_artist_name,
      GROUP_CONCAT(DISTINCT ar.id ORDER BY CASE WHEN ta.role = 'primary' THEN 0 ELSE 1 END, ar.name SEPARATOR ',') as artist_ids,
      GROUP_CONCAT(DISTINCT ar.name ORDER BY CASE WHEN ta.role = 'primary' THEN 0 ELSE 1 END, ar.name SEPARATOR ',') as artist_names,
      GROUP_CONCAT(DISTINCT ta.role ORDER BY CASE WHEN ta.role = 'primary' THEN 0 ELSE 1 END, ar.name SEPARATOR ',') as artist_roles,
      GROUP_CONCAT(DISTINCT g.id ORDER BY g.name SEPARATOR ',') as genre_ids,
      GROUP_CONCAT(DISTINCT g.name ORDER BY g.name SEPARATOR ',') as genre_names
    FROM tracks t
    LEFT JOIN albums a ON t.album_id = a.id
    LEFT JOIN artists pa ON t.primary_artist_id = pa.id
    LEFT JOIN track_artists ta ON t.id = ta.track_id
    LEFT JOIN artists ar ON ta.artist_id = ar.id
    LEFT JOIN track_genres tg ON t.id = tg.track_id
    LEFT JOIN genres g ON tg.genre_id = g.id
    WHERE t.id = ?
    GROUP BY t.id
    LIMIT 1
  `;

  const [[row]] = await pool.query<RowDataPacket[]>(sql, [id]);
  if (!row) return null;

  const track = mapTrackRow(row);

  // Parse artists from GROUP_CONCAT
  const artistIds = row.artist_ids ? String(row.artist_ids).split(',') : [];
  const artistNames = row.artist_names ? String(row.artist_names).split(',') : [];
  const artistRoles = row.artist_roles ? String(row.artist_roles).split(',') : [];

  if (artistIds.length > 0 && artistIds[0]) {
    track.artists = artistIds.map((id: string, index: number) => ({
      id: Number(id),
      name: artistNames[index] || 'Unknown',
      role: artistRoles[index] || 'primary'
    }));
  } else if (row.primary_artist_id) {
    // Fallback to primary artist if no track_artists relationships
    track.artists = [
      {
        id: row.primary_artist_id as number,
        name: row.primary_artist_name ?? 'Unknown Artist',
        role: 'primary'
      }
    ];
  }

  // Parse genres from GROUP_CONCAT
  const genreIds = row.genre_ids ? String(row.genre_ids).split(',') : [];
  const genreNames = row.genre_names ? String(row.genre_names).split(',') : [];

  if (genreIds.length > 0 && genreIds[0]) {
    track.genres = genreIds.map((id: string, index: number) => ({
      id: Number(id),
      name: genreNames[index] || 'Unknown'
    }));
  }

  return track;
}

export async function listTracks(filters: TrackFilters) {
  const limit = Math.min(filters.limit ?? 25, 200); // Increased limit
  const page = filters.page && filters.page > 0 ? filters.page : 1;
  const offset = (page - 1) * limit;

  const whereClauses: string[] = [];
  const params: unknown[] = [];

  if (filters.query) {
    whereClauses.push('(' +
      'LOWER(t.title) LIKE ? OR ' +
      'EXISTS (SELECT 1 FROM track_artists ta2 JOIN artists ar2 ON ta2.artist_id = ar2.id WHERE ta2.track_id = t.id AND LOWER(ar2.name) LIKE ?) OR ' +
      'EXISTS (SELECT 1 FROM albums a2 WHERE a2.id = t.album_id AND LOWER(a2.title) LIKE ?)' +
    ')');
    const q = `%${filters.query.toLowerCase()}%`;
    params.push(q, q, q);
  }

  if (filters.genreId) {
    whereClauses.push('EXISTS (SELECT 1 FROM track_genres tg WHERE tg.track_id = t.id AND tg.genre_id = ?)');
    params.push(filters.genreId);
  }

  if (filters.artistId) {
    whereClauses.push('EXISTS (SELECT 1 FROM track_artists ta WHERE ta.track_id = t.id AND ta.artist_id = ?)');
    params.push(filters.artistId);
  }

  if (filters.year) {
    whereClauses.push('t.release_year = ?');
    params.push(filters.year);
  }

  // Enhanced search filters
  if (filters.minBPM) {
    whereClauses.push('t.bpm >= ?');
    params.push(filters.minBPM);
  }

  if (filters.maxBPM) {
    whereClauses.push('t.bpm <= ?');
    params.push(filters.maxBPM);
  }

  if (filters.keySignature) {
    whereClauses.push('t.key_signature = ?');
    params.push(filters.keySignature);
  }

  if (filters.minEnergy !== undefined) {
    whereClauses.push('t.energy >= ?');
    params.push(filters.minEnergy);
  }

  if (filters.maxEnergy !== undefined) {
    whereClauses.push('t.energy <= ?');
    params.push(filters.maxEnergy);
  }

  // Filter by user ownership
  if (filters.userId !== undefined) {
    whereClauses.push('t.user_id = ?');
    params.push(filters.userId);
  }

  const whereSql = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) as total FROM tracks t ${whereSql}`,
    params
  );
  const total = (countRows[0]?.total as number) ?? 0;

  let orderBy = 'ORDER BY t.created_at DESC';
  if (filters.sortBy) {
    const order = filters.sortOrder === 'asc' ? 'ASC' : 'DESC';
    if (filters.sortBy === 'title') {
      orderBy = `ORDER BY t.title ${order}`;
    } else if (filters.sortBy === 'createdAt') {
      orderBy = `ORDER BY t.created_at ${order}`;
    } else if (filters.sortBy === 'random') {
      orderBy = 'ORDER BY RAND()';
    }
  }

  const sql = `
    SELECT
      t.*,
      a.title AS album_title,
      a.cover_key,
      GROUP_CONCAT(DISTINCT ar.id ORDER BY ar.name SEPARATOR ',') as artist_ids,
      GROUP_CONCAT(DISTINCT ar.name ORDER BY ar.name SEPARATOR ',') as artist_names,
      GROUP_CONCAT(DISTINCT ta.role ORDER BY ar.name SEPARATOR ',') as artist_roles,
      GROUP_CONCAT(DISTINCT g.id ORDER BY g.name SEPARATOR ',') as genre_ids,
      GROUP_CONCAT(DISTINCT g.name ORDER BY g.name SEPARATOR ',') as genre_names
    FROM tracks t
    LEFT JOIN albums a ON t.album_id = a.id
    LEFT JOIN track_artists ta ON t.id = ta.track_id
    LEFT JOIN artists ar ON ta.artist_id = ar.id
    LEFT JOIN track_genres tg ON t.id = tg.track_id
    LEFT JOIN genres g ON tg.genre_id = g.id
    ${whereSql}
    GROUP BY t.id
    ${orderBy}
    LIMIT ? OFFSET ?
  `;

  const [rows] = await pool.query<RowDataPacket[]>(sql, [...params, limit, offset]);

  const items: TrackDetail[] = rows.map(row => {
    const track = mapTrackRow(row);
    
    const artistIds = row.artist_ids?.split(',') ?? [];
    const artistNames = row.artist_names?.split(',') ?? [];
    const artistRoles = row.artist_roles?.split(',') ?? [];
    if (artistIds.length > 0 && artistIds[0] !== null) {
      track.artists = artistIds.map((id: string, index: number) => ({
        id: Number(id),
        name: artistNames[index],
        role: artistRoles[index]
      }));
    }

    const genreIds = row.genre_ids?.split(',') ?? [];
    const genreNames = row.genre_names?.split(',') ?? [];
    if (genreIds.length > 0 && genreIds[0] !== null) {
      track.genres = genreIds.map((id: string, index: number) => ({
        id: Number(id),
        name: genreNames[index]
      }));
    }
    
    return track;
  });

  return {
    items,
    total,
    limit,
    page
  };
}

export async function createTrackShell(input: CreateTrackShellInput): Promise<number> {
  const unknownIds = await getUnknownIds();
  const artistRoles = input.artistRoles && input.artistRoles.length > 0
    ? input.artistRoles
    : [
        {
          id: input.primaryArtistId ?? unknownIds.artistId,
          role: 'primary'
        }
      ];
  const genres = input.genreIds && input.genreIds.length > 0 ? input.genreIds : [unknownIds.genreId];

  return withTransaction(async (conn) => {
    const [result] = await conn.query<ResultSetHeader>(
      `INSERT INTO tracks
        (user_id, title, album_id, primary_artist_id, release_year, duration_sec, status, source_type, source_ref, master_key, hls_master_key, bitrate_default)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, NULL, NULL, ?)`
        , [
          input.userId ?? null,
          input.title,
          input.albumId ?? unknownIds.albumId,
          input.primaryArtistId ?? unknownIds.artistId,
          input.releaseYear ?? null,
          input.durationSec ?? null,
          input.sourceType,
          input.sourceRef ?? null,
          input.bitrateDefault ?? 128
        ]
    );
    const trackId = result.insertId;

    await conn.query('DELETE FROM track_artists WHERE track_id = ?', [trackId]);
    for (const artist of artistRoles) {
      await conn.query(
        'INSERT INTO track_artists (track_id, artist_id, role) VALUES (?, ?, ?)',
        [trackId, artist.id, artist.role ?? 'primary']
      );
    }

    await conn.query('DELETE FROM track_genres WHERE track_id = ?', [trackId]);
    for (const genreId of genres) {
      await conn.query('INSERT INTO track_genres (track_id, genre_id) VALUES (?, ?)', [trackId, genreId]);
    }

    return trackId;
  });
}

export async function findTrackBySource(sourceType: TrackSourceType, sourceRef: string): Promise<TrackDetail | null> {
  const [[row]] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM tracks WHERE source_type = ? AND source_ref = ? LIMIT 1',
    [sourceType, sourceRef]
  );
  if (!row) return null;
  return getTrackById(row.id as number);
}

export async function findTrackByYoutubeVideoId(videoId: string): Promise<TrackDetail | null> {
  if (!videoId) return null;
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id
       FROM tracks
      WHERE source_type = 'embed'
        AND source_ref LIKE ?
      ORDER BY
        CASE
          WHEN source_ref = ? THEN 0
          WHEN source_ref = ? THEN 1
          ELSE 2
        END
      LIMIT 1`,
    [`%${videoId}%`, `yt:${videoId}`, videoId]
  );
  if (!rows.length) return null;
  return getTrackById(rows[0].id as number);
}

export async function resetTrackForIngestion(trackId: number): Promise<void> {
  await pool.query(
    'UPDATE tracks SET status = \'pending\', updated_at = NOW() WHERE id = ?',
    [trackId]
  );
}

export async function updateTrackMetadata(id: number, input: UpdateTrackMetadataInput): Promise<TrackDetail | null> {
  await withTransaction(async (conn) => {
    const fields: string[] = [];
    const params: unknown[] = [];

    if (typeof input.title === 'string') {
      fields.push('title = ?');
      params.push(input.title);
    }
    if (input.albumId !== undefined) {
      fields.push('album_id = ?');
      params.push(input.albumId);
    }
    if (input.primaryArtistId !== undefined) {
      fields.push('primary_artist_id = ?');
      params.push(input.primaryArtistId);
    }
    if (input.releaseYear !== undefined) {
      fields.push('release_year = ?');
      params.push(input.releaseYear);
    }
    if (input.durationSec !== undefined) {
      fields.push('duration_sec = ?');
      params.push(input.durationSec);
    }
    if (input.bitrateDefault !== undefined) {
      fields.push('bitrate_default = ?');
      params.push(input.bitrateDefault);
    }
    if (input.status !== undefined) {
      fields.push('status = ?');
      params.push(input.status);
    }
    if (input.sourceRef !== undefined) {
      fields.push('source_ref = ?');
      params.push(input.sourceRef);
    }

    if (fields.length > 0) {
      params.push(id);
      await conn.query(`UPDATE tracks SET ${fields.join(', ')} WHERE id = ?`, params);
    }

    if (input.artistRoles) {
      await conn.query('DELETE FROM track_artists WHERE track_id = ?', [id]);
      for (const artist of input.artistRoles) {
        await conn.query(
          'INSERT INTO track_artists (track_id, artist_id, role) VALUES (?, ?, ?)',
          [id, artist.id, artist.role ?? 'primary']
        );
      }
    }

    if (input.genreIds) {
      await conn.query('DELETE FROM track_genres WHERE track_id = ?', [id]);
      for (const genreId of input.genreIds) {
        await conn.query('INSERT INTO track_genres (track_id, genre_id) VALUES (?, ?)', [id, genreId]);
      }
    }
  });

  return getTrackById(id);
}

export async function setTrackMasterKey(id: number, masterKey: string): Promise<void> {
  await pool.query('UPDATE tracks SET master_key = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [masterKey, id]);
}

export async function setTrackHlsKey(id: number, hlsKey: string, durationSec: number | null): Promise<void> {
  await pool.query(
    'UPDATE tracks SET hls_master_key = ?, status = ?, duration_sec = COALESCE(duration_sec, ?), updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    [hlsKey, 'ready', durationSec, id]
  );
}

export async function markTrackFailed(id: number, reason?: string): Promise<void> {
  await pool.query('UPDATE tracks SET status = ?, source_ref = COALESCE(source_ref, ?) WHERE id = ?', ['blocked', reason ?? null, id]);
}

export async function deleteTrack(id: number): Promise<void> {
  await withTransaction(async (conn) => {
    await conn.query('DELETE FROM track_artists WHERE track_id = ?', [id]);
    await conn.query('DELETE FROM track_genres WHERE track_id = ?', [id]);
    await conn.query('DELETE FROM tracks WHERE id = ?', [id]);
  });
}
