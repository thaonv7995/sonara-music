import { type PostgresJsDatabase, drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.js';

export { findOrCreateCatalogAlbum, findOrCreateCatalogArtist } from './catalog.js';
export * from './schema.js';
export { runPostgresMigrations } from './migrate.js';
export type Database = PostgresJsDatabase<typeof schema>;

export function createDatabaseClient(
  connectionString: string = process.env.DATABASE_URL ??
    'postgresql://music:music_secret@localhost:5432/personal_music_v2',
  options?: { max?: number },
): { db: Database; sqlClient: postgres.Sql } {
  const sqlClient = postgres(connectionString, {
    max: options?.max ?? 15,
    idle_timeout: 20,
    connect_timeout: 10,
  });
  const db = drizzle(sqlClient, { schema });
  return { db, sqlClient };
}
