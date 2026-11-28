import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  varchar,
  vector,
} from 'drizzle-orm/pg-core';

// ==========================================================
// PostgreSQL 17 Enumerations
// ==========================================================
export const userRoleEnum = pgEnum('user_role', ['admin', 'member']);
export const visibilityEnum = pgEnum('resource_visibility', ['private', 'shared', 'public_link']);
export const trackStatusEnum = pgEnum('track_status', [
  'uploading',
  'queued',
  'processing',
  'ready',
  'failed',
]);
export const analysisStatusEnum = pgEnum('analysis_status', [
  'pending',
  'processing',
  'done',
  'skipped',
  'failed',
]);
export const sourceTypeEnum = pgEnum('track_source_type', [
  'upload',
  'youtube',
  'youtube_music',
  'soundcloud',
  'bandcamp',
  'external',
]);
export const lyricSourceEnum = pgEnum('lyric_source', ['embedded', 'lrclib', 'whisper', 'manual']);
export const clientPlatformEnum = pgEnum('client_platform', [
  'ios',
  'ipados',
  'macos',
  'carplay',
  'web',
  'extension',
  'api',
]);
export const repeatModeEnum = pgEnum('repeat_mode', ['off', 'all', 'one']);
export const mixTypeEnum = pgEnum('mix_type', ['manual', 'auto', 'stem_ai']);
export const mixStatusEnum = pgEnum('mix_status', ['queued', 'processing', 'ready', 'failed']);
export const energyFlowEnum = pgEnum('energy_flow', ['consistent', 'progressive', 'peak_time']);

// ==========================================================
// JSONB Interfaces
// ==========================================================
export interface UserPreferencesJson {
  theme?: 'system' | 'dark' | 'light';
  crossfadeSec?: number;
  preferredStreamTier?: 'auto' | 'high_aac' | 'opus' | 'lossless_alac';
  loudnessNormalization?: boolean;
}

export interface SmartPlaylistRulesJson {
  query?: string;
  genres?: string[];
  minBpm?: number;
  maxBpm?: number;
  camelotKeys?: string[];
  minEnergy?: number;
  maxEnergy?: number;
  minYear?: number;
  maxYear?: number;
  onlyFavorites?: boolean;
  sortBy?: 'recent' | 'bpm' | 'energy' | 'random';
  limit?: number;
}

export interface TrackSectionSegment {
  label: 'intro' | 'verse' | 'chorus' | 'drop' | 'bridge' | 'outro';
  startSec: number;
  endSec: number;
}

export type AiProviderId = 'cli-agy' | 'cli-claude' | 'cli-codex' | 'api-google' | 'api-compatible';

export type AiTimeSlot = 'morning' | 'work' | 'evening' | 'late_night';

export type AiActionType =
  | 'rename_track'
  | 'enrich_metadata'
  | 'add_to_playlist'
  | 'remove_duplicate'
  | 'archive_low_engagement'
  | 'fetch_missing_track';

export type AiActionStatus = 'pending' | 'applied' | 'dismissed';

export type AiDiscoverySeedType = 'artist' | 'composer' | 'mood' | 'daily_taste';

export type AiDiscoveryStatus = 'pending' | 'approved' | 'ingesting' | 'ingested' | 'dismissed';

export interface AiTasteProfileJson {
  topGenres?: string[];
  topMoods?: string[];
  topArtists?: string[];
  preferredBpmRange?: [number, number];
  listeningPeakSlot?: AiTimeSlot;
  summary?: string;
  updatedAt?: string;
}

export interface AiDigestStatsJson {
  totalTracks?: number;
  reviewedLast24h?: number;
  enrichedCount?: number;
  pendingActionsCount?: number;
  completenessScore?: number;
  metadataCoverage?: number;
  artworkCoverage?: number;
  lyricsCoverage?: number;
  reviewCoverage?: number;
}

export interface AiHomepageShelfStoredJson {
  id: string;
  title: string;
  subtitle: string;
  slot?: AiTimeSlot;
  trackIds: number[];
}

export interface AiDiscoveryCandidateJson {
  platform: 'youtube' | 'soundcloud' | 'external';
  title: string;
  channel: string;
  url: string;
  durationSec: number | null;
  thumbnailUrl: string | null;
  viewCount?: number | null;
  score: number;
}

// ==========================================================
// Users & Auth Rotation
// ==========================================================
export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    email: varchar('email', { length: 255 }).notNull(),
    username: varchar('username', { length: 100 }).notNull(),
    passwordHash: varchar('password_hash', { length: 255 }).notNull(),
    displayName: varchar('display_name', { length: 255 }),
    avatarKey: varchar('avatar_key', { length: 512 }),
    role: userRoleEnum('role').notNull().default('member'),
    isActive: boolean('is_active').notNull().default(true),
    storageQuotaBytes: bigint('storage_quota_bytes', { mode: 'number' })
      .notNull()
      .default(53_687_091_200), // 50 GB default personal quota
    preferences: jsonb('preferences').$type<UserPreferencesJson>().notNull().default({}),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_users_email').on(t.email),
    uniqueIndex('uq_users_username').on(t.username),
  ],
);

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 128 }).notNull(),
    deviceName: varchar('device_name', { length: 255 }),
    clientPlatform: clientPlatformEnum('client_platform').notNull().default('web'),
    ipAddress: varchar('ip_address', { length: 64 }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_refresh_tokens_hash').on(t.tokenHash),
    index('idx_refresh_tokens_user').on(t.userId),
  ],
);

// ==========================================================
// Catalog Entities (Artists, Genres, Albums, Tracks)
// ==========================================================
export const artists = pgTable(
  'artists',
  {
    id: serial('id').primaryKey(),
    name: varchar('name', { length: 255 }).notNull(),
    searchNormalized: varchar('search_normalized', { length: 255 }).notNull(),
    country: varchar('country', { length: 64 }),
    avatarKey: varchar('avatar_key', { length: 512 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_artists_search').on(t.searchNormalized)],
);

export const genres = pgTable(
  'genres',
  {
    id: serial('id').primaryKey(),
    name: varchar('name', { length: 128 }).notNull(),
    searchNormalized: varchar('search_normalized', { length: 128 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('uq_genres_name').on(t.name)],
);

export const albums = pgTable(
  'albums',
  {
    id: serial('id').primaryKey(),
    title: varchar('title', { length: 255 }).notNull(),
    searchNormalized: varchar('search_normalized', { length: 255 }).notNull(),
    primaryArtistId: integer('primary_artist_id').references(() => artists.id, {
      onDelete: 'set null',
    }),
    releaseYear: smallint('release_year'),
    artworkKey: varchar('artwork_key', { length: 512 }),
    blurhash: varchar('blurhash', { length: 128 }),
    isGaplessAlbum: boolean('is_gapless_album').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_albums_search').on(t.searchNormalized)],
);

export const tracks = pgTable(
  'tracks',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    visibility: visibilityEnum('visibility').notNull().default('shared'),
    title: varchar('title', { length: 255 }).notNull(),
    searchNormalized: varchar('search_normalized', { length: 512 }).notNull(),
    albumId: integer('album_id').references(() => albums.id, { onDelete: 'set null' }),
    primaryArtistId: integer('primary_artist_id').references(() => artists.id, {
      onDelete: 'set null',
    }),
    releaseYear: smallint('release_year'),
    durationMs: integer('duration_ms'),
    status: trackStatusEnum('status').notNull().default('queued'),
    analysisStatus: analysisStatusEnum('analysis_status').notNull().default('pending'),
    sourceType: sourceTypeEnum('source_type').notNull().default('upload'),
    sourceUrl: text('source_url'),
    sourceRef: varchar('source_ref', { length: 512 }),
    contentHashSha256: varchar('content_hash_sha256', { length: 64 }),
    fileSizeBytes: bigint('file_size_bytes', { mode: 'number' }),
    masterKey: varchar('master_key', { length: 512 }),
    hlsCmafMasterKey: varchar('hls_cmaf_master_key', { length: 512 }),
    losslessKey: varchar('lossless_key', { length: 512 }),
    artworkKey: varchar('artwork_key', { length: 512 }),
    blurhash: varchar('blurhash', { length: 128 }),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_tracks_owner_visibility').on(t.ownerId, t.visibility, t.status),
    index('idx_tracks_search').on(t.searchNormalized),
    index('idx_tracks_content_hash').on(t.contentHashSha256),
    index('idx_tracks_source_ref').on(t.sourceRef),
    index('idx_tracks_created_at').on(t.createdAt),
  ],
);

export const trackArtists = pgTable(
  'track_artists',
  {
    trackId: integer('track_id')
      .notNull()
      .references(() => tracks.id, { onDelete: 'cascade' }),
    artistId: integer('artist_id')
      .notNull()
      .references(() => artists.id, { onDelete: 'cascade' }),
    role: varchar('role', { length: 64 }).notNull().default('primary'),
  },
  (t) => [primaryKey({ columns: [t.trackId, t.artistId, t.role] })],
);

export const trackGenres = pgTable(
  'track_genres',
  {
    trackId: integer('track_id')
      .notNull()
      .references(() => tracks.id, { onDelete: 'cascade' }),
    genreId: integer('genre_id')
      .notNull()
      .references(() => genres.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.trackId, t.genreId] })],
);

// ==========================================================
// Audio DSP, Vector Embeddings & Synced Lyrics
// ==========================================================
export const trackAudioFeatures = pgTable(
  'track_audio_features',
  {
    trackId: integer('track_id')
      .primaryKey()
      .references(() => tracks.id, { onDelete: 'cascade' }),
    bpm: real('bpm'),
    musicalKey: varchar('musical_key', { length: 32 }),
    camelotKey: varchar('camelot_key', { length: 4 }),
    loudnessLufs: real('loudness_lufs'),
    truePeakDb: real('true_peak_db'),
    energy: real('energy'),
    danceability: real('danceability'),
    introEndSec: real('intro_end_sec'),
    outroStartSec: real('outro_start_sec'),
    beatGrid: jsonb('beat_grid').$type<number[]>().default([]),
    sections: jsonb('sections').$type<TrackSectionSegment[]>().default([]),
    waveformKey: varchar('waveform_key', { length: 512 }),
    stemsPrefixKey: varchar('stems_prefix_key', { length: 512 }),
    embedding: vector('embedding', { dimensions: 512 }),
    analyzedAt: timestamp('analyzed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_audio_features_bpm').on(t.bpm),
    index('idx_audio_features_camelot').on(t.camelotKey),
    index('idx_audio_features_energy').on(t.energy),
  ],
);

export const trackLyrics = pgTable(
  'track_lyrics',
  {
    id: serial('id').primaryKey(),
    trackId: integer('track_id')
      .notNull()
      .references(() => tracks.id, { onDelete: 'cascade' }),
    language: varchar('language', { length: 16 }).notNull().default('und'),
    isSynced: boolean('is_synced').notNull().default(false),
    plainText: text('plain_text'),
    lrcContent: text('lrc_content'),
    source: lyricSourceEnum('source').notNull().default('manual'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('uq_track_lyrics_lang').on(t.trackId, t.language)],
);

// ==========================================================
// Playlists, Smart Playlists & Multi-User Personal Library
// ==========================================================
export const playlists = pgTable(
  'playlists',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    visibility: visibilityEnum('visibility').notNull().default('private'),
    title: varchar('title', { length: 255 }).notNull(),
    searchNormalized: varchar('search_normalized', { length: 255 }).notNull(),
    description: text('description'),
    coverKey: varchar('cover_key', { length: 512 }),
    blurhash: varchar('blurhash', { length: 128 }),
    isAiManaged: boolean('is_ai_managed').notNull().default(false),
    aiSlug: varchar('ai_slug', { length: 64 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_playlists_owner_vis').on(t.ownerId, t.visibility),
    index('idx_playlists_owner_ai_slug').on(t.ownerId, t.aiSlug),
  ],
);

export const playlistTracks = pgTable(
  'playlist_tracks',
  {
    playlistId: integer('playlist_id')
      .notNull()
      .references(() => playlists.id, { onDelete: 'cascade' }),
    trackId: integer('track_id')
      .notNull()
      .references(() => tracks.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.playlistId, t.trackId] }),
    index('idx_playlist_tracks_order').on(t.playlistId, t.position),
  ],
);

export const smartPlaylists = pgTable(
  'smart_playlists',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description'),
    rules: jsonb('rules').$type<SmartPlaylistRulesJson>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_smart_playlists_owner').on(t.ownerId)],
);

/**
 * Multi-user isolated Favorites (Composite PK fixes v1 single-user UNIQUE(track_id) bug)
 */
export const favorites = pgTable(
  'favorites',
  {
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    trackId: integer('track_id')
      .notNull()
      .references(() => tracks.id, { onDelete: 'cascade' }),
    favoritedAt: timestamp('favorited_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.trackId] }),
    index('idx_favorites_user_time').on(t.userId, t.favoritedAt),
  ],
);

export const playHistory = pgTable(
  'play_history',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    trackId: integer('track_id')
      .notNull()
      .references(() => tracks.id, { onDelete: 'cascade' }),
    playedAt: timestamp('played_at', { withTimezone: true }).notNull().defaultNow(),
    durationPlayedMs: integer('duration_played_ms').notNull().default(0),
    completed: boolean('completed').notNull().default(false),
    skippedEarly: boolean('skipped_early').notNull().default(false),
    clientPlatform: clientPlatformEnum('client_platform').notNull().default('ios'),
  },
  (t) => [
    index('idx_play_history_user_time').on(t.userId, t.playedAt),
    index('idx_play_history_track').on(t.trackId),
  ],
);

/**
 * Cross-Device Handoff & Active Playback State (Native iOS <-> Web <-> macOS)
 */
export const playbackSessions = pgTable('playback_sessions', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  currentTrackId: integer('current_track_id').references(() => tracks.id, {
    onDelete: 'set null',
  }),
  positionMs: integer('position_ms').notNull().default(0),
  isPlaying: boolean('is_playing').notNull().default(false),
  repeatMode: repeatModeEnum('repeat_mode').notNull().default('off'),
  shuffleEnabled: boolean('shuffle_enabled').notNull().default(false),
  queueTrackIds: jsonb('queue_track_ids').$type<number[]>().notNull().default([]),
  activeDeviceId: varchar('active_device_id', { length: 128 }),
  activeDeviceName: varchar('active_device_name', { length: 255 }),
  activePlatform: clientPlatformEnum('active_platform').notNull().default('ios'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ==========================================================
// DJ Mixes & Stem Auto-Mix
// ==========================================================
export const mixes = pgTable(
  'mixes',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    visibility: visibilityEnum('visibility').notNull().default('private'),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description'),
    mixType: mixTypeEnum('mix_type').notNull().default('auto'),
    status: mixStatusEnum('status').notNull().default('queued'),
    progressPercent: smallint('progress_percent').notNull().default(0),
    targetBpm: real('target_bpm'),
    energyFlow: energyFlowEnum('energy_flow').notNull().default('progressive'),
    durationMs: integer('duration_ms'),
    hlsCmafMasterKey: varchar('hls_cmaf_master_key', { length: 512 }),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_mixes_owner_status').on(t.ownerId, t.status)],
);

export const mixSegments = pgTable(
  'mix_segments',
  {
    id: serial('id').primaryKey(),
    mixId: integer('mix_id')
      .notNull()
      .references(() => mixes.id, { onDelete: 'cascade' }),
    trackId: integer('track_id')
      .notNull()
      .references(() => tracks.id, { onDelete: 'cascade' }),
    position: smallint('position').notNull(),
    startSec: real('start_sec').notNull().default(0),
    endSec: real('end_sec'),
    crossfadeSec: real('crossfade_sec').notNull().default(8),
    targetBpm: real('target_bpm'),
    pitchShiftSemitones: real('pitch_shift_semitones').notNull().default(0),
  },
  (t) => [index('idx_mix_segments_mix_pos').on(t.mixId, t.position)],
);

// ==========================================================
// AI Personal Music Assistant (Curator, Providers & Discovery)
// ==========================================================
export const aiSettings = pgTable('ai_settings', {
  ownerId: integer('owner_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  defaultProvider: varchar('default_provider', { length: 32 })
    .$type<AiProviderId>()
    .notNull()
    .default('cli-agy'),
  defaultModel: varchar('default_model', { length: 128 }).notNull().default(''),
  fallbackProviders: jsonb('fallback_providers')
    .$type<AiProviderId[]>()
    .notNull()
    .default(['api-google', 'api-compatible']),
  apiConfigsEncrypted: text('api_configs_encrypted'),
  autoReviewOnIngest: boolean('auto_review_on_ingest').notNull().default(true),
  autoCleanTitle: boolean('auto_clean_title').notNull().default(false),
  autoAssignPlaylists: boolean('auto_assign_playlists').notNull().default(true),
  dailyCronHour: smallint('daily_cron_hour').notNull().default(3),
  timezone: varchar('timezone', { length: 64 }).notNull().default('Asia/Ho_Chi_Minh'),
  tasteProfile: jsonb('taste_profile').$type<AiTasteProfileJson>().notNull().default({}),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const aiTrackReviews = pgTable(
  'ai_track_reviews',
  {
    trackId: integer('track_id')
      .primaryKey()
      .references(() => tracks.id, { onDelete: 'cascade' }),
    ownerId: integer('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    providerUsed: varchar('provider_used', { length: 32 }).notNull().default('heuristic'),
    modelUsed: varchar('model_used', { length: 128 }).notNull().default(''),
    tasteMatchScore: real('taste_match_score').notNull().default(70),
    qualityScore: real('quality_score').notNull().default(75),
    priorityScore: real('priority_score').notNull().default(70),
    timeSlots: jsonb('time_slots').$type<AiTimeSlot[]>().notNull().default(['work', 'evening']),
    homepagePin: boolean('homepage_pin').notNull().default(false),
    cooldownUntil: timestamp('cooldown_until', { withTimezone: true }),
    moods: jsonb('moods').$type<string[]>().notNull().default([]),
    contexts: jsonb('contexts').$type<string[]>().notNull().default([]),
    genres: jsonb('genres').$type<string[]>().notNull().default([]),
    suggestedTitle: varchar('suggested_title', { length: 255 }),
    suggestedArtist: varchar('suggested_artist', { length: 255 }),
    summary: text('summary').notNull().default(''),
    possibleDuplicateTrackId: integer('possible_duplicate_track_id').references(() => tracks.id, {
      onDelete: 'set null',
    }),
    rawJson: jsonb('raw_json').$type<Record<string, unknown>>().notNull().default({}),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_ai_reviews_owner_priority').on(t.ownerId, t.priorityScore),
    index('idx_ai_reviews_owner_pin').on(t.ownerId, t.homepagePin),
  ],
);

export const aiDailyDigests = pgTable(
  'ai_daily_digests',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    digestDate: varchar('digest_date', { length: 16 }).notNull(),
    providerUsed: varchar('provider_used', { length: 32 }).notNull().default('heuristic'),
    headline: varchar('headline', { length: 255 }).notNull(),
    summary: text('summary').notNull(),
    statsJson: jsonb('stats_json').$type<AiDigestStatsJson>().notNull().default({}),
    generatedPlaylistIds: jsonb('generated_playlist_ids').$type<number[]>().notNull().default([]),
    homepageShelvesJson: jsonb('homepage_shelves_json')
      .$type<AiHomepageShelfStoredJson[]>()
      .notNull()
      .default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_ai_digests_owner_created').on(t.ownerId, t.createdAt)],
);

export const aiActions = pgTable(
  'ai_actions',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    trackId: integer('track_id').references(() => tracks.id, { onDelete: 'cascade' }),
    actionType: varchar('action_type', { length: 48 }).$type<AiActionType>().notNull(),
    payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull().default({}),
    reason: text('reason').notNull().default(''),
    status: varchar('status', { length: 24 }).$type<AiActionStatus>().notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [index('idx_ai_actions_owner_status').on(t.ownerId, t.status, t.createdAt)],
);

export const aiDiscoveryItems = pgTable(
  'ai_discovery_items',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    seedType: varchar('seed_type', { length: 24 }).$type<AiDiscoverySeedType>().notNull(),
    seedValue: varchar('seed_value', { length: 255 }).notNull(),
    title: varchar('title', { length: 255 }).notNull(),
    artistName: varchar('artist_name', { length: 255 }).notNull(),
    albumName: varchar('album_name', { length: 255 }),
    releaseYear: smallint('release_year'),
    tasteMatchScore: real('taste_match_score').notNull().default(80),
    reason: text('reason').notNull().default(''),
    candidatesJson: jsonb('candidates_json')
      .$type<AiDiscoveryCandidateJson[]>()
      .notNull()
      .default([]),
    selectedCandidateIdx: smallint('selected_candidate_idx').notNull().default(0),
    status: varchar('status', { length: 24 })
      .$type<AiDiscoveryStatus>()
      .notNull()
      .default('pending'),
    ingestedTrackId: integer('ingested_track_id').references(() => tracks.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [index('idx_ai_discovery_owner_status').on(t.ownerId, t.status, t.createdAt)],
);

export const musicCatalogSeeds = pgTable(
  'music_catalog_seeds',
  {
    id: serial('id').primaryKey(),
    kind: varchar('kind', { length: 24 }).$type<AiDiscoverySeedType>().notNull(),
    name: varchar('name', { length: 255 }).notNull(),
    searchNormalized: varchar('search_normalized', { length: 255 }).notNull(),
    subtitle: varchar('subtitle', { length: 255 }),
    aliases: jsonb('aliases').$type<string[]>().notNull().default([]),
    popularity: integer('popularity').notNull().default(50),
    isCustom: boolean('is_custom').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_music_catalog_seeds_kind_norm').on(t.kind, t.searchNormalized),
    index('idx_music_catalog_seeds_search').on(t.searchNormalized),
    index('idx_music_catalog_seeds_pop').on(t.kind, t.popularity),
  ],
);
