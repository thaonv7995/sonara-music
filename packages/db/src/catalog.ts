import { normalizeSearchText } from '@music/audio-core';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Database } from './index.js';
import { albums, artists } from './schema.js';

export async function findOrCreateCatalogArtist(db: Database, name: string): Promise<number> {
  const clean = name.trim().slice(0, 255);
  const normalized = normalizeSearchText(clean) || clean.toLowerCase();
  return db.transaction(async (tx) => {
    // Serialize lookups and inserts for the same name without blocking unrelated imports.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`artist:${normalized}`}, 0))`,
    );
    const [existing] = await tx
      .select({ id: artists.id })
      .from(artists)
      .where(eq(artists.searchNormalized, normalized))
      .orderBy(artists.id)
      .limit(1);
    if (existing) return existing.id;

    const [created] = await tx
      .insert(artists)
      .values({ name: clean, searchNormalized: normalized })
      .returning({ id: artists.id });
    return created!.id;
  });
}

export async function findOrCreateCatalogAlbum(
  db: Database,
  title: string,
  primaryArtistId: number | null,
): Promise<number> {
  const clean = title.trim().slice(0, 255);
  const normalized = normalizeSearchText(clean) || clean.toLowerCase();
  return db.transaction(async (tx) => {
    const key = `album:${primaryArtistId ?? ''}:${normalized}`;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
    const [existing] = await tx
      .select({ id: albums.id })
      .from(albums)
      .where(
        and(
          eq(albums.searchNormalized, normalized),
          primaryArtistId === null
            ? isNull(albums.primaryArtistId)
            : eq(albums.primaryArtistId, primaryArtistId),
        ),
      )
      .orderBy(albums.id)
      .limit(1);
    if (existing) return existing.id;

    const [created] = await tx
      .insert(albums)
      .values({ title: clean, searchNormalized: normalized, primaryArtistId })
      .returning({ id: albums.id });
    return created!.id;
  });
}
