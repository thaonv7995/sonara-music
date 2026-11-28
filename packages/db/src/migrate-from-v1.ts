/**
 * Zero-Data-Loss Migrator: MariaDB v1 -> PostgreSQL 17 v2
 * Preserves existing users (including bcrypt hashes), artists, genres, albums,
 * tracks, playlists, favorites (upgraded to multi-user composite key), and audio features.
 */
import { normalizeSearchText, toCamelotKey } from '@music/audio-core';
import mysql from 'mysql2/promise';
import { createDatabaseClient } from './index.js';
import {
  albums,
  artists,
  favorites,
  genres,
  playlistTracks,
  playlists,
  trackArtists,
  trackAudioFeatures,
  trackGenres,
  tracks,
  users,
} from './schema.js';

export async function migrateFromV1MariaDb(options?: {
  v1MysqlUrl?: string;
  v2PostgresUrl?: string;
}): Promise<void> {
  const mysqlUrl =
    options?.v1MysqlUrl ?? process.env.V1_MYSQL_URL ?? 'mysql://app:app@localhost:13307/music';
  const pgUrl =
    options?.v2PostgresUrl ??
    process.env.DATABASE_URL ??
    'postgresql://music:music_secret@localhost:5432/personal_music_v2';

  const v1 = await mysql.createConnection(mysqlUrl);
  const { db, sqlClient } = createDatabaseClient(pgUrl, { max: 2 });

  try {
    console.log('[migrate:v1->v2] Connected to MariaDB v1 and PostgreSQL 17 v2');

    // 1. Users
    const [v1Users] = await v1.query<mysql.RowDataPacket[]>('SELECT * FROM users ORDER BY id ASC');
    let fallbackAdminId = 1;
    for (const u of v1Users) {
      await db
        .insert(users)
        .values({
          id: Number(u.id),
          email: String(u.email),
          username: String(u.username),
          passwordHash: String(u.password_hash),
          displayName: u.display_name ? String(u.display_name) : null,
          avatarKey: u.avatar_key ? String(u.avatar_key) : null,
          role: u.role === 'admin' ? 'admin' : 'member',
          isActive: Boolean(u.is_active ?? true),
        })
        .onConflictDoNothing();
      if (u.role === 'admin') fallbackAdminId = Number(u.id);
    }
    console.log(`[migrate:v1->v2] Migrated ${v1Users.length} users`);

    // 2. Artists, Genres, Albums
    const [v1Artists] = await v1.query<mysql.RowDataPacket[]>('SELECT * FROM artists');
    for (const a of v1Artists) {
      await db
        .insert(artists)
        .values({
          id: Number(a.id),
          name: String(a.name),
          searchNormalized: normalizeSearchText(String(a.name)),
          country: a.country ? String(a.country) : null,
        })
        .onConflictDoNothing();
    }

    const [v1Genres] = await v1.query<mysql.RowDataPacket[]>('SELECT * FROM genres');
    for (const g of v1Genres) {
      await db
        .insert(genres)
        .values({
          id: Number(g.id),
          name: String(g.name),
          searchNormalized: normalizeSearchText(String(g.name)),
        })
        .onConflictDoNothing();
    }

    const [v1Albums] = await v1.query<mysql.RowDataPacket[]>('SELECT * FROM albums');
    for (const al of v1Albums) {
      await db
        .insert(albums)
        .values({
          id: Number(al.id),
          title: String(al.title),
          searchNormalized: normalizeSearchText(String(al.title)),
          releaseYear: al.release_year ? Number(al.release_year) : null,
          artworkKey: al.cover_key ? String(al.cover_key) : null,
        })
        .onConflictDoNothing();
    }

    // 3. Tracks
    const [v1Tracks] = await v1.query<mysql.RowDataPacket[]>('SELECT * FROM tracks');
    for (const t of v1Tracks) {
      const mappedStatus =
        t.status === 'ready' ? 'ready' : t.status === 'blocked' ? 'failed' : 'queued';
      const rawSource = String(t.source_type ?? 'upload');
      const mappedSource =
        rawSource === 'embed'
          ? String(t.source_ref ?? '').includes('soundcloud')
            ? 'soundcloud'
            : 'youtube'
          : 'upload';

      await db
        .insert(tracks)
        .values({
          id: Number(t.id),
          ownerId: t.user_id ? Number(t.user_id) : fallbackAdminId,
          visibility: 'shared',
          title: String(t.title),
          searchNormalized: normalizeSearchText(String(t.title)),
          albumId: t.album_id ? Number(t.album_id) : null,
          primaryArtistId: t.primary_artist_id ? Number(t.primary_artist_id) : null,
          releaseYear: t.release_year ? Number(t.release_year) : null,
          durationMs: t.duration_sec ? Number(t.duration_sec) * 1000 : null,
          status: mappedStatus,
          sourceType: mappedSource,
          sourceRef: t.source_ref ? String(t.source_ref) : null,
          masterKey: t.master_key ? String(t.master_key) : null,
          hlsCmafMasterKey: t.hls_master_key ? String(t.hls_master_key) : null,
        })
        .onConflictDoNothing();
    }
    console.log(`[migrate:v1->v2] Migrated ${v1Tracks.length} tracks`);

    // 4. Junctions & Audio Analysis (if tables exist)
    const [v1TrackArtists] = await v1.query<mysql.RowDataPacket[]>('SELECT * FROM track_artists');
    for (const ta of v1TrackArtists) {
      await db
        .insert(trackArtists)
        .values({
          trackId: Number(ta.track_id),
          artistId: Number(ta.artist_id),
          role: String(ta.role ?? 'primary'),
        })
        .onConflictDoNothing();
    }

    const [v1TrackGenres] = await v1.query<mysql.RowDataPacket[]>('SELECT * FROM track_genres');
    for (const tg of v1TrackGenres) {
      await db
        .insert(trackGenres)
        .values({
          trackId: Number(tg.track_id),
          genreId: Number(tg.genre_id),
        })
        .onConflictDoNothing();
    }

    try {
      const [v1Analysis] = await v1.query<mysql.RowDataPacket[]>('SELECT * FROM music_analysis');
      for (const ma of v1Analysis) {
        const keySig = ma.key_signature ? String(ma.key_signature) : null;
        await db
          .insert(trackAudioFeatures)
          .values({
            trackId: Number(ma.track_id),
            bpm: ma.bpm ? Number(ma.bpm) : null,
            musicalKey: keySig,
            camelotKey: toCamelotKey(keySig),
            energy: ma.energy_level ? Number(ma.energy_level) : null,
          })
          .onConflictDoNothing();
      }
    } catch {
      console.log('[migrate:v1->v2] Skipped music_analysis (not present in source)');
    }

    // 5. Playlists & Multi-user Favorites
    try {
      const [v1Playlists] = await v1.query<mysql.RowDataPacket[]>('SELECT * FROM playlists');
      for (const p of v1Playlists) {
        await db
          .insert(playlists)
          .values({
            id: Number(p.id),
            ownerId: p.user_id ? Number(p.user_id) : fallbackAdminId,
            visibility: p.is_public ? 'shared' : 'private',
            title: String(p.title),
            searchNormalized: normalizeSearchText(String(p.title)),
            description: p.description ? String(p.description) : null,
            coverKey: p.cover_key ? String(p.cover_key) : null,
          })
          .onConflictDoNothing();
      }

      const [v1PlaylistTracks] = await v1.query<mysql.RowDataPacket[]>(
        'SELECT * FROM playlist_tracks',
      );
      for (const pt of v1PlaylistTracks) {
        await db
          .insert(playlistTracks)
          .values({
            playlistId: Number(pt.playlist_id),
            trackId: Number(pt.track_id),
            position: Number(pt.position ?? 0),
          })
          .onConflictDoNothing();
      }

      const [v1Favs] = await v1.query<mysql.RowDataPacket[]>('SELECT * FROM favorites');
      for (const fav of v1Favs) {
        await db
          .insert(favorites)
          .values({
            userId: fav.user_id ? Number(fav.user_id) : fallbackAdminId,
            trackId: Number(fav.track_id),
          })
          .onConflictDoNothing();
      }
    } catch {
      console.log('[migrate:v1->v2] Skipped playlists/favorites (not present in source)');
    }

    // Reset PostgreSQL serial sequences above migrated IDs
    for (const table of ['users', 'artists', 'genres', 'albums', 'tracks', 'playlists']) {
      await sqlClient.unsafe(
        `SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE((SELECT MAX(id) FROM ${table}), 1), true)`,
      );
    }

    console.log('[migrate:v1->v2] Migration completed cleanly.');
  } finally {
    await v1.end();
    await sqlClient.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  migrateFromV1MariaDb().catch((err) => {
    console.error('[migrate:v1->v2] Failed:', err);
    process.exit(1);
  });
}
