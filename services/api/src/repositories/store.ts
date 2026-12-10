import {
  getCompatibleCamelotKeys,
  normalizeSearchText,
  parseLrc,
  scoreHarmonicTransition,
} from '@music/audio-core';
import {
  type Database,
  type SmartPlaylistRulesJson,
  type UserPreferencesJson,
  albums,
  artists,
  favorites,
  findOrCreateCatalogAlbum,
  findOrCreateCatalogArtist,
  genres,
  mixSegments,
  mixes,
  playHistory,
  playbackSessions,
  playlistTracks,
  playlists,
  refreshTokens,
  smartPlaylists,
  trackArtists,
  trackAudioFeatures,
  trackGenres,
  trackLyrics,
  tracks,
  users,
} from '@music/db';
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gte,
  inArray,
  isNull,
  like,
  lte,
  ne,
  or,
  sql,
} from 'drizzle-orm';

export interface UserEntity {
  id: number;
  email: string;
  username: string;
  passwordHash: string;
  displayName: string | null;
  avatarKey: string | null;
  role: 'admin' | 'member';
  isActive: boolean;
  storageQuotaBytes: number;
  preferences: UserPreferencesJson;
  createdAt: Date;
}

export interface TrackRecord {
  id: number;
  ownerId: number;
  visibility: 'private' | 'shared' | 'public_link';
  title: string;
  searchNormalized: string;
  releaseYear: number | null;
  durationMs: number | null;
  status: 'uploading' | 'queued' | 'processing' | 'ready' | 'failed';
  analysisStatus: 'pending' | 'processing' | 'done' | 'skipped' | 'failed';
  sourceType: 'upload' | 'youtube' | 'youtube_music' | 'soundcloud' | 'bandcamp' | 'external';
  sourceUrl: string | null;
  sourceRef: string | null;
  contentHashSha256: string | null;
  fileSizeBytes: number | null;
  masterKey: string | null;
  hlsCmafMasterKey: string | null;
  losslessKey: string | null;
  artworkKey: string | null;
  blurhash: string | null;
  isGaplessAlbum: boolean;
  album: TrackAlbum | null;
  artists: Array<{ id: number; name: string; role: string }>;
  genres: string[];
  audioFeatures: {
    bpm: number | null;
    musicalKey: string | null;
    camelotKey: string | null;
    loudnessLufs: number | null;
    energy: number | null;
    introEndSec: number | null;
    outroStartSec: number | null;
    waveformKey: string | null;
    stemsPrefixKey: string | null;
  } | null;
  hasSyncedLyrics: boolean;
  isFavorite: boolean;
  createdAt: Date;
}

type TrackAlbum = Pick<
  typeof albums.$inferSelect,
  'id' | 'title' | 'releaseYear' | 'artworkKey' | 'blurhash' | 'isGaplessAlbum'
>;

interface TrackFacets {
  artists: Array<{ id: number; name: string }>;
  albums: Array<{ id: number; name: string }>;
  genres: string[];
}

export interface ListTracksFilter {
  viewerUserId?: number | null;
  query?: string;
  minBpm?: number;
  maxBpm?: number;
  camelotKey?: string;
  artistId?: number;
  albumId?: number;
  genre?: string;
  sort?: 'newest' | 'title';
  scope?: 'favorites' | 'processing';
  onlyMine?: boolean;
  page: number;
  limit: number;
}

export interface MusicRepository {
  // Users & Tokens
  countUsers(): Promise<number>;
  createUser(input: {
    email: string;
    username: string;
    passwordHash: string;
    displayName?: string;
    role?: 'admin' | 'member';
  }): Promise<UserEntity>;
  findUserByLogin(emailOrUsername: string): Promise<UserEntity | null>;
  findUserById(userId: number): Promise<UserEntity | null>;
  updateUserProfile(
    userId: number,
    patch: { displayName?: string; preferences?: UserPreferencesJson },
  ): Promise<UserEntity | null>;
  updateUserPassword(userId: number, passwordHash: string): Promise<boolean>;
  saveRefreshToken(input: {
    userId: number;
    tokenHash: string;
    deviceName?: string;
    clientPlatform: 'ios' | 'ipados' | 'macos' | 'carplay' | 'web' | 'extension' | 'api';
    ipAddress?: string;
    expiresAt: Date;
  }): Promise<void>;
  consumeRefreshToken(tokenHash: string): Promise<{
    userId: number;
    clientPlatform: 'ios' | 'ipados' | 'macos' | 'carplay' | 'web' | 'extension' | 'api';
    deviceName: string | null;
  } | null>;
  revokeRefreshToken(tokenHash: string): Promise<void>;
  revokeAllUserRefreshTokens(userId: number): Promise<void>;

  // Tracks & Deduplicated Ingest
  findTrackByContentHash(sha256: string, viewerUserId: number): Promise<TrackRecord | null>;
  findTrackBySourceRef(sourceRef: string, viewerUserId: number): Promise<TrackRecord | null>;
  createTrack(input: {
    ownerId: number;
    visibility: 'private' | 'shared' | 'public_link';
    title: string;
    status: 'uploading' | 'queued' | 'ready';
    sourceType: 'upload' | 'youtube' | 'youtube_music' | 'soundcloud' | 'bandcamp' | 'external';
    sourceUrl?: string | null;
    sourceRef?: string | null;
    contentHashSha256?: string | null;
    fileSizeBytes?: number | null;
    masterKey?: string | null;
    hlsCmafMasterKey?: string | null;
    losslessKey?: string | null;
    artworkKey?: string | null;
    bpm?: number | null;
    camelotKey?: string | null;
    energy?: number | null;
  }): Promise<TrackRecord>;
  markTrackQueuedAfterUpload(
    trackId: number,
    ownerId: number,
    objectKey: string,
  ): Promise<TrackRecord | null>;
  getTrackForViewer(trackId: number, viewerUserId?: number | null): Promise<TrackRecord | null>;
  listTracks(filter: ListTracksFilter): Promise<{ items: TrackRecord[]; total: number }>;
  listTrackFacets(viewerUserId: number | null): Promise<TrackFacets>;
  getTrackRadio(
    trackId: number,
    viewerUserId: number | null,
    limit: number,
  ): Promise<TrackRecord[]>;

  // Synced Lyrics
  getLyrics(
    trackId: number,
    language?: string,
  ): Promise<{
    trackId: number;
    language: string;
    isSynced: boolean;
    source: 'embedded' | 'lrclib' | 'whisper' | 'manual';
    plainText: string | null;
    lrcContent: string | null;
    updatedAt: Date;
  } | null>;
  upsertLyrics(input: {
    trackId: number;
    language: string;
    lrcContent?: string;
    plainText?: string;
    source: 'embedded' | 'lrclib' | 'whisper' | 'manual';
  }): Promise<{
    trackId: number;
    language: string;
    isSynced: boolean;
    source: 'embedded' | 'lrclib' | 'whisper' | 'manual';
    plainText: string | null;
    lrcContent: string | null;
    updatedAt: Date;
  }>;

  // Playlists & Smart Playlists (Multi-user scoped)
  createPlaylist(input: {
    ownerId: number;
    title: string;
    description?: string;
    visibility: 'private' | 'shared' | 'public_link';
  }): Promise<{
    id: number;
    ownerId: number;
    visibility: 'private' | 'shared' | 'public_link';
    title: string;
    description: string | null;
    trackIds: number[];
    updatedAt: Date;
  }>;
  listPlaylistsForViewer(viewerUserId?: number | null): Promise<
    Array<{
      id: number;
      ownerId: number;
      visibility: 'private' | 'shared' | 'public_link';
      title: string;
      description: string | null;
      trackCount: number;
      isAiManaged: boolean;
      aiSlug: string | null;
      updatedAt: Date;
    }>
  >;
  getPlaylistDetailForViewer(
    playlistId: number,
    viewerUserId?: number | null,
  ): Promise<{
    playlist: {
      id: number;
      ownerId: number;
      visibility: 'private' | 'shared' | 'public_link';
      title: string;
      description: string | null;
      trackCount: number;
      isAiManaged: boolean;
      aiSlug: string | null;
      updatedAt: Date;
    };
    tracks: TrackRecord[];
  } | null>;
  upsertAiManagedPlaylist(input: {
    ownerId: number;
    aiSlug: string;
    title: string;
    description: string;
    trackIds: number[];
  }): Promise<{
    id: number;
    ownerId: number;
    visibility: 'private' | 'shared' | 'public_link';
    title: string;
    description: string | null;
    trackCount: number;
    isAiManaged: boolean;
    aiSlug: string | null;
    updatedAt: Date;
  }>;
  addTrackToPlaylist(playlistId: number, ownerId: number, trackId: number): Promise<boolean>;
  removeTrackFromPlaylist(playlistId: number, ownerId: number, trackId: number): Promise<boolean>;
  deletePlaylist(playlistId: number, ownerId: number): Promise<boolean>;
  updateTrackMetadata(
    trackId: number,
    ownerId: number,
    patch: { title: string },
  ): Promise<TrackRecord | null>;
  enrichTrackMetadata(
    trackId: number,
    ownerId: number,
    patch: {
      title?: string;
      artistName?: string;
      albumTitle?: string;
      genres?: string[];
      releaseYear?: number | null;
      artworkKey?: string;
    },
  ): Promise<TrackRecord | null>;
  deleteTrack(trackId: number, ownerId: number): Promise<TrackRecord | null>;
  createSmartPlaylist(input: {
    ownerId: number;
    title: string;
    description?: string;
    rules: SmartPlaylistRulesJson;
  }): Promise<{ id: number; title: string; tracks: TrackRecord[] }>;

  // Personal Library: Favorites, History & Cross-Device Session Sync
  addFavorite(userId: number, trackId: number): Promise<void>;
  removeFavorite(userId: number, trackId: number): Promise<void>;
  listFavorites(userId: number): Promise<TrackRecord[]>;
  recordPlayEvent(input: {
    userId: number;
    trackId: number;
    durationPlayedMs: number;
    completed: boolean;
    skippedEarly?: boolean;
    clientPlatform: 'ios' | 'ipados' | 'macos' | 'carplay' | 'web' | 'extension' | 'api';
  }): Promise<void>;
  listRecentPlayHistory(
    userId: number,
    days: number,
  ): Promise<
    Array<{
      trackId: number;
      playedAt: Date;
      durationPlayedMs: number;
      completed: boolean;
      skippedEarly: boolean;
    }>
  >;
  listAllOwnerIds(): Promise<number[]>;
  getUserListeningStats(userId: number): Promise<{
    totalTracksVisible: number;
    totalFavorites: number;
    totalPlaylists: number;
    totalPlays: number;
    totalDurationPlayedMs: number;
    recentTracks: TrackRecord[];
  }>;
  getPlaybackSession(userId: number): Promise<{
    userId: number;
    currentTrackId: number | null;
    positionMs: number;
    isPlaying: boolean;
    repeatMode: 'off' | 'all' | 'one';
    shuffleEnabled: boolean;
    queueTrackIds: number[];
    activeDeviceId: string | null;
    activeDeviceName: string | null;
    activePlatform: 'ios' | 'ipados' | 'macos' | 'carplay' | 'web' | 'extension' | 'api';
    updatedAt: Date;
  }>;
  upsertPlaybackSession(input: {
    userId: number;
    currentTrackId: number | null;
    positionMs: number;
    isPlaying: boolean;
    repeatMode: 'off' | 'all' | 'one';
    shuffleEnabled: boolean;
    queueTrackIds: number[];
    deviceId: string;
    deviceName: string;
    platform: 'ios' | 'ipados' | 'macos' | 'carplay' | 'web' | 'extension' | 'api';
  }): Promise<{
    userId: number;
    currentTrackId: number | null;
    positionMs: number;
    isPlaying: boolean;
    repeatMode: 'off' | 'all' | 'one';
    shuffleEnabled: boolean;
    queueTrackIds: number[];
    activeDeviceId: string | null;
    activeDeviceName: string | null;
    activePlatform: 'ios' | 'ipados' | 'macos' | 'carplay' | 'web' | 'extension' | 'api';
    updatedAt: Date;
  }>;

  // DJ Auto-Mix
  createMix(input: {
    ownerId: number;
    title: string;
    mixType: 'manual' | 'auto' | 'stem_ai';
    energyFlow: 'consistent' | 'progressive' | 'peak_time';
    targetBpm: number | null;
    trackIds: number[];
  }): Promise<{
    id: number;
    ownerId: number;
    title: string;
    mixType: 'manual' | 'auto' | 'stem_ai';
    status: 'queued' | 'processing' | 'ready' | 'failed';
    progressPercent: number;
    targetBpm: number | null;
    energyFlow: 'consistent' | 'progressive' | 'peak_time';
    durationMs: number | null;
    trackIds: number[];
    createdAt: Date;
  }>;
  listMixes(ownerId: number): Promise<
    Array<{
      id: number;
      ownerId: number;
      title: string;
      mixType: 'manual' | 'auto' | 'stem_ai';
      status: 'queued' | 'processing' | 'ready' | 'failed';
      progressPercent: number;
      targetBpm: number | null;
      energyFlow: 'consistent' | 'progressive' | 'peak_time';
      durationMs: number | null;
      trackIds: number[];
      createdAt: Date;
    }>
  >;
}

/**
 * Production PostgreSQL 17 + Drizzle ORM + pgvector Repository
 */
export class DrizzleMusicRepository implements MusicRepository {
  constructor(private readonly db: Database) {}

  async countUsers(): Promise<number> {
    const [row] = await this.db.select({ count: sql<number>`count(*)::int` }).from(users);
    return row?.count ?? 0;
  }

  async createUser(input: {
    email: string;
    username: string;
    passwordHash: string;
    displayName?: string;
    role?: 'admin' | 'member';
  }): Promise<UserEntity> {
    const [created] = await this.db
      .insert(users)
      .values({
        email: input.email.toLowerCase(),
        username: input.username,
        passwordHash: input.passwordHash,
        displayName: input.displayName ?? null,
        role: input.role ?? 'member',
      })
      .returning();
    if (!created) throw new Error('Failed to insert user');
    return created;
  }

  async findUserByLogin(emailOrUsername: string): Promise<UserEntity | null> {
    const lowered = emailOrUsername.toLowerCase();
    const [user] = await this.db
      .select()
      .from(users)
      .where(or(eq(users.email, lowered), eq(users.username, emailOrUsername)))
      .limit(1);
    return user ?? null;
  }

  async findUserById(userId: number): Promise<UserEntity | null> {
    const [user] = await this.db.select().from(users).where(eq(users.id, userId)).limit(1);
    return user ?? null;
  }

  async updateUserProfile(
    userId: number,
    patch: { displayName?: string; preferences?: UserPreferencesJson },
  ): Promise<UserEntity | null> {
    const existing = await this.findUserById(userId);
    if (!existing) return null;
    const [updated] = await this.db
      .update(users)
      .set({
        displayName: patch.displayName !== undefined ? patch.displayName : existing.displayName,
        preferences: patch.preferences
          ? { ...existing.preferences, ...patch.preferences }
          : existing.preferences,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();
    return updated ?? null;
  }

  async updateUserPassword(userId: number, passwordHash: string): Promise<boolean> {
    const updated = await this.db
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning({ id: users.id });
    return updated.length > 0;
  }

  async saveRefreshToken(input: {
    userId: number;
    tokenHash: string;
    deviceName?: string;
    clientPlatform: 'ios' | 'ipados' | 'macos' | 'carplay' | 'web' | 'extension' | 'api';
    ipAddress?: string;
    expiresAt: Date;
  }): Promise<void> {
    await this.db.insert(refreshTokens).values({
      userId: input.userId,
      tokenHash: input.tokenHash,
      deviceName: input.deviceName ?? null,
      clientPlatform: input.clientPlatform,
      ipAddress: input.ipAddress ?? null,
      expiresAt: input.expiresAt,
    });
  }

  async consumeRefreshToken(tokenHash: string) {
    const [row] = await this.db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash))
      .limit(1);
    if (!row || row.revokedAt || row.expiresAt.getTime() < Date.now()) {
      return null;
    }
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokens.id, row.id));
    return {
      userId: row.userId,
      clientPlatform: row.clientPlatform,
      deviceName: row.deviceName,
    };
  }

  async revokeRefreshToken(tokenHash: string): Promise<void> {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokens.tokenHash, tokenHash));
  }

  async revokeAllUserRefreshTokens(userId: number): Promise<void> {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokens.userId, userId));
  }

  private async hydrateTracks(
    rawTracks: Array<typeof tracks.$inferSelect>,
    viewerUserId?: number | null,
  ): Promise<TrackRecord[]> {
    if (rawTracks.length === 0) return [];
    const ids = rawTracks.map((t) => t.id);
    const albumIds = [...new Set(rawTracks.flatMap((track) => track.albumId ?? []))];
    const primaryArtistIds = [
      ...new Set(rawTracks.flatMap((track) => track.primaryArtistId ?? [])),
    ];

    const [featuresRows, lyricRows, favRows, artistRows, genreRows, albumRows, primaryArtists] =
      await Promise.all([
        this.db.select().from(trackAudioFeatures).where(inArray(trackAudioFeatures.trackId, ids)),
        this.db
          .select({ trackId: trackLyrics.trackId })
          .from(trackLyrics)
          .where(and(inArray(trackLyrics.trackId, ids), eq(trackLyrics.isSynced, true))),
        viewerUserId
          ? this.db
              .select({ trackId: favorites.trackId })
              .from(favorites)
              .where(and(eq(favorites.userId, viewerUserId), inArray(favorites.trackId, ids)))
          : Promise.resolve([]),
        this.db
          .select({
            trackId: trackArtists.trackId,
            artistId: artists.id,
            name: artists.name,
            role: trackArtists.role,
          })
          .from(trackArtists)
          .innerJoin(artists, eq(trackArtists.artistId, artists.id))
          .where(inArray(trackArtists.trackId, ids)),
        this.db
          .select({
            trackId: trackGenres.trackId,
            name: genres.name,
          })
          .from(trackGenres)
          .innerJoin(genres, eq(trackGenres.genreId, genres.id))
          .where(inArray(trackGenres.trackId, ids)),
        albumIds.length
          ? this.db
              .select({
                id: albums.id,
                title: albums.title,
                releaseYear: albums.releaseYear,
                artworkKey: albums.artworkKey,
                blurhash: albums.blurhash,
                isGaplessAlbum: albums.isGaplessAlbum,
              })
              .from(albums)
              .where(inArray(albums.id, albumIds))
          : Promise.resolve([]),
        primaryArtistIds.length
          ? this.db
              .select({ id: artists.id, name: artists.name })
              .from(artists)
              .where(inArray(artists.id, primaryArtistIds))
          : Promise.resolve([]),
      ]);

    const albumMap = new Map(albumRows.map((album) => [album.id, album]));
    const primaryArtistMap = new Map(primaryArtists.map((artist) => [artist.id, artist]));
    const featureMap = new Map(featuresRows.map((f) => [f.trackId, f]));
    const syncedLyricSet = new Set(lyricRows.map((l) => l.trackId));
    const favSet = new Set(favRows.map((f) => f.trackId));
    const artistMap = new Map<number, Array<{ id: number; name: string; role: string }>>();
    for (const a of artistRows) {
      const list = artistMap.get(a.trackId) ?? [];
      list.push({ id: a.artistId, name: a.name, role: a.role });
      artistMap.set(a.trackId, list);
    }
    const genreMap = new Map<number, string[]>();
    for (const g of genreRows) {
      const list = genreMap.get(g.trackId) ?? [];
      list.push(g.name);
      genreMap.set(g.trackId, list);
    }

    return rawTracks.map((t) => {
      const af = featureMap.get(t.id);
      const album = albumMap.get(t.albumId ?? 0) ?? null;
      const trackArtistList = artistMap.get(t.id) ?? [];
      const primary = primaryArtistMap.get(t.primaryArtistId ?? 0);
      if (primary && !trackArtistList.some((artist) => artist.id === primary.id)) {
        trackArtistList.unshift({ ...primary, role: 'primary' });
      }
      return {
        id: t.id,
        ownerId: t.ownerId,
        visibility: t.visibility,
        title: t.title,
        searchNormalized: t.searchNormalized,
        releaseYear: t.releaseYear,
        durationMs: t.durationMs,
        status: t.status,
        analysisStatus: t.analysisStatus,
        sourceType: t.sourceType,
        sourceUrl: t.sourceUrl,
        sourceRef: t.sourceRef,
        contentHashSha256: t.contentHashSha256,
        fileSizeBytes: t.fileSizeBytes,
        masterKey: t.masterKey,
        hlsCmafMasterKey: t.hlsCmafMasterKey,
        losslessKey: t.losslessKey,
        artworkKey: t.artworkKey,
        blurhash: t.blurhash,
        isGaplessAlbum: album?.isGaplessAlbum ?? false,
        album,
        artists: trackArtistList,
        genres: genreMap.get(t.id) ?? [],
        audioFeatures: af
          ? {
              bpm: af.bpm,
              musicalKey: af.musicalKey,
              camelotKey: af.camelotKey,
              loudnessLufs: af.loudnessLufs,
              energy: af.energy,
              introEndSec: af.introEndSec,
              outroStartSec: af.outroStartSec,
              waveformKey: af.waveformKey,
              stemsPrefixKey: af.stemsPrefixKey,
            }
          : null,
        hasSyncedLyrics: syncedLyricSet.has(t.id),
        isFavorite: favSet.has(t.id),
        createdAt: t.createdAt,
      };
    });
  }

  async findTrackByContentHash(sha256: string, viewerUserId: number): Promise<TrackRecord | null> {
    const rows = await this.db
      .select()
      .from(tracks)
      .where(
        and(
          eq(tracks.contentHashSha256, sha256),
          or(eq(tracks.ownerId, viewerUserId), eq(tracks.visibility, 'shared')),
        ),
      )
      .limit(1);
    const hydrated = await this.hydrateTracks(rows, viewerUserId);
    return hydrated[0] ?? null;
  }

  async findTrackBySourceRef(sourceRef: string, viewerUserId: number): Promise<TrackRecord | null> {
    const rows = await this.db
      .select()
      .from(tracks)
      .where(
        and(
          eq(tracks.sourceRef, sourceRef),
          or(eq(tracks.ownerId, viewerUserId), eq(tracks.visibility, 'shared')),
        ),
      )
      .limit(1);
    const hydrated = await this.hydrateTracks(rows, viewerUserId);
    return hydrated[0] ?? null;
  }

  async createTrack(input: Parameters<MusicRepository['createTrack']>[0]): Promise<TrackRecord> {
    const [inserted] = await this.db
      .insert(tracks)
      .values({
        ownerId: input.ownerId,
        visibility: input.visibility,
        title: input.title,
        searchNormalized: normalizeSearchText(input.title),
        status: input.status,
        sourceType: input.sourceType,
        sourceUrl: input.sourceUrl ?? null,
        sourceRef: input.sourceRef ?? null,
        contentHashSha256: input.contentHashSha256 ?? null,
        fileSizeBytes: input.fileSizeBytes ?? null,
        masterKey: input.masterKey ?? null,
        hlsCmafMasterKey: input.hlsCmafMasterKey ?? null,
        losslessKey: input.losslessKey ?? null,
        artworkKey: input.artworkKey ?? null,
      })
      .returning();
    if (!inserted) throw new Error('Failed to create track');

    if (input.bpm || input.camelotKey || input.energy !== undefined) {
      await this.db.insert(trackAudioFeatures).values({
        trackId: inserted.id,
        bpm: input.bpm ?? null,
        camelotKey: input.camelotKey ?? null,
        energy: input.energy ?? null,
      });
    }

    const hydrated = await this.hydrateTracks([inserted], input.ownerId);
    return hydrated[0]!;
  }

  async markTrackQueuedAfterUpload(
    trackId: number,
    ownerId: number,
    objectKey: string,
  ): Promise<TrackRecord | null> {
    const [updated] = await this.db
      .update(tracks)
      .set({
        masterKey: objectKey,
        status: 'queued',
        updatedAt: new Date(),
      })
      .where(and(eq(tracks.id, trackId), eq(tracks.ownerId, ownerId)))
      .returning();
    if (!updated) return null;
    const hydrated = await this.hydrateTracks([updated], ownerId);
    return hydrated[0] ?? null;
  }

  async getTrackForViewer(
    trackId: number,
    viewerUserId?: number | null,
  ): Promise<TrackRecord | null> {
    const [row] = await this.db.select().from(tracks).where(eq(tracks.id, trackId)).limit(1);
    if (!row) return null;
    if (row.visibility === 'private' && row.ownerId !== viewerUserId) {
      return null;
    }
    const hydrated = await this.hydrateTracks([row], viewerUserId);
    return hydrated[0] ?? null;
  }

  async listTracks(filter: ListTracksFilter): Promise<{ items: TrackRecord[]; total: number }> {
    const conditions = [
      filter.onlyMine && filter.viewerUserId
        ? eq(tracks.ownerId, filter.viewerUserId)
        : visibleTrackCondition(filter.viewerUserId),
    ];

    if (filter.query) {
      const norm = normalizeSearchText(filter.query);
      if (norm) {
        const pattern = `%${norm}%`;
        const matchingArtist = this.db
          .select({ id: trackArtists.artistId })
          .from(trackArtists)
          .innerJoin(artists, eq(trackArtists.artistId, artists.id))
          .where(and(eq(trackArtists.trackId, tracks.id), like(artists.searchNormalized, pattern)));
        const matchingPrimaryArtist = this.db
          .select({ id: artists.id })
          .from(artists)
          .where(
            and(eq(artists.id, tracks.primaryArtistId), like(artists.searchNormalized, pattern)),
          );
        conditions.push(
          or(
            like(tracks.searchNormalized, pattern),
            exists(matchingArtist),
            exists(matchingPrimaryArtist),
          )!,
        );
      }
    }

    if (filter.artistId !== undefined) {
      const matchingArtist = this.db
        .select({ id: trackArtists.artistId })
        .from(trackArtists)
        .where(
          and(eq(trackArtists.trackId, tracks.id), eq(trackArtists.artistId, filter.artistId)),
        );
      conditions.push(or(eq(tracks.primaryArtistId, filter.artistId), exists(matchingArtist))!);
    }
    if (filter.albumId !== undefined) {
      conditions.push(
        filter.albumId === 0 ? isNull(tracks.albumId) : eq(tracks.albumId, filter.albumId),
      );
    }
    if (filter.genre !== undefined) {
      const matchingGenre = this.db
        .select({ id: trackGenres.genreId })
        .from(trackGenres)
        .innerJoin(genres, eq(trackGenres.genreId, genres.id))
        .where(and(eq(trackGenres.trackId, tracks.id), eq(genres.name, filter.genre)));
      conditions.push(exists(matchingGenre));
    }
    if (filter.scope === 'processing') conditions.push(ne(tracks.status, 'ready'));
    if (filter.scope === 'favorites') {
      if (!filter.viewerUserId) return { items: [], total: 0 };
      const matchingFavorite = this.db
        .select({ id: favorites.trackId })
        .from(favorites)
        .where(and(eq(favorites.trackId, tracks.id), eq(favorites.userId, filter.viewerUserId)));
      conditions.push(exists(matchingFavorite));
    }

    const whereClause = and(...conditions);
    const offset = (filter.page - 1) * filter.limit;
    const order =
      filter.sort === 'title'
        ? [
            asc(
              sql`coalesce(nullif(${tracks.searchNormalized}, ''), lower(${tracks.title})) collate "C"`,
            ),
            asc(tracks.id),
          ]
        : [desc(tracks.createdAt), desc(tracks.id)];

    const [rows, countRows] = await Promise.all([
      this.db
        .select()
        .from(tracks)
        .where(whereClause)
        .orderBy(...order)
        .limit(filter.limit)
        .offset(offset),
      this.db.select({ count: sql<number>`count(*)::int` }).from(tracks).where(whereClause),
    ]);

    let hydrated = await this.hydrateTracks(rows, filter.viewerUserId);
    if (filter.minBpm !== undefined) {
      hydrated = hydrated.filter((t) => (t.audioFeatures?.bpm ?? 0) >= filter.minBpm!);
    }
    if (filter.maxBpm !== undefined) {
      hydrated = hydrated.filter((t) => (t.audioFeatures?.bpm ?? 999) <= filter.maxBpm!);
    }
    if (filter.camelotKey) {
      hydrated = hydrated.filter((t) => t.audioFeatures?.camelotKey === filter.camelotKey);
    }

    return { items: hydrated, total: countRows[0]?.count ?? hydrated.length };
  }

  async listTrackFacets(viewerUserId: number | null): Promise<TrackFacets> {
    const visible = visibleTrackCondition(viewerUserId);
    const [artistOptions, albumOptions, genreOptions] = await Promise.all([
      this.db
        .selectDistinct({ id: artists.id, name: artists.name })
        .from(tracks)
        .leftJoin(trackArtists, eq(trackArtists.trackId, tracks.id))
        .innerJoin(
          artists,
          or(eq(artists.id, trackArtists.artistId), eq(artists.id, tracks.primaryArtistId)),
        )
        .where(visible),
      this.db
        .selectDistinct({ id: albums.id, name: albums.title })
        .from(tracks)
        .innerJoin(albums, eq(albums.id, tracks.albumId))
        .where(visible),
      this.db
        .selectDistinct({ name: genres.name })
        .from(tracks)
        .innerJoin(trackGenres, eq(trackGenres.trackId, tracks.id))
        .innerJoin(genres, eq(genres.id, trackGenres.genreId))
        .where(visible),
    ]);
    return sortTrackFacets({
      artists: artistOptions,
      albums: albumOptions,
      genres: genreOptions.map((genre) => genre.name),
    });
  }

  /**
   * Uses PostgreSQL `pgvector` cosine distance (`<=>`) when an audio embedding exists,
   * falling back to Camelot harmonic wheel + BPM proximity when pending analysis.
   */
  async getTrackRadio(
    trackId: number,
    viewerUserId: number | null,
    limit: number,
  ): Promise<TrackRecord[]> {
    const seed = await this.getTrackForViewer(trackId, viewerUserId);
    if (!seed) return [];

    const [seedFeature] = await this.db
      .select()
      .from(trackAudioFeatures)
      .where(eq(trackAudioFeatures.trackId, trackId))
      .limit(1);

    if (seedFeature?.embedding) {
      const vectorLiteral = `[${seedFeature.embedding.join(',')}]`;
      const similarIds = await this.db
        .select({ trackId: trackAudioFeatures.trackId })
        .from(trackAudioFeatures)
        .where(
          sql`${trackAudioFeatures.trackId} != ${trackId} AND ${trackAudioFeatures.embedding} IS NOT NULL`,
        )
        .orderBy(sql`${trackAudioFeatures.embedding} <=> ${vectorLiteral}::vector`)
        .limit(limit);

      if (similarIds.length > 0) {
        const rows = await this.db
          .select()
          .from(tracks)
          .where(
            inArray(
              tracks.id,
              similarIds.map((s) => s.trackId),
            ),
          );
        const visible = rows.filter(
          (r) => r.visibility !== 'private' || r.ownerId === viewerUserId,
        );
        return this.hydrateTracks(visible, viewerUserId);
      }
    }

    const { items } = await this.listTracks({ viewerUserId, page: 1, limit: 100 });
    return items
      .filter((t) => t.id !== trackId && t.status === 'ready')
      .sort(
        (a, b) =>
          scoreHarmonicTransition(seed.audioFeatures ?? {}, b.audioFeatures ?? {}) -
          scoreHarmonicTransition(seed.audioFeatures ?? {}, a.audioFeatures ?? {}),
      )
      .slice(0, limit);
  }

  async getLyrics(trackId: number, language = 'vi') {
    const rows = await this.db.select().from(trackLyrics).where(eq(trackLyrics.trackId, trackId));
    const exact = rows.find((r) => r.language === language) ?? rows[0];
    return exact ?? null;
  }

  async upsertLyrics(input: {
    trackId: number;
    language: string;
    lrcContent?: string;
    plainText?: string;
    source: 'embedded' | 'lrclib' | 'whisper' | 'manual';
  }) {
    const isSynced = Boolean(input.lrcContent && parseLrc(input.lrcContent).lines.length > 0);
    const [row] = await this.db
      .insert(trackLyrics)
      .values({
        trackId: input.trackId,
        language: input.language,
        isSynced,
        lrcContent: input.lrcContent ?? null,
        plainText: input.plainText ?? null,
        source: input.source,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [trackLyrics.trackId, trackLyrics.language],
        set: {
          isSynced,
          lrcContent: input.lrcContent ?? null,
          plainText: input.plainText ?? null,
          source: input.source,
          updatedAt: new Date(),
        },
      })
      .returning();
    return row!;
  }

  async createPlaylist(input: {
    ownerId: number;
    title: string;
    description?: string;
    visibility: 'private' | 'shared' | 'public_link';
  }) {
    const [created] = await this.db
      .insert(playlists)
      .values({
        ownerId: input.ownerId,
        visibility: input.visibility,
        title: input.title,
        searchNormalized: normalizeSearchText(input.title),
        description: input.description ?? null,
      })
      .returning();
    return {
      id: created!.id,
      ownerId: created!.ownerId,
      visibility: created!.visibility,
      title: created!.title,
      description: created!.description,
      trackIds: [],
      updatedAt: created!.updatedAt,
    };
  }

  async listPlaylistsForViewer(viewerUserId?: number | null) {
    const cond = viewerUserId
      ? or(eq(playlists.ownerId, viewerUserId), eq(playlists.visibility, 'shared'))
      : eq(playlists.visibility, 'shared');
    const rows = await this.db
      .select()
      .from(playlists)
      .where(cond)
      .orderBy(desc(playlists.updatedAt));

    const counts = await Promise.all(
      rows.map(async (p) => {
        const [c] = await this.db
          .select({ count: sql<number>`count(*)::int` })
          .from(playlistTracks)
          .where(eq(playlistTracks.playlistId, p.id));
        return {
          id: p.id,
          ownerId: p.ownerId,
          visibility: p.visibility,
          title: p.title,
          description: p.description,
          trackCount: c?.count ?? 0,
          isAiManaged: p.isAiManaged,
          aiSlug: p.aiSlug ?? null,
          updatedAt: p.updatedAt,
        };
      }),
    );
    return counts;
  }

  async upsertAiManagedPlaylist(input: {
    ownerId: number;
    aiSlug: string;
    title: string;
    description: string;
    trackIds: number[];
  }) {
    const [existing] = await this.db
      .select()
      .from(playlists)
      .where(and(eq(playlists.ownerId, input.ownerId), eq(playlists.aiSlug, input.aiSlug)))
      .limit(1);

    let playlistRow = existing;
    if (playlistRow) {
      const [updated] = await this.db
        .update(playlists)
        .set({
          title: input.title,
          searchNormalized: normalizeSearchText(input.title),
          description: input.description,
          isAiManaged: true,
          updatedAt: new Date(),
        })
        .where(eq(playlists.id, playlistRow.id))
        .returning();
      playlistRow = updated ?? playlistRow;
    } else {
      const [created] = await this.db
        .insert(playlists)
        .values({
          ownerId: input.ownerId,
          visibility: 'private',
          title: input.title,
          searchNormalized: normalizeSearchText(input.title),
          description: input.description,
          isAiManaged: true,
          aiSlug: input.aiSlug,
        })
        .returning();
      playlistRow = created!;
    }

    await this.db.delete(playlistTracks).where(eq(playlistTracks.playlistId, playlistRow.id));
    const uniqueIds = [...new Set(input.trackIds)];
    for (const [idx, trackId] of uniqueIds.entries()) {
      await this.db
        .insert(playlistTracks)
        .values({ playlistId: playlistRow.id, trackId, position: idx })
        .onConflictDoNothing();
    }

    return {
      id: playlistRow.id,
      ownerId: playlistRow.ownerId,
      visibility: playlistRow.visibility,
      title: playlistRow.title,
      description: playlistRow.description,
      trackCount: uniqueIds.length,
      isAiManaged: true,
      aiSlug: playlistRow.aiSlug ?? input.aiSlug,
      updatedAt: playlistRow.updatedAt,
    };
  }

  async addTrackToPlaylist(playlistId: number, ownerId: number, trackId: number): Promise<boolean> {
    const [playlist] = await this.db
      .select()
      .from(playlists)
      .where(and(eq(playlists.id, playlistId), eq(playlists.ownerId, ownerId)))
      .limit(1);
    if (!playlist) return false;

    const [maxPos] = await this.db
      .select({ pos: sql<number>`COALESCE(MAX(${playlistTracks.position}), -1)::int` })
      .from(playlistTracks)
      .where(eq(playlistTracks.playlistId, playlistId));

    await this.db
      .insert(playlistTracks)
      .values({
        playlistId,
        trackId,
        position: (maxPos?.pos ?? -1) + 1,
      })
      .onConflictDoNothing();
    return true;
  }

  async getPlaylistDetailForViewer(playlistId: number, viewerUserId?: number | null) {
    const [p] = await this.db.select().from(playlists).where(eq(playlists.id, playlistId)).limit(1);
    if (!p) return null;
    if (p.visibility === 'private' && p.ownerId !== viewerUserId) return null;

    const links = await this.db
      .select()
      .from(playlistTracks)
      .where(eq(playlistTracks.playlistId, playlistId))
      .orderBy(playlistTracks.position);

    let orderedTracks: TrackRecord[] = [];
    if (links.length > 0) {
      const rows = await this.db
        .select()
        .from(tracks)
        .where(
          inArray(
            tracks.id,
            links.map((l) => l.trackId),
          ),
        );
      const hydrated = await this.hydrateTracks(rows, viewerUserId);
      const map = new Map(hydrated.map((t) => [t.id, t]));
      orderedTracks = links
        .map((l) => map.get(l.trackId))
        .filter((t): t is TrackRecord => Boolean(t));
    }

    return {
      playlist: {
        id: p.id,
        ownerId: p.ownerId,
        visibility: p.visibility,
        title: p.title,
        description: p.description,
        trackCount: orderedTracks.length,
        isAiManaged: p.isAiManaged,
        aiSlug: p.aiSlug ?? null,
        updatedAt: p.updatedAt,
      },
      tracks: orderedTracks,
    };
  }

  async removeTrackFromPlaylist(
    playlistId: number,
    ownerId: number,
    trackId: number,
  ): Promise<boolean> {
    const [p] = await this.db
      .select()
      .from(playlists)
      .where(and(eq(playlists.id, playlistId), eq(playlists.ownerId, ownerId)))
      .limit(1);
    if (!p) return false;
    await this.db
      .delete(playlistTracks)
      .where(and(eq(playlistTracks.playlistId, playlistId), eq(playlistTracks.trackId, trackId)));
    return true;
  }

  async deletePlaylist(playlistId: number, ownerId: number): Promise<boolean> {
    const deleted = await this.db
      .delete(playlists)
      .where(and(eq(playlists.id, playlistId), eq(playlists.ownerId, ownerId)))
      .returning();
    return deleted.length > 0;
  }

  async updateTrackMetadata(
    trackId: number,
    ownerId: number,
    patch: { title: string },
  ): Promise<TrackRecord | null> {
    const cleanTitle = patch.title.trim();
    if (!cleanTitle) return null;
    const [updated] = await this.db
      .update(tracks)
      .set({
        title: cleanTitle,
        searchNormalized: normalizeSearchText(cleanTitle),
        updatedAt: new Date(),
      })
      .where(and(eq(tracks.id, trackId), eq(tracks.ownerId, ownerId)))
      .returning();
    if (!updated) return null;
    const [hydrated] = await this.hydrateTracks([updated], ownerId);
    return hydrated ?? null;
  }

  async enrichTrackMetadata(
    trackId: number,
    ownerId: number,
    patch: Parameters<MusicRepository['enrichTrackMetadata']>[2],
  ): Promise<TrackRecord | null> {
    const [existing] = await this.db
      .select()
      .from(tracks)
      .where(and(eq(tracks.id, trackId), eq(tracks.ownerId, ownerId)))
      .limit(1);
    if (!existing) return null;

    let primaryArtistId = existing.primaryArtistId;
    if (patch.artistName?.trim()) {
      primaryArtistId = await findOrCreateCatalogArtist(this.db, patch.artistName);
      await this.db
        .insert(trackArtists)
        .values({ trackId, artistId: primaryArtistId, role: 'primary' })
        .onConflictDoNothing();
    }

    if (patch.genres?.length) {
      for (const rawGenre of patch.genres.slice(0, 6)) {
        const cleanGenre = rawGenre.trim().slice(0, 120);
        if (!cleanGenre) continue;
        const normGenre = normalizeSearchText(cleanGenre);
        await this.db
          .insert(genres)
          .values({ name: cleanGenre, searchNormalized: normGenre })
          .onConflictDoNothing();
        const [genreRow] = await this.db
          .select()
          .from(genres)
          .where(eq(genres.name, cleanGenre))
          .limit(1);
        if (genreRow) {
          await this.db
            .insert(trackGenres)
            .values({ trackId, genreId: genreRow.id })
            .onConflictDoNothing();
        }
      }
    }

    const nextTitle = patch.title?.trim() || existing.title;
    const albumId = patch.albumTitle?.trim()
      ? await findOrCreateCatalogAlbum(this.db, patch.albumTitle, primaryArtistId)
      : undefined;
    const [updated] = await this.db
      .update(tracks)
      .set({
        title: nextTitle,
        searchNormalized: normalizeSearchText(nextTitle),
        primaryArtistId,
        albumId,
        ...(patch.releaseYear !== undefined ? { releaseYear: patch.releaseYear } : {}),
        ...(patch.artworkKey ? { artworkKey: patch.artworkKey } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(tracks.id, trackId), eq(tracks.ownerId, ownerId)))
      .returning();

    if (!updated) return null;
    const [hydrated] = await this.hydrateTracks([updated], ownerId);
    return hydrated ?? null;
  }

  async deleteTrack(trackId: number, ownerId: number): Promise<TrackRecord | null> {
    const existing = await this.getTrackForViewer(trackId, ownerId);
    if (!existing || existing.ownerId !== ownerId) {
      return null;
    }
    const deleted = await this.db
      .delete(tracks)
      .where(and(eq(tracks.id, trackId), eq(tracks.ownerId, ownerId)))
      .returning();
    return deleted.length > 0 ? existing : null;
  }

  async createSmartPlaylist(input: {
    ownerId: number;
    title: string;
    description?: string;
    rules: SmartPlaylistRulesJson;
  }) {
    const [created] = await this.db
      .insert(smartPlaylists)
      .values({
        ownerId: input.ownerId,
        title: input.title,
        description: input.description ?? null,
        rules: input.rules,
      })
      .returning();

    const { items } = await this.listTracks({
      viewerUserId: input.ownerId,
      query: input.rules.query,
      minBpm: input.rules.minBpm,
      maxBpm: input.rules.maxBpm,
      page: 1,
      limit: input.rules.limit ?? 50,
    });

    const filtered = items.filter((t) => {
      if (input.rules.onlyFavorites && !t.isFavorite) return false;
      if (input.rules.camelotKeys?.length) {
        if (
          !t.audioFeatures?.camelotKey ||
          !input.rules.camelotKeys.includes(t.audioFeatures.camelotKey)
        ) {
          return false;
        }
      }
      if (
        input.rules.minEnergy !== undefined &&
        (t.audioFeatures?.energy ?? 0) < input.rules.minEnergy
      ) {
        return false;
      }
      if (
        input.rules.maxEnergy !== undefined &&
        (t.audioFeatures?.energy ?? 1) > input.rules.maxEnergy
      ) {
        return false;
      }
      return true;
    });

    return { id: created!.id, title: created!.title, tracks: filtered };
  }

  async addFavorite(userId: number, trackId: number): Promise<void> {
    await this.db.insert(favorites).values({ userId, trackId }).onConflictDoNothing();
  }

  async removeFavorite(userId: number, trackId: number): Promise<void> {
    await this.db
      .delete(favorites)
      .where(and(eq(favorites.userId, userId), eq(favorites.trackId, trackId)));
  }

  async listFavorites(userId: number): Promise<TrackRecord[]> {
    const favRows = await this.db
      .select()
      .from(favorites)
      .where(eq(favorites.userId, userId))
      .orderBy(desc(favorites.favoritedAt));
    if (favRows.length === 0) return [];
    const rows = await this.db
      .select()
      .from(tracks)
      .where(
        inArray(
          tracks.id,
          favRows.map((f) => f.trackId),
        ),
      );
    return this.hydrateTracks(rows, userId);
  }

  async recordPlayEvent(input: {
    userId: number;
    trackId: number;
    durationPlayedMs: number;
    completed: boolean;
    skippedEarly?: boolean;
    clientPlatform: 'ios' | 'ipados' | 'macos' | 'carplay' | 'web' | 'extension' | 'api';
  }): Promise<void> {
    await this.db.insert(playHistory).values({
      userId: input.userId,
      trackId: input.trackId,
      durationPlayedMs: input.durationPlayedMs,
      completed: input.completed,
      skippedEarly: input.skippedEarly ?? false,
      clientPlatform: input.clientPlatform,
    });
  }

  async listRecentPlayHistory(userId: number, days: number) {
    const cutoff = new Date(Date.now() - days * 86_400_000);
    const rows = await this.db
      .select()
      .from(playHistory)
      .where(and(eq(playHistory.userId, userId), gte(playHistory.playedAt, cutoff)))
      .orderBy(desc(playHistory.playedAt))
      .limit(2000);
    return rows.map((r) => ({
      trackId: r.trackId,
      playedAt: r.playedAt,
      durationPlayedMs: r.durationPlayedMs,
      completed: r.completed,
      skippedEarly: r.skippedEarly,
    }));
  }

  async listAllOwnerIds(): Promise<number[]> {
    const rows = await this.db.select({ id: users.id }).from(users);
    return rows.map((r) => r.id);
  }

  async getUserListeningStats(userId: number) {
    const [{ total }] = await Promise.all([
      this.listTracks({ viewerUserId: userId, page: 1, limit: 1 }),
    ]);
    const favs = await this.listFavorites(userId);
    const pls = await this.listPlaylistsForViewer(userId);
    const historyRows = await this.db
      .select()
      .from(playHistory)
      .where(eq(playHistory.userId, userId))
      .orderBy(desc(playHistory.playedAt))
      .limit(20);

    const [agg] = await this.db
      .select({
        plays: sql<number>`count(*)::int`,
        durationMs: sql<number>`COALESCE(SUM(${playHistory.durationPlayedMs}), 0)::int`,
      })
      .from(playHistory)
      .where(eq(playHistory.userId, userId));

    const uniqueRecentIds = [...new Set(historyRows.map((h) => h.trackId))].slice(0, 8);
    let recentTracks: TrackRecord[] = [];
    if (uniqueRecentIds.length > 0) {
      const rows = await this.db.select().from(tracks).where(inArray(tracks.id, uniqueRecentIds));
      recentTracks = await this.hydrateTracks(rows, userId);
    }

    return {
      totalTracksVisible: total,
      totalFavorites: favs.length,
      totalPlaylists: pls.filter((p) => p.ownerId === userId).length,
      totalPlays: agg?.plays ?? 0,
      totalDurationPlayedMs: agg?.durationMs ?? 0,
      recentTracks,
    };
  }

  async getPlaybackSession(userId: number) {
    const [row] = await this.db
      .select()
      .from(playbackSessions)
      .where(eq(playbackSessions.userId, userId))
      .limit(1);
    if (!row) {
      return {
        userId,
        currentTrackId: null,
        positionMs: 0,
        isPlaying: false,
        repeatMode: 'off' as const,
        shuffleEnabled: false,
        queueTrackIds: [],
        activeDeviceId: null,
        activeDeviceName: null,
        activePlatform: 'ios' as const,
        updatedAt: new Date(),
      };
    }
    return row;
  }

  async upsertPlaybackSession(input: Parameters<MusicRepository['upsertPlaybackSession']>[0]) {
    const now = new Date();
    const [row] = await this.db
      .insert(playbackSessions)
      .values({
        userId: input.userId,
        currentTrackId: input.currentTrackId,
        positionMs: input.positionMs,
        isPlaying: input.isPlaying,
        repeatMode: input.repeatMode,
        shuffleEnabled: input.shuffleEnabled,
        queueTrackIds: input.queueTrackIds,
        activeDeviceId: input.deviceId,
        activeDeviceName: input.deviceName,
        activePlatform: input.platform,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: playbackSessions.userId,
        set: {
          currentTrackId: input.currentTrackId,
          positionMs: input.positionMs,
          isPlaying: input.isPlaying,
          repeatMode: input.repeatMode,
          shuffleEnabled: input.shuffleEnabled,
          queueTrackIds: input.queueTrackIds,
          activeDeviceId: input.deviceId,
          activeDeviceName: input.deviceName,
          activePlatform: input.platform,
          updatedAt: now,
        },
      })
      .returning();
    return row!;
  }

  async createMix(input: Parameters<MusicRepository['createMix']>[0]) {
    const [created] = await this.db
      .insert(mixes)
      .values({
        ownerId: input.ownerId,
        title: input.title,
        mixType: input.mixType,
        energyFlow: input.energyFlow,
        targetBpm: input.targetBpm,
        status: 'queued',
        progressPercent: 0,
      })
      .returning();

    for (const [idx, trackId] of input.trackIds.entries()) {
      await this.db.insert(mixSegments).values({
        mixId: created!.id,
        trackId,
        position: idx,
      });
    }

    return {
      id: created!.id,
      ownerId: created!.ownerId,
      title: created!.title,
      mixType: created!.mixType,
      status: created!.status,
      progressPercent: created!.progressPercent,
      targetBpm: created!.targetBpm,
      energyFlow: created!.energyFlow,
      durationMs: created!.durationMs,
      trackIds: input.trackIds,
      createdAt: created!.createdAt,
    };
  }

  async listMixes(ownerId: number) {
    const rows = await this.db
      .select()
      .from(mixes)
      .where(eq(mixes.ownerId, ownerId))
      .orderBy(desc(mixes.createdAt));

    return Promise.all(
      rows.map(async (m) => {
        const segs = await this.db
          .select()
          .from(mixSegments)
          .where(eq(mixSegments.mixId, m.id))
          .orderBy(mixSegments.position);
        return {
          id: m.id,
          ownerId: m.ownerId,
          title: m.title,
          mixType: m.mixType,
          status: m.status,
          progressPercent: m.progressPercent,
          targetBpm: m.targetBpm,
          energyFlow: m.energyFlow,
          durationMs: m.durationMs,
          trackIds: segs.map((s) => s.trackId),
          createdAt: m.createdAt,
        };
      }),
    );
  }
}

function nePrivateCondition() {
  return or(eq(tracks.visibility, 'shared'), eq(tracks.visibility, 'public_link'))!;
}

function visibleTrackCondition(viewerUserId?: number | null) {
  return viewerUserId
    ? or(eq(tracks.ownerId, viewerUserId), nePrivateCondition())!
    : nePrivateCondition();
}

const facetCollator = new Intl.Collator('vi', { sensitivity: 'base' });

function sortTrackFacets(facets: TrackFacets): TrackFacets {
  const byName = (a: { name: string; id: number }, b: { name: string; id: number }) =>
    facetCollator.compare(a.name, b.name) || a.id - b.id;
  facets.artists.sort(byName);
  facets.albums.sort(byName);
  facets.genres.sort(facetCollator.compare);
  return facets;
}

// Re-export unused helpers cleanly if needed
void gte;
void lte;
void getCompatibleCamelotKeys;

/**
 * Fast In-Memory Repository implementing exact multi-user scoping & Camelot radio semantics
 * for unit/integration tests and deterministic OpenAPI spec export.
 */
export class InMemoryMusicRepository implements MusicRepository {
  private usersSeq = 1;
  private tracksSeq = 1;
  private playlistsSeq = 1;
  private smartSeq = 1;
  private mixesSeq = 1;

  private readonly usersMap = new Map<number, UserEntity>();
  private readonly tokensMap = new Map<
    string,
    {
      userId: number;
      clientPlatform: 'ios' | 'ipados' | 'macos' | 'carplay' | 'web' | 'extension' | 'api';
      deviceName: string | null;
      expiresAt: Date;
      revokedAt: Date | null;
    }
  >();
  private readonly tracksMap = new Map<
    number,
    Omit<TrackRecord, 'isFavorite' | 'hasSyncedLyrics'>
  >();
  private readonly artistNames = new Map<string, { id: number; name: string; role: string }>();
  private readonly trackAlbums = new Map<string, TrackAlbum>();
  private readonly lyricsMap = new Map<
    string,
    {
      trackId: number;
      language: string;
      isSynced: boolean;
      source: 'embedded' | 'lrclib' | 'whisper' | 'manual';
      plainText: string | null;
      lrcContent: string | null;
      updatedAt: Date;
    }
  >();
  private readonly playlistsMap = new Map<
    number,
    {
      id: number;
      ownerId: number;
      visibility: 'private' | 'shared' | 'public_link';
      title: string;
      description: string | null;
      trackIds: number[];
      isAiManaged: boolean;
      aiSlug: string | null;
      updatedAt: Date;
    }
  >();
  private readonly favoritesSet = new Set<string>(); // `${userId}:${trackId}`
  private readonly playEvents: Array<{
    userId: number;
    trackId: number;
    playedAt: Date;
    durationPlayedMs: number;
    completed: boolean;
    skippedEarly: boolean;
  }> = [];
  private readonly sessionsMap = new Map<
    number,
    Awaited<ReturnType<MusicRepository['getPlaybackSession']>>
  >();
  private readonly mixesList: Awaited<ReturnType<MusicRepository['listMixes']>> = [];

  private toView(
    base: Omit<TrackRecord, 'isFavorite' | 'hasSyncedLyrics'>,
    viewerUserId?: number | null,
  ): TrackRecord {
    const hasSynced = [...this.lyricsMap.values()].some((l) => l.trackId === base.id && l.isSynced);
    return {
      ...base,
      hasSyncedLyrics: hasSynced,
      isFavorite: viewerUserId ? this.favoritesSet.has(`${viewerUserId}:${base.id}`) : false,
    };
  }

  async countUsers(): Promise<number> {
    return this.usersMap.size;
  }

  async createUser(input: {
    email: string;
    username: string;
    passwordHash: string;
    displayName?: string;
    role?: 'admin' | 'member';
  }): Promise<UserEntity> {
    for (const u of this.usersMap.values()) {
      if (u.email === input.email.toLowerCase() || u.username === input.username) {
        throw new Error('DUPLICATE_USER');
      }
    }
    const entity: UserEntity = {
      id: this.usersSeq++,
      email: input.email.toLowerCase(),
      username: input.username,
      passwordHash: input.passwordHash,
      displayName: input.displayName ?? null,
      avatarKey: null,
      role: input.role ?? (this.usersMap.size === 0 ? 'admin' : 'member'),
      isActive: true,
      storageQuotaBytes: 53_687_091_200,
      preferences: {},
      createdAt: new Date(),
    };
    this.usersMap.set(entity.id, entity);
    return entity;
  }

  async findUserByLogin(emailOrUsername: string): Promise<UserEntity | null> {
    const lowered = emailOrUsername.toLowerCase();
    for (const u of this.usersMap.values()) {
      if (u.email === lowered || u.username === emailOrUsername) return u;
    }
    return null;
  }

  async findUserById(userId: number): Promise<UserEntity | null> {
    return this.usersMap.get(userId) ?? null;
  }

  async updateUserProfile(
    userId: number,
    patch: { displayName?: string; preferences?: UserPreferencesJson },
  ): Promise<UserEntity | null> {
    const existing = this.usersMap.get(userId);
    if (!existing) return null;
    const updated: UserEntity = {
      ...existing,
      displayName: patch.displayName !== undefined ? patch.displayName : existing.displayName,
      preferences: patch.preferences
        ? { ...existing.preferences, ...patch.preferences }
        : existing.preferences,
    };
    this.usersMap.set(userId, updated);
    return updated;
  }

  async updateUserPassword(userId: number, passwordHash: string): Promise<boolean> {
    const existing = this.usersMap.get(userId);
    if (!existing) return false;
    this.usersMap.set(userId, { ...existing, passwordHash });
    return true;
  }

  async saveRefreshToken(input: Parameters<MusicRepository['saveRefreshToken']>[0]): Promise<void> {
    this.tokensMap.set(input.tokenHash, {
      userId: input.userId,
      clientPlatform: input.clientPlatform,
      deviceName: input.deviceName ?? null,
      expiresAt: input.expiresAt,
      revokedAt: null,
    });
  }

  async consumeRefreshToken(tokenHash: string) {
    const entry = this.tokensMap.get(tokenHash);
    if (!entry || entry.revokedAt || entry.expiresAt.getTime() < Date.now()) return null;
    entry.revokedAt = new Date();
    return {
      userId: entry.userId,
      clientPlatform: entry.clientPlatform,
      deviceName: entry.deviceName,
    };
  }

  async revokeRefreshToken(tokenHash: string): Promise<void> {
    const entry = this.tokensMap.get(tokenHash);
    if (entry) entry.revokedAt = new Date();
  }

  async revokeAllUserRefreshTokens(userId: number): Promise<void> {
    const now = new Date();
    for (const entry of this.tokensMap.values()) {
      if (entry.userId === userId && !entry.revokedAt) {
        entry.revokedAt = now;
      }
    }
  }

  async findTrackByContentHash(sha256: string, viewerUserId: number): Promise<TrackRecord | null> {
    for (const t of this.tracksMap.values()) {
      if (
        t.contentHashSha256 === sha256 &&
        (t.ownerId === viewerUserId || t.visibility !== 'private')
      ) {
        return this.toView(t, viewerUserId);
      }
    }
    return null;
  }

  async findTrackBySourceRef(sourceRef: string, viewerUserId: number): Promise<TrackRecord | null> {
    for (const t of this.tracksMap.values()) {
      if (t.sourceRef === sourceRef && (t.ownerId === viewerUserId || t.visibility !== 'private')) {
        return this.toView(t, viewerUserId);
      }
    }
    return null;
  }

  async createTrack(input: Parameters<MusicRepository['createTrack']>[0]): Promise<TrackRecord> {
    const id = this.tracksSeq++;
    const base: Omit<TrackRecord, 'isFavorite' | 'hasSyncedLyrics'> = {
      id,
      ownerId: input.ownerId,
      visibility: input.visibility,
      title: input.title,
      searchNormalized: normalizeSearchText(input.title),
      releaseYear: null,
      durationMs: 210_000,
      status: input.status,
      analysisStatus: input.bpm ? 'done' : 'pending',
      sourceType: input.sourceType,
      sourceUrl: input.sourceUrl ?? null,
      sourceRef: input.sourceRef ?? null,
      contentHashSha256: input.contentHashSha256 ?? null,
      fileSizeBytes: input.fileSizeBytes ?? null,
      masterKey: input.masterKey ?? null,
      hlsCmafMasterKey:
        input.hlsCmafMasterKey ??
        (input.status === 'ready' ? `audio/cmaf/${id}/master.m3u8` : null),
      losslessKey: input.losslessKey ?? null,
      artworkKey: input.artworkKey ?? null,
      blurhash: null,
      isGaplessAlbum: false,
      album: null,
      artists: [],
      genres: [],
      audioFeatures:
        input.bpm || input.camelotKey || input.energy !== undefined
          ? {
              bpm: input.bpm ?? null,
              musicalKey: null,
              camelotKey: input.camelotKey ?? null,
              loudnessLufs: -14.0,
              energy: input.energy ?? null,
              introEndSec: 8,
              outroStartSec: 195,
              waveformKey: null,
              stemsPrefixKey: null,
            }
          : null,
      createdAt: new Date(),
    };
    this.tracksMap.set(id, base);
    return this.toView(base, input.ownerId);
  }

  async markTrackQueuedAfterUpload(
    trackId: number,
    ownerId: number,
    objectKey: string,
  ): Promise<TrackRecord | null> {
    const existing = this.tracksMap.get(trackId);
    if (!existing || existing.ownerId !== ownerId) return null;
    existing.masterKey = objectKey;
    existing.status = 'queued';
    return this.toView(existing, ownerId);
  }

  async getTrackForViewer(
    trackId: number,
    viewerUserId?: number | null,
  ): Promise<TrackRecord | null> {
    const existing = this.tracksMap.get(trackId);
    if (!existing) return null;
    if (existing.visibility === 'private' && existing.ownerId !== viewerUserId) return null;
    return this.toView(existing, viewerUserId);
  }

  async listTracks(filter: ListTracksFilter): Promise<{ items: TrackRecord[]; total: number }> {
    const normQuery = filter.query ? normalizeSearchText(filter.query) : '';
    const matched = [...this.tracksMap.values()]
      .filter((t) => {
        if (filter.onlyMine && filter.viewerUserId) return t.ownerId === filter.viewerUserId;
        return t.visibility !== 'private' || t.ownerId === filter.viewerUserId;
      })
      .filter(
        (t) =>
          !normQuery ||
          t.searchNormalized.includes(normQuery) ||
          t.artists.some((artist) => normalizeSearchText(artist.name).includes(normQuery)),
      )
      .filter(
        (t) => filter.artistId === undefined || t.artists.some((a) => a.id === filter.artistId),
      )
      .filter((t) => filter.albumId === undefined || (t.album?.id ?? 0) === filter.albumId)
      .filter((t) => filter.genre === undefined || t.genres.includes(filter.genre))
      .filter((t) => filter.scope !== 'processing' || t.status !== 'ready')
      .filter(
        (t) =>
          filter.scope !== 'favorites' || this.favoritesSet.has(`${filter.viewerUserId}:${t.id}`),
      )
      .filter((t) =>
        filter.minBpm !== undefined ? (t.audioFeatures?.bpm ?? 0) >= filter.minBpm : true,
      )
      .filter((t) =>
        filter.maxBpm !== undefined ? (t.audioFeatures?.bpm ?? 999) <= filter.maxBpm : true,
      )
      .filter((t) =>
        filter.camelotKey ? t.audioFeatures?.camelotKey === filter.camelotKey : true,
      );

    matched.sort((a, b) => {
      if (filter.sort === 'title') {
        const left = a.searchNormalized || a.title.toLowerCase();
        const right = b.searchNormalized || b.title.toLowerCase();
        if (left !== right) return left < right ? -1 : 1;
        return a.id - b.id;
      }
      return b.createdAt.getTime() - a.createdAt.getTime() || b.id - a.id;
    });

    const offset = (filter.page - 1) * filter.limit;
    return {
      items: matched
        .slice(offset, offset + filter.limit)
        .map((t) => this.toView(t, filter.viewerUserId)),
      total: matched.length,
    };
  }

  async listTrackFacets(viewerUserId: number | null): Promise<TrackFacets> {
    const artistOptions = new Map<number, { id: number; name: string }>();
    const albumOptions = new Map<number, { id: number; name: string }>();
    const genreOptions = new Set<string>();
    for (const track of this.tracksMap.values()) {
      if (track.visibility === 'private' && track.ownerId !== viewerUserId) continue;
      for (const { id, name } of track.artists) artistOptions.set(id, { id, name });
      if (track.album)
        albumOptions.set(track.album.id, { id: track.album.id, name: track.album.title });
      for (const genre of track.genres) genreOptions.add(genre);
    }
    return sortTrackFacets({
      artists: [...artistOptions.values()],
      albums: [...albumOptions.values()],
      genres: [...genreOptions],
    });
  }

  async getTrackRadio(
    trackId: number,
    viewerUserId: number | null,
    limit: number,
  ): Promise<TrackRecord[]> {
    const seed = await this.getTrackForViewer(trackId, viewerUserId);
    if (!seed) return [];
    const { items } = await this.listTracks({ viewerUserId, page: 1, limit: 100 });
    return items
      .filter((t) => t.id !== trackId)
      .sort(
        (a, b) =>
          scoreHarmonicTransition(seed.audioFeatures ?? {}, b.audioFeatures ?? {}) -
          scoreHarmonicTransition(seed.audioFeatures ?? {}, a.audioFeatures ?? {}),
      )
      .slice(0, limit);
  }

  async getLyrics(trackId: number, language = 'vi') {
    return (
      this.lyricsMap.get(`${trackId}:${language}`) ??
      [...this.lyricsMap.values()].find((l) => l.trackId === trackId) ??
      null
    );
  }

  async upsertLyrics(input: {
    trackId: number;
    language: string;
    lrcContent?: string;
    plainText?: string;
    source: 'embedded' | 'lrclib' | 'whisper' | 'manual';
  }) {
    const isSynced = Boolean(input.lrcContent && parseLrc(input.lrcContent).lines.length > 0);
    const doc = {
      trackId: input.trackId,
      language: input.language,
      isSynced,
      source: input.source,
      plainText: input.plainText ?? null,
      lrcContent: input.lrcContent ?? null,
      updatedAt: new Date(),
    };
    this.lyricsMap.set(`${input.trackId}:${input.language}`, doc);
    return doc;
  }

  async createPlaylist(input: {
    ownerId: number;
    title: string;
    description?: string;
    visibility: 'private' | 'shared' | 'public_link';
  }) {
    const created = {
      id: this.playlistsSeq++,
      ownerId: input.ownerId,
      visibility: input.visibility,
      title: input.title,
      description: input.description ?? null,
      trackIds: [] as number[],
      isAiManaged: false,
      aiSlug: null as string | null,
      updatedAt: new Date(),
    };
    this.playlistsMap.set(created.id, created);
    return created;
  }

  async listPlaylistsForViewer(viewerUserId?: number | null) {
    return [...this.playlistsMap.values()]
      .filter((p) => p.visibility !== 'private' || p.ownerId === viewerUserId)
      .map((p) => ({
        id: p.id,
        ownerId: p.ownerId,
        visibility: p.visibility,
        title: p.title,
        description: p.description,
        trackCount: p.trackIds.length,
        isAiManaged: p.isAiManaged,
        aiSlug: p.aiSlug,
        updatedAt: p.updatedAt,
      }));
  }

  async upsertAiManagedPlaylist(input: {
    ownerId: number;
    aiSlug: string;
    title: string;
    description: string;
    trackIds: number[];
  }) {
    let existing = [...this.playlistsMap.values()].find(
      (p) => p.ownerId === input.ownerId && p.aiSlug === input.aiSlug,
    );
    const uniqueIds = [...new Set(input.trackIds)];
    if (existing) {
      existing.title = input.title;
      existing.description = input.description;
      existing.trackIds = uniqueIds;
      existing.isAiManaged = true;
      existing.updatedAt = new Date();
    } else {
      existing = {
        id: this.playlistsSeq++,
        ownerId: input.ownerId,
        visibility: 'private',
        title: input.title,
        description: input.description,
        trackIds: uniqueIds,
        isAiManaged: true,
        aiSlug: input.aiSlug,
        updatedAt: new Date(),
      };
      this.playlistsMap.set(existing.id, existing);
    }
    return {
      id: existing.id,
      ownerId: existing.ownerId,
      visibility: existing.visibility,
      title: existing.title,
      description: existing.description,
      trackCount: existing.trackIds.length,
      isAiManaged: true,
      aiSlug: existing.aiSlug,
      updatedAt: existing.updatedAt,
    };
  }

  async addTrackToPlaylist(playlistId: number, ownerId: number, trackId: number): Promise<boolean> {
    const playlist = this.playlistsMap.get(playlistId);
    if (!playlist || playlist.ownerId !== ownerId) return false;
    if (!playlist.trackIds.includes(trackId)) {
      playlist.trackIds.push(trackId);
      playlist.updatedAt = new Date();
    }
    return true;
  }

  async getPlaylistDetailForViewer(playlistId: number, viewerUserId?: number | null) {
    const p = this.playlistsMap.get(playlistId);
    if (!p) return null;
    if (p.visibility === 'private' && p.ownerId !== viewerUserId) return null;
    const items: TrackRecord[] = [];
    for (const tid of p.trackIds) {
      const tr = await this.getTrackForViewer(tid, viewerUserId);
      if (tr) items.push(tr);
    }
    return {
      playlist: {
        id: p.id,
        ownerId: p.ownerId,
        visibility: p.visibility,
        title: p.title,
        description: p.description,
        trackCount: items.length,
        isAiManaged: p.isAiManaged,
        aiSlug: p.aiSlug,
        updatedAt: p.updatedAt,
      },
      tracks: items,
    };
  }

  async removeTrackFromPlaylist(
    playlistId: number,
    ownerId: number,
    trackId: number,
  ): Promise<boolean> {
    const p = this.playlistsMap.get(playlistId);
    if (!p || p.ownerId !== ownerId) return false;
    p.trackIds = p.trackIds.filter((id) => id !== trackId);
    p.updatedAt = new Date();
    return true;
  }

  async deletePlaylist(playlistId: number, ownerId: number): Promise<boolean> {
    const p = this.playlistsMap.get(playlistId);
    if (!p || p.ownerId !== ownerId) return false;
    this.playlistsMap.delete(playlistId);
    return true;
  }

  async updateTrackMetadata(
    trackId: number,
    ownerId: number,
    patch: { title: string },
  ): Promise<TrackRecord | null> {
    const existing = this.tracksMap.get(trackId);
    if (!existing || existing.ownerId !== ownerId) return null;
    const cleanTitle = patch.title.trim();
    if (!cleanTitle) return null;
    const updated = {
      ...existing,
      title: cleanTitle,
      searchNormalized: normalizeSearchText(cleanTitle),
    };
    this.tracksMap.set(trackId, updated);
    return this.toView(updated, ownerId);
  }

  async enrichTrackMetadata(
    trackId: number,
    ownerId: number,
    patch: Parameters<MusicRepository['enrichTrackMetadata']>[2],
  ): Promise<TrackRecord | null> {
    const existing = this.tracksMap.get(trackId);
    if (!existing || existing.ownerId !== ownerId) return null;
    const nextTitle = patch.title?.trim() || existing.title;
    let nextArtists = existing.artists;
    const artistName = patch.artistName?.trim();
    if (artistName) {
      const key = normalizeSearchText(artistName) || artistName.toLowerCase();
      const artist = this.artistNames.get(key) ?? {
        id: this.artistNames.size + 1,
        name: artistName,
        role: 'primary',
      };
      this.artistNames.set(key, artist);
      nextArtists = [artist, ...existing.artists.filter((current) => current.id !== artist.id)];
    }
    let album = existing.album;
    const albumTitle = patch.albumTitle?.trim();
    if (albumTitle) {
      const key = `${nextArtists[0]?.id ?? 0}:${normalizeSearchText(albumTitle) || albumTitle.toLowerCase()}`;
      album = this.trackAlbums.get(key) ?? {
        id: this.trackAlbums.size + 1,
        title: albumTitle,
        releaseYear: null,
        artworkKey: null,
        blurhash: null,
        isGaplessAlbum: false,
      };
      this.trackAlbums.set(key, album);
    }
    const nextGenres = patch.genres?.length
      ? [...new Set([...existing.genres, ...patch.genres.map((g) => g.trim()).filter(Boolean)])]
      : existing.genres;
    const updated = {
      ...existing,
      title: nextTitle,
      searchNormalized: normalizeSearchText(nextTitle),
      artists: nextArtists,
      album,
      genres: nextGenres,
      releaseYear: patch.releaseYear !== undefined ? patch.releaseYear : existing.releaseYear,
      artworkKey: patch.artworkKey ?? existing.artworkKey,
    };
    this.tracksMap.set(trackId, updated);
    return this.toView(updated, ownerId);
  }

  async deleteTrack(trackId: number, ownerId: number): Promise<TrackRecord | null> {
    const existing = this.tracksMap.get(trackId);
    if (!existing || existing.ownerId !== ownerId) return null;

    const snapshot = this.toView(existing, ownerId);
    this.tracksMap.delete(trackId);

    for (const favKey of [...this.favoritesSet]) {
      if (favKey.endsWith(`:${trackId}`)) {
        this.favoritesSet.delete(favKey);
      }
    }
    for (const pl of this.playlistsMap.values()) {
      pl.trackIds = pl.trackIds.filter((id) => id !== trackId);
    }
    for (const [key, doc] of this.lyricsMap.entries()) {
      if (doc.trackId === trackId) {
        this.lyricsMap.delete(key);
      }
    }
    for (const session of this.sessionsMap.values()) {
      if (session.currentTrackId === trackId) {
        session.currentTrackId = null;
        session.isPlaying = false;
      }
      session.queueTrackIds = session.queueTrackIds.filter((id) => id !== trackId);
    }
    return snapshot;
  }

  async createSmartPlaylist(input: {
    ownerId: number;
    title: string;
    description?: string;
    rules: SmartPlaylistRulesJson;
  }) {
    const id = this.smartSeq++;
    const { items } = await this.listTracks({
      viewerUserId: input.ownerId,
      query: input.rules.query,
      minBpm: input.rules.minBpm,
      maxBpm: input.rules.maxBpm,
      page: 1,
      limit: input.rules.limit ?? 50,
    });
    const filtered = items.filter((t) => {
      if (input.rules.onlyFavorites && !t.isFavorite) return false;
      if (input.rules.camelotKeys?.length) {
        return Boolean(
          t.audioFeatures?.camelotKey &&
            input.rules.camelotKeys.includes(t.audioFeatures.camelotKey),
        );
      }
      return true;
    });
    return { id, title: input.title, tracks: filtered };
  }

  async addFavorite(userId: number, trackId: number): Promise<void> {
    this.favoritesSet.add(`${userId}:${trackId}`);
  }

  async removeFavorite(userId: number, trackId: number): Promise<void> {
    this.favoritesSet.delete(`${userId}:${trackId}`);
  }

  async listFavorites(userId: number): Promise<TrackRecord[]> {
    const result: TrackRecord[] = [];
    for (const key of this.favoritesSet) {
      const [uStr, tStr] = key.split(':');
      if (Number(uStr) === userId) {
        const track = await this.getTrackForViewer(Number(tStr), userId);
        if (track) result.push(track);
      }
    }
    return result;
  }

  async recordPlayEvent(input: {
    userId: number;
    trackId: number;
    durationPlayedMs: number;
    completed: boolean;
    skippedEarly?: boolean;
    clientPlatform: 'ios' | 'ipados' | 'macos' | 'carplay' | 'web' | 'extension' | 'api';
  }): Promise<void> {
    this.playEvents.unshift({
      userId: input.userId,
      trackId: input.trackId,
      playedAt: new Date(),
      durationPlayedMs: input.durationPlayedMs,
      completed: input.completed,
      skippedEarly: input.skippedEarly ?? false,
    });
  }

  async listRecentPlayHistory(userId: number, days: number) {
    const cutoff = Date.now() - days * 86_400_000;
    return this.playEvents
      .filter((e) => e.userId === userId && e.playedAt.getTime() >= cutoff)
      .map((e) => ({
        trackId: e.trackId,
        playedAt: e.playedAt,
        durationPlayedMs: e.durationPlayedMs,
        completed: e.completed,
        skippedEarly: e.skippedEarly,
      }));
  }

  async listAllOwnerIds(): Promise<number[]> {
    return [...this.usersMap.keys()];
  }

  async getUserListeningStats(userId: number) {
    const { total } = await this.listTracks({ viewerUserId: userId, page: 1, limit: 1 });
    const favs = await this.listFavorites(userId);
    const pls = (await this.listPlaylistsForViewer(userId)).filter((p) => p.ownerId === userId);
    const userEvents = this.playEvents.filter((e) => e.userId === userId);
    const totalDurationPlayedMs = userEvents.reduce((acc, e) => acc + e.durationPlayedMs, 0);
    const recentIds = [...new Set(userEvents.map((e) => e.trackId))].slice(0, 8);
    const recentTracks: TrackRecord[] = [];
    for (const id of recentIds) {
      const tr = await this.getTrackForViewer(id, userId);
      if (tr) recentTracks.push(tr);
    }
    return {
      totalTracksVisible: total,
      totalFavorites: favs.length,
      totalPlaylists: pls.length,
      totalPlays: userEvents.length,
      totalDurationPlayedMs,
      recentTracks,
    };
  }

  async getPlaybackSession(userId: number) {
    return (
      this.sessionsMap.get(userId) ?? {
        userId,
        currentTrackId: null,
        positionMs: 0,
        isPlaying: false,
        repeatMode: 'off' as const,
        shuffleEnabled: false,
        queueTrackIds: [],
        activeDeviceId: null,
        activeDeviceName: null,
        activePlatform: 'ios' as const,
        updatedAt: new Date(),
      }
    );
  }

  async upsertPlaybackSession(input: Parameters<MusicRepository['upsertPlaybackSession']>[0]) {
    const state = {
      userId: input.userId,
      currentTrackId: input.currentTrackId,
      positionMs: input.positionMs,
      isPlaying: input.isPlaying,
      repeatMode: input.repeatMode,
      shuffleEnabled: input.shuffleEnabled,
      queueTrackIds: input.queueTrackIds,
      activeDeviceId: input.deviceId,
      activeDeviceName: input.deviceName,
      activePlatform: input.platform,
      updatedAt: new Date(),
    };
    this.sessionsMap.set(input.userId, state);
    return state;
  }

  async createMix(input: Parameters<MusicRepository['createMix']>[0]) {
    const mix = {
      id: this.mixesSeq++,
      ownerId: input.ownerId,
      title: input.title,
      mixType: input.mixType,
      status: 'queued' as const,
      progressPercent: 0,
      targetBpm: input.targetBpm,
      energyFlow: input.energyFlow,
      durationMs: null,
      trackIds: input.trackIds,
      createdAt: new Date(),
    };
    this.mixesList.unshift(mix);
    return mix;
  }

  async listMixes(ownerId: number) {
    return this.mixesList.filter((m) => m.ownerId === ownerId);
  }
}
