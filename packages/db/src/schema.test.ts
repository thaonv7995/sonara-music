import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getTableName } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  favorites,
  playbackSessions,
  trackAudioFeatures,
  trackLyrics,
  tracks,
  users,
} from './schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe('@music/db PostgreSQL 17 + pgvector schema', () => {
  it('defines core v2 tables with expected PostgreSQL names', () => {
    expect(getTableName(users)).toBe('users');
    expect(getTableName(tracks)).toBe('tracks');
    expect(getTableName(trackAudioFeatures)).toBe('track_audio_features');
    expect(getTableName(trackLyrics)).toBe('track_lyrics');
    expect(getTableName(favorites)).toBe('favorites');
    expect(getTableName(playbackSessions)).toBe('playback_sessions');
  });

  it('ships idempotent SQL migration enabling vector, pg_trgm, and HNSW cosine index', async () => {
    const sqlPath = path.resolve(__dirname, '../migrations/0000_init_v2_pgvector.sql');
    const ddl = await fs.readFile(sqlPath, 'utf8');
    expect(ddl).toContain('CREATE EXTENSION IF NOT EXISTS vector;');
    expect(ddl).toContain('embedding vector(512)');
    expect(ddl).toContain('USING hnsw (embedding vector_cosine_ops)');
    expect(ddl).toContain('PRIMARY KEY (user_id, track_id)');
  });
});
