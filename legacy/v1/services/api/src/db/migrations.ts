import mysql from 'mysql2/promise';
import { pool } from './pool.js';
import { logger } from '../utils/logger.js';
import { readFileSync, existsSync, readdirSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Creates migrations table if it doesn't exist
 */
async function ensureMigrationsTable(conn: mysql.PoolConnection): Promise<void> {
  await conn.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

/**
 * Get list of applied migrations
 */
async function getAppliedMigrations(conn: mysql.PoolConnection): Promise<string[]> {
  const [rows] = await conn.query<mysql.RowDataPacket[]>(
    'SELECT version FROM schema_migrations ORDER BY version'
  );
  return rows.map(row => row.version as string);
}

/**
 * Mark a migration as applied
 */
async function markMigrationApplied(conn: mysql.PoolConnection, version: string): Promise<void> {
  await conn.query(
    'INSERT INTO schema_migrations (version) VALUES (?)',
    [version]
  );
}

/**
 * Get migration files from database/migrations directory
 */
function getMigrationFiles(): Array<{ version: string; file: string; path: string }> {
  // Try multiple possible paths (local dev vs Docker container)
  const possiblePaths = [
    join(__dirname, '../../../../database/migrations'), // From dist/db/migrations.js in container
    join(process.cwd(), 'database/migrations'), // From app root
    '/app/database/migrations' // Absolute path in Docker container
  ];
  
  let migrationsDir: string | null = null;
  for (const path of possiblePaths) {
    try {
      if (existsSync(path)) {
        migrationsDir = path;
        break;
      }
    } catch {
      // Continue to next path
    }
  }
  
  const files: Array<{ version: string; file: string; path: string }> = [];
  
  if (!migrationsDir) {
    logger.warn({ triedPaths: possiblePaths }, 'Could not find migrations directory');
    return files;
  }
  
  try {
    // Get all .sql files in migrations directory
    const migrationFiles = readdirSync(migrationsDir)
      .filter((file: string) => file.endsWith('.sql') && file !== 'README.md')
      .sort();
    
    for (const file of migrationFiles) {
      // Extract version from filename (e.g., "001_add_retry_count.sql" -> "001_add_retry_count")
      const version = file.replace('.sql', '');
      files.push({
        version,
        file,
        path: join(migrationsDir, file)
      });
    }
  } catch (error) {
    logger.warn({ error, migrationsDir }, 'Could not read migrations directory');
  }
  
  return files;
}

/**
 * Run a single migration file
 */
async function runMigration(conn: mysql.PoolConnection, migrationPath: string): Promise<void> {
  try {
    const sql = readFileSync(migrationPath, 'utf-8');
    // Remove comments (lines starting with --)
    const cleanedSql = sql
      .split('\n')
      .map(line => {
        const commentIndex = line.indexOf('--');
        if (commentIndex >= 0) {
          // Check if -- is inside a string (simple check)
          const beforeComment = line.substring(0, commentIndex);
          const quoteCount = (beforeComment.match(/'/g) || []).length;
          if (quoteCount % 2 === 0) {
            return line.substring(0, commentIndex).trim();
          }
        }
        return line.trim();
      })
      .filter(line => line.length > 0)
      .join('\n');
    
    // Split by semicolon and execute each statement
    const statements = cleanedSql
      .split(';')
      .map(s => s.trim())
      .filter(s => s.length > 0);
    
    for (const statement of statements) {
      if (statement.length > 0) {
        await conn.query(statement);
      }
    }
  } catch (error) {
    logger.error({ error, migrationPath }, 'Failed to run migration');
    throw error;
  }
}

/**
 * Run all pending migrations
 */
export async function runMigrations(): Promise<void> {
  let conn: mysql.PoolConnection | undefined;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();
    
    // Ensure migrations table exists
    await ensureMigrationsTable(conn);
    
    // Get applied and pending migrations
    const applied = await getAppliedMigrations(conn);
    const allMigrations = getMigrationFiles();
    const pending = allMigrations.filter(m => !applied.includes(m.version));
    
    if (pending.length === 0) {
      logger.info({ applied: applied.length }, 'No pending migrations');
      await conn.commit();
      return;
    }
    
    logger.info({ pending: pending.length, migrations: pending.map(m => m.version) }, 'Running migrations');
    
    // Run each pending migration
    for (const migration of pending) {
      logger.info({ version: migration.version }, 'Applying migration');
      try {
        await runMigration(conn, migration.path);
        await markMigrationApplied(conn, migration.version);
        logger.info({ version: migration.version }, 'Migration applied successfully');
      } catch (error) {
        await conn.rollback();
        logger.error({ error, version: migration.version }, 'Migration failed, rolled back');
        throw error;
      }
    }
    
    await conn.commit();
    logger.info({ count: pending.length }, 'All migrations applied successfully');
  } catch (error) {
    if (conn) {
      await conn.rollback();
    }
    logger.error({ error }, 'Migration process failed');
    throw error;
  } finally {
    conn?.release();
  }
}

