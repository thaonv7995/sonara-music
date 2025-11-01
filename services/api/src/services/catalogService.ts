import type { RowDataPacket } from 'mysql2';
import { pool } from '../db/pool.js';

export interface CatalogItem {
  id: number;
  name: string;
}

export interface AlbumItem {
  id: number;
  title: string;
  coverKey: string | null;
  releaseYear: number | null;
}

const normalizeQuery = (query?: string) => query?.trim().toLowerCase();

export async function listArtists(query?: string, limit = 25, page = 1): Promise<{ items: CatalogItem[]; total: number }> {
  const normalized = normalizeQuery(query);
  const like = normalized ? `%${normalized}%` : '%';
  const offset = (page - 1) * limit;

  const whereClauses: string[] = [];
  const params: unknown[] = [];

  if (normalized) {
    whereClauses.push('LOWER(name) LIKE ?');
    params.push(like);
  }

  const whereSql = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) as total FROM artists ${whereSql}`,
    params
  );
  const total = (countRows[0]?.total as number) ?? 0;

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, name
     FROM artists
     ${whereSql}
     ORDER BY name
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );
  return { items: rows.map((row) => ({ id: row.id as number, name: row.name as string })), total };
}

export async function listGenres(limit = 50, page = 1): Promise<{ items: CatalogItem[]; total: number }> {
  const offset = (page - 1) * limit;

  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) as total FROM genres`
  );
  const total = (countRows[0]?.total as number) ?? 0;

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, name
     FROM genres
     ORDER BY name
     LIMIT ? OFFSET ?`,
    [limit, offset]
  );
  return { items: rows.map((row) => ({ id: row.id as number, name: row.name as string })), total };
}

export async function listAlbums(query?: string, limit = 25, page = 1): Promise<{ items: AlbumItem[]; total: number }> {
  const normalized = normalizeQuery(query);
  const like = normalized ? `%${normalized}%` : '%';
  const offset = (page - 1) * limit;

  const whereClauses: string[] = [];
  const params: unknown[] = [];

  if (normalized) {
    whereClauses.push('LOWER(title) LIKE ?');
    params.push(like);
  }

  const whereSql = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) as total FROM albums ${whereSql}`,
    params
  );
  const total = (countRows[0]?.total as number) ?? 0;

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, title, release_year, cover_key
     FROM albums
     ${whereSql}
     ORDER BY title
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );
  return { items: rows.map((row) => ({
    id: row.id as number,
    title: row.title as string,
    releaseYear: row.release_year ?? null,
    coverKey: row.cover_key ?? null
  })), total };
}
