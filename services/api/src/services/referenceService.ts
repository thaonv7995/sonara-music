import type { PoolConnection } from 'mysql2/promise';
import type { RowDataPacket } from 'mysql2';
import { pool } from '../db/pool.js';
import { logger } from '../utils/logger.js';

const UNKNOWN_ARTIST = 'Unknown Artist';
const UNKNOWN_GENRE = 'Unknown';
const UNKNOWN_ALBUM = 'Unknown Album';

async function ensureArtist(conn: PoolConnection) {
  const [rows] = await conn.query<RowDataPacket[]>('SELECT id FROM artists WHERE name = ? LIMIT 1', [UNKNOWN_ARTIST]);
  if (rows.length === 0) {
    await conn.query('INSERT INTO artists (name) VALUES (?)', [UNKNOWN_ARTIST]);
  }
}

async function ensureGenre(conn: PoolConnection) {
  const [rows] = await conn.query<RowDataPacket[]>('SELECT id FROM genres WHERE name = ? LIMIT 1', [UNKNOWN_GENRE]);
  if (rows.length === 0) {
    await conn.query('INSERT INTO genres (name) VALUES (?)', [UNKNOWN_GENRE]);
  }
}

async function ensureAlbum(conn: PoolConnection) {
  const [rows] = await conn.query<RowDataPacket[]>('SELECT id FROM albums WHERE title = ? LIMIT 1', [UNKNOWN_ALBUM]);
  if (rows.length === 0) {
    await conn.query('INSERT INTO albums (title) VALUES (?)', [UNKNOWN_ALBUM]);
  }
}

export async function ensureReferenceData(): Promise<void> {
  let conn: PoolConnection | undefined;
  try {
    conn = await pool.getConnection();
    await ensureArtist(conn);
    await ensureGenre(conn);
    await ensureAlbum(conn);
  } catch (error) {
    logger.error({ error }, 'failed to ensure reference data');
    throw error;
  } finally {
    conn?.release();
  }
}

let unknownIdsCache: { artistId: number; genreId: number; albumId: number } | null = null;

export async function getUnknownIds() {
  if (unknownIdsCache) {
    return unknownIdsCache;
  }

  const conn = await pool.getConnection();
  try {
    const [[artist]] = await conn.query<RowDataPacket[]>('SELECT id FROM artists WHERE name = ? LIMIT 1', [UNKNOWN_ARTIST]);
    const [[genre]] = await conn.query<RowDataPacket[]>('SELECT id FROM genres WHERE name = ? LIMIT 1', [UNKNOWN_GENRE]);
    const [[album]] = await conn.query<RowDataPacket[]>('SELECT id FROM albums WHERE title = ? LIMIT 1', [UNKNOWN_ALBUM]);
    unknownIdsCache = {
      artistId: (artist as RowDataPacket).id as number,
      genreId: (genre as RowDataPacket).id as number,
      albumId: (album as RowDataPacket).id as number
    };
    return unknownIdsCache;
  } finally {
    conn.release();
  }
}
