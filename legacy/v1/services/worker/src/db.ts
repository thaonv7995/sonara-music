import type { RowDataPacket } from 'mysql2';
import type { PoolConnection, ResultSetHeader } from 'mysql2/promise';
import mysql from 'mysql2/promise';
import { config } from './config.js';

export const pool = mysql.createPool({
  host: config.database.host,
  port: config.database.port,
  user: config.database.user,
  password: config.database.password,
  database: config.database.database,
  namedPlaceholders: false,
  connectionLimit: 10,
  queueLimit: 0 // No limit, or set a reasonable number to prevent indefinite queuing
});

export async function withTransaction<T>(fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

export type IngestionJobStatus = 'queued' | 'processing' | 'done' | 'failed';
export type IngestionJobType = 'upload' | 'rss_import' | 'catalog_import' | 'embed_only' | 'mix_tracks';

export interface IngestionJob {
  id: number;
  type: IngestionJobType;
  payload: Record<string, unknown>;
  status: IngestionJobStatus;
  errMsg: string | null;
  retryCount: number;
  lastAttemptedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
}

const mapJob = (row: RowDataPacket): IngestionJob => ({
  id: row.id as number,
  type: row.type as IngestionJobType,
  payload: (() => {
    try {
      return typeof row.payload_json === 'string' ? JSON.parse(row.payload_json) : row.payload_json;
    } catch (e) {
      console.error('Failed to parse payload_json:', e);
      return {}; // Return empty object or handle error as appropriate
    }
  })(),
  status: row.status as IngestionJobStatus,
  errMsg: row.err_msg ?? null,
  retryCount: (row.retry_count as number) ?? 0,
  lastAttemptedAt: row.last_attempted_at ? (row.last_attempted_at instanceof Date ? row.last_attempted_at : new Date(row.last_attempted_at)) : null,
  createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
  updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  startedAt: row.started_at ? (row.started_at instanceof Date ? row.started_at : new Date(row.started_at)) : null,
  finishedAt: row.finished_at ? (row.finished_at instanceof Date ? row.finished_at : new Date(row.finished_at)) : null
});

export async function reserveNextJob(): Promise<IngestionJob | null> {
  return withTransaction(async (conn) => {
    // Check if there's an active mixing job (only 1 mixing job at a time)
    const [activeMixRows] = await conn.query<RowDataPacket[]>(
      `SELECT COUNT(*) as count FROM ingestion_jobs
       WHERE type = 'mix_tracks' AND status = 'processing'`
    );
    const hasActiveMix = (activeMixRows[0]?.count ?? 0) > 0;
    
    // Try to query with retry_count first (if migration has been applied)
    let rows: RowDataPacket[];
    try {
      // If there's an active mixing job, exclude mix_tracks from selection
      const excludeMix = hasActiveMix ? " AND type != 'mix_tracks'" : '';
      
      [rows] = await conn.query<RowDataPacket[]>(
        `SELECT * FROM ingestion_jobs
         WHERE status = 'queued'${excludeMix}
         ORDER BY COALESCE(retry_count, 0) ASC, created_at ASC
         LIMIT 1
         FOR UPDATE`
      );
    } catch (error: any) {
      // If retry_count column doesn't exist, fallback to ordering by created_at only
      if (error?.code === 'ER_BAD_FIELD_ERROR' && error?.sqlMessage?.includes('retry_count')) {
        const excludeMix = hasActiveMix ? " AND type != 'mix_tracks'" : '';
        [rows] = await conn.query<RowDataPacket[]>(
          `SELECT * FROM ingestion_jobs
           WHERE status = 'queued'${excludeMix}
           ORDER BY created_at ASC
           LIMIT 1
           FOR UPDATE`
        );
      } else {
        throw error;
      }
    }
    if (rows.length === 0) {
      return null;
    }
    const jobRow = rows[0];
    await conn.query(
      'UPDATE ingestion_jobs SET status = ?, started_at = NOW(), updated_at = NOW() WHERE id = ?',
      ['processing', jobRow.id]
    );
    return mapJob(jobRow);
  });
}

export async function completeJob(id: number): Promise<void> {
  await pool.query(
    'UPDATE ingestion_jobs SET status = ?, finished_at = NOW(), updated_at = NOW() WHERE id = ?',
    ['done', id]
  );
}

const MAX_RETRIES = 3; // Maximum number of retry attempts

export async function failJob(id: number, message: string): Promise<void> {
  // Check if retry_count column exists by trying to select it
  let hasRetrySupport = false;
  try {
    await pool.query('SELECT retry_count FROM ingestion_jobs LIMIT 0');
    hasRetrySupport = true;
  } catch (error: any) {
    if (error?.code === 'ER_BAD_FIELD_ERROR' && error?.sqlMessage?.includes('retry_count')) {
      hasRetrySupport = false;
    } else {
      throw error;
    }
  }

  if (hasRetrySupport) {
    // Get current retry count
    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT retry_count FROM ingestion_jobs WHERE id = ?',
      [id]
    );

    if (rows.length === 0) {
      throw new Error(`Job ${id} not found`);
    }

    const currentRetryCount = (rows[0].retry_count as number) ?? 0;
    const newRetryCount = currentRetryCount + 1;

    if (newRetryCount <= MAX_RETRIES) {
      // Job can be retried - set back to queued with incremented retry count
      await pool.query(
        `UPDATE ingestion_jobs
         SET status = 'queued',
             err_msg = ?,
             retry_count = ?,
             last_attempted_at = NOW(),
             updated_at = NOW()
         WHERE id = ?`,
        [`Retry ${newRetryCount}/${MAX_RETRIES}: ${message.slice(0, 2000)}`, newRetryCount, id]
      );
    } else {
      // Max retries exceeded - permanently fail the job
      await pool.query(
        `UPDATE ingestion_jobs
         SET status = 'failed',
             err_msg = ?,
             finished_at = NOW(),
             updated_at = NOW()
         WHERE id = ?`,
        [`Failed after ${MAX_RETRIES} retries: ${message.slice(0, 2000)}`, id]
      );
    }
  } else {
    // Fallback: no retry support, just mark as failed
    await pool.query(
      `UPDATE ingestion_jobs
       SET status = 'failed',
           err_msg = ?,
           finished_at = NOW(),
           updated_at = NOW()
       WHERE id = ?`,
      [message.slice(0, 2000), id]
    );
  }
}

export interface TrackRow {
  id: number;
  title: string;
  albumId: number | null;
  primaryArtistId: number | null;
  releaseYear: number | null;
  durationSec: number | null;
  status: string;
  sourceType: string;
  sourceRef: string | null;
  masterKey: string | null;
  hlsMasterKey: string | null;
  bitrateDefault: number;
}

export async function getTrack(trackId: number): Promise<TrackRow | null> {
  const [[row]] = await pool.query<RowDataPacket[]>(
    'SELECT id, title, album_id, primary_artist_id, release_year, duration_sec, status, source_type, source_ref, master_key, hls_master_key, bitrate_default FROM tracks WHERE id = ? LIMIT 1',
    [trackId]
  );
  if (!row) return null;
  return {
    id: row.id as number,
    title: row.title as string,
    albumId: row.album_id ?? null,
    primaryArtistId: row.primary_artist_id ?? null,
    releaseYear: row.release_year ?? null,
    durationSec: row.duration_sec ?? null,
    status: row.status as string,
    sourceType: row.source_type as string,
    sourceRef: row.source_ref ?? null,
    masterKey: row.master_key ?? null,
    hlsMasterKey: row.hls_master_key ?? null,
    bitrateDefault: row.bitrate_default ?? 128
  };
}

export async function updateTrackReady(trackId: number, hlsKey: string, duration: number | null): Promise<void> {
  await pool.query(
    'UPDATE tracks SET hls_master_key = ?, status = \'ready\', duration_sec = ?, updated_at = NOW() WHERE id = ?',
    [hlsKey, duration, trackId]
  );
}

export async function markTrackBlocked(trackId: number, message: string): Promise<void> {
  await pool.query(
    'UPDATE tracks SET status = \'blocked\', updated_at = NOW(), source_ref = COALESCE(source_ref, ?) WHERE id = ?',
    [message.slice(0, 255), trackId]
  );
}

export async function markTrackExternalReady(trackId: number, url: string): Promise<void> {
  await pool.query(
    'UPDATE tracks SET status = \'ready\', source_ref = ?, updated_at = NOW() WHERE id = ?',
    [url, trackId]
  );
}

export async function updateTrackMasterKey(trackId: number, masterKey: string): Promise<void> {
  await pool.query(
    'UPDATE tracks SET master_key = ?, updated_at = NOW() WHERE id = ?',
    [masterKey, trackId]
  );
}

let unknownIdsCache: { artistId: number | undefined; genreId: number | undefined; albumId: number | undefined } | null = null;

async function getUnknownIds(conn: PoolConnection) {
  if (unknownIdsCache) {
    return unknownIdsCache;
  }

  const [[artist]] = await conn.query<RowDataPacket[]>(
    'SELECT id FROM artists WHERE name = ? LIMIT 1',
    ['Unknown Artist']
  );
  const [[genre]] = await conn.query<RowDataPacket[]>(
    'SELECT id FROM genres WHERE name = ? LIMIT 1',
    ['Unknown']
  );
  const [[album]] = await conn.query<RowDataPacket[]>(
    'SELECT id FROM albums WHERE title = ? LIMIT 1',
    ['Unknown Album']
  );
  unknownIdsCache = {
    artistId: artist?.id as number | undefined,
    genreId: genre?.id as number | undefined,
    albumId: album?.id as number | undefined
  };
  return unknownIdsCache;
}

async function findOrCreateArtist(conn: PoolConnection, name?: string) {
  if (!name) return null;
  const trimmed = name.trim();
  if (!trimmed) return null;
  
  const [result] = await conn.query<ResultSetHeader>(
    'INSERT INTO artists (name) VALUES (?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)',
    [trimmed]
  );
  return result.insertId;
}

async function findOrCreateGenre(conn: PoolConnection, name?: string) {
  if (!name) return null;
  const trimmed = name.trim();
  if (!trimmed) return null;

  const [result] = await conn.query<ResultSetHeader>(
    'INSERT INTO genres (name) VALUES (?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)',
    [trimmed]
  );
  return result.insertId;
}

async function findOrCreateAlbum(conn: PoolConnection, title?: string, releaseYear?: number | null) {
  if (!title) return null;
  const trimmed = title.trim();
  if (!trimmed) return null;

  const [result] = await conn.query<ResultSetHeader>(
    'INSERT INTO albums (title, release_year) VALUES (?, ?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id), release_year=COALESCE(release_year, VALUES(release_year)) ',
    [trimmed, releaseYear ?? null]
  );
  return result.insertId;
}

export interface MetadataUpdate {
  title?: string;
  artist?: string;
  album?: string;
  genres?: string[];
  releaseYear?: number | null;
}

export async function applyMetadata(trackId: number, metadata: MetadataUpdate): Promise<void> {
  if (!metadata.title && !metadata.artist && !metadata.album && (!metadata.genres || metadata.genres.length === 0) && metadata.releaseYear === undefined) {
    return;
  }
  await withTransaction(async (conn) => {
    const unknowns = await getUnknownIds(conn);
    let primaryArtistId = unknowns.artistId;
    if (metadata.artist) {
      primaryArtistId = (await findOrCreateArtist(conn, metadata.artist)) ?? unknowns.artistId;
    }

    let albumId = unknowns.albumId;
    if (metadata.album) {
      albumId = (await findOrCreateAlbum(conn, metadata.album, metadata.releaseYear ?? null)) ?? unknowns.albumId;
    }

    const genres = metadata.genres && metadata.genres.length > 0
      ? await Promise.all(metadata.genres.map((g) => findOrCreateGenre(conn, g)))
      : [];

    const fields: string[] = [];
    const params: unknown[] = [];

    if (metadata.title) {
      fields.push('title = ?');
      params.push(metadata.title.trim());
    }
    if (primaryArtistId) {
      fields.push('primary_artist_id = ?');
      params.push(primaryArtistId);
    }
    if (albumId) {
      fields.push('album_id = ?');
      params.push(albumId);
    }
    if (metadata.releaseYear !== undefined) {
      fields.push('release_year = ?');
      params.push(metadata.releaseYear);
    }

    if (fields.length > 0) {
      params.push(trackId);
      await conn.query(`UPDATE tracks SET ${fields.join(', ')}, updated_at = NOW() WHERE id = ?`, params);
    }

    if (primaryArtistId) {
      await conn.query('REPLACE INTO track_artists (track_id, artist_id, role) VALUES (?, ?, ?)', [trackId, primaryArtistId, 'primary']);
    }

    if (genres.length > 0) {
      await conn.query('DELETE FROM track_genres WHERE track_id = ?', [trackId]);
      for (const genreId of genres) {
        if (!genreId) continue;
        await conn.query('INSERT IGNORE INTO track_genres (track_id, genre_id) VALUES (?, ?)', [trackId, genreId]);
      }
    }
  });
}

// ============================================================================
// Mix-related database functions
// ============================================================================

export interface MixRow {
  id: number;
  title: string;
  status: 'pending' | 'processing' | 'ready' | 'failed';
  masterKey: string | null;
  hlsMasterKey: string | null;
  durationSec: number | null;
  bpm: number | null;
  keySignature: string | null;
  mixType: 'manual' | 'auto';
  createdBy: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MixTrackRow {
  mixId: number;
  trackId: number;
  segmentStart: number;
  segmentEnd: number | null;
  mixPosition: number;
  fadeIn: number;
  fadeOut: number;
  volume: number;
  orderIndex: number;
}

export async function getMix(mixId: number): Promise<MixRow | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM mixes WHERE id = ?',
    [mixId]
  );
  if (rows.length === 0) return null;
  const row = rows[0];
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    masterKey: row.master_key,
    hlsMasterKey: row.hls_master_key,
    durationSec: row.duration_sec,
    bpm: row.bpm,
    keySignature: row.key_signature,
    mixType: row.mix_type,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export async function getMixTracks(mixId: number): Promise<MixTrackRow[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM mix_tracks WHERE mix_id = ? ORDER BY order_index ASC',
    [mixId]
  );
  return rows.map(row => ({
    mixId: row.mix_id,
    trackId: row.track_id,
    segmentStart: Number(row.segment_start),
    segmentEnd: row.segment_end ? Number(row.segment_end) : null,
    mixPosition: Number(row.mix_position),
    fadeIn: Number(row.fade_in),
    fadeOut: Number(row.fade_out),
    volume: Number(row.volume),
    orderIndex: row.order_index
  }));
}

export async function updateMixStatus(mixId: number, status: MixRow['status']): Promise<void> {
  await pool.query(
    'UPDATE mixes SET status = ?, updated_at = NOW() WHERE id = ?',
    [status, mixId]
  );
}

export async function updateMixReady(
  mixId: number,
  masterKey: string,
  hlsKey: string,
  durationSec: number
): Promise<void> {
  await pool.query(
    'UPDATE mixes SET master_key = ?, hls_master_key = ?, duration_sec = ?, status = ?, updated_at = NOW() WHERE id = ?',
    [masterKey, hlsKey, durationSec, 'ready', mixId]
  );
}

export async function saveMixAnalysis(
  mixId: number,
  analysis: {
    bpmAnalysis?: any;
    keyAnalysis?: any;
    beatGrid?: any;
    harmonicCompatibility?: any;
    structureAnalysis?: any;
  }
): Promise<void> {
  await pool.query(
    `INSERT INTO mix_analysis (mix_id, bpm_analysis, key_analysis, beat_grid, harmonic_compatibility, structure_analysis)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       bpm_analysis = VALUES(bpm_analysis),
       key_analysis = VALUES(key_analysis),
       beat_grid = VALUES(beat_grid),
       harmonic_compatibility = VALUES(harmonic_compatibility),
       structure_analysis = VALUES(structure_analysis)`,
    [
      mixId,
      analysis.bpmAnalysis ? JSON.stringify(analysis.bpmAnalysis) : null,
      analysis.keyAnalysis ? JSON.stringify(analysis.keyAnalysis) : null,
      analysis.beatGrid ? JSON.stringify(analysis.beatGrid) : null,
      analysis.harmonicCompatibility ? JSON.stringify(analysis.harmonicCompatibility) : null,
      analysis.structureAnalysis ? JSON.stringify(analysis.structureAnalysis) : null
    ]
  );
}

/**
 * Check if there's an active mixing job running
 * Used for concurrency control (only 1 mixing job at a time)
 */
export async function hasActiveMixingJob(): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) as count FROM ingestion_jobs
     WHERE type = 'mix_tracks' AND status = 'processing'`,
    []
  );
  return (rows[0]?.count ?? 0) > 0;
}
