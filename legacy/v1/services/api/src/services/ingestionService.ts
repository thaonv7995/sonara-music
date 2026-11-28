import type { RowDataPacket } from 'mysql2';
import type { ResultSetHeader } from 'mysql2/promise';
import { pool } from '../db/pool.js';

export type IngestionJobStatus = 'queued' | 'processing' | 'done' | 'failed';
export type IngestionJobType = 'upload' | 'rss_import' | 'catalog_import' | 'embed_only' | 'mix_tracks';

export interface IngestionJob {
  id: number;
  type: IngestionJobType;
  payload: Record<string, unknown>;
  status: IngestionJobStatus;
  errMsg: string | null;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

const mapJob = (row: RowDataPacket): IngestionJob => ({
  id: row.id as number,
  type: row.type as IngestionJobType,
  payload: typeof row.payload_json === 'string' ? JSON.parse(row.payload_json) : row.payload_json,
  status: row.status as IngestionJobStatus,
  errMsg: row.err_msg ?? null,
  createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : (row.created_at as string),
  updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : (row.updated_at as string),
  startedAt: row.started_at instanceof Date ? row.started_at.toISOString() : row.started_at ?? null,
  finishedAt: row.finished_at instanceof Date ? row.finished_at.toISOString() : row.finished_at ?? null
});

export async function enqueueIngestionJob(type: IngestionJobType, payload: Record<string, unknown>): Promise<number> {
  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO ingestion_jobs (type, payload_json, status)
     VALUES (?, ?, 'queued')`,
    [type, JSON.stringify(payload)]
  );
  return result.insertId;
}

export async function findActiveJobForTrack(trackId: number): Promise<IngestionJob | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT *
     FROM ingestion_jobs
     WHERE JSON_UNQUOTE(JSON_EXTRACT(payload_json, '$.trackId')) = ?
       AND status IN ('queued', 'processing')
     ORDER BY created_at DESC
     LIMIT 1`,
    [String(trackId)]
  );
  if (rows.length === 0) return null;
  return mapJob(rows[0]);
}

export async function getJobById(id: number): Promise<IngestionJob | null> {
  const [[row]] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM ingestion_jobs WHERE id = ? LIMIT 1',
    [id]
  );
  return row ? mapJob(row) : null;
}

export interface IngestionJobListItem extends IngestionJob {
  trackId: number | null;
  trackTitle: string | null;
  trackStatus: string | null;
}

export async function listRecentJobs(limit = 20, offset = 0): Promise<IngestionJobListItem[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT j.*, JSON_UNQUOTE(JSON_EXTRACT(j.payload_json, '$.trackId')) AS payload_track_id,
            t.title AS track_title,
            t.status AS track_status
     FROM ingestion_jobs j
     LEFT JOIN tracks t ON t.id = CAST(JSON_UNQUOTE(JSON_EXTRACT(j.payload_json, '$.trackId')) AS UNSIGNED)
     ORDER BY j.created_at DESC
     LIMIT ? OFFSET ?`,
    [limit, offset]
  );
  return rows.map((row) => ({
    ...mapJob(row),
    trackId: row.payload_track_id ? Number(row.payload_track_id) : null,
    trackTitle: (row.track_title as string) ?? null,
    trackStatus: (row.track_status as string) ?? null
  }));
}
