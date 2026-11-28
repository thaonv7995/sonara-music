import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function runPostgresMigrations(databaseUrl?: string): Promise<void> {
  const url =
    databaseUrl ??
    process.env.DATABASE_URL ??
    'postgresql://music:music_secret@localhost:5432/personal_music_v2';

  const sql = postgres(url, { max: 1 });
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS _v2_migrations (
        name VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;

    const migrationsDir = path.resolve(__dirname, '../migrations');
    const entries = (await fs.readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();

    for (const fileName of entries) {
      const existing = await sql`SELECT name FROM _v2_migrations WHERE name = ${fileName}`;
      if (existing.length > 0) continue;

      const content = await fs.readFile(path.join(migrationsDir, fileName), 'utf8');
      await sql.begin(async (tx) => {
        await tx.unsafe(content);
        await tx.unsafe('INSERT INTO _v2_migrations (name) VALUES ($1)', [fileName]);
      });
      console.log(`[db] Applied migration: ${fileName}`);
    }
  } finally {
    await sql.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runPostgresMigrations()
    .then(() => {
      console.log('[db] All PostgreSQL 17 migrations completed.');
    })
    .catch((err) => {
      console.error('[db] Migration failed:', err);
      process.exit(1);
    });
}
