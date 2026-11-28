/**
 * @music/contracts
 * Single Source of Truth Zod + OpenAPI 3.1 Schemas.
 * Explicitly named with `.openapi('PascalCaseName')` so Apple's `swift-openapi-generator`
 * produces clean, idiomatic Swift 6 structs (`Components.Schemas.TrackSummary`, etc.)
 * alongside TypeScript types for Web & Browser Extension.
 */
import { z } from '@hono/zod-openapi';

export { z };

// ==========================================================
// Shared Enums & Error Envelope
// ==========================================================
export const ResourceVisibilitySchema = z
  .enum(['private', 'shared', 'public_link'])
  .openapi('ResourceVisibility');

export const ClientPlatformSchema = z
  .enum(['ios', 'ipados', 'macos', 'carplay', 'web', 'extension', 'api'])
  .openapi('ClientPlatform');

export const TrackStatusSchema = z
  .enum(['uploading', 'queued', 'processing', 'ready', 'failed'])
  .openapi('TrackStatus');

export const AnalysisStatusSchema = z
  .enum(['pending', 'processing', 'done', 'skipped', 'failed'])
  .openapi('AnalysisStatus');

export const TrackSourceTypeSchema = z
  .enum(['upload', 'youtube', 'youtube_music', 'soundcloud', 'bandcamp', 'external'])
  .openapi('TrackSourceType');

export const ApiErrorSchema = z
  .object({
    code: z.string().openapi({ example: 'UNAUTHORIZED' }),
    message: z.string().openapi({ example: 'Authentication token is invalid or expired' }),
    details: z.record(z.string(), z.string()).optional(),
  })
  .openapi('ApiError');

// ==========================================================
// Auth & User Schemas
// ==========================================================
export const UserPreferencesSchema = z
  .object({
    theme: z.enum(['system', 'dark', 'light']).optional(),
    crossfadeSec: z.number().min(0).max(12).optional(),
    preferredStreamTier: z.enum(['auto', 'high_aac', 'opus', 'lossless_alac']).optional(),
    loudnessNormalization: z.boolean().optional(),
  })
  .openapi('UserPreferences');

export const UserProfileSchema = z
  .object({
    id: z.number().int(),
    email: z.string().email(),
    username: z.string(),
    displayName: z.string().nullable(),
    avatarUrl: z.string().nullable(),
    role: z.enum(['admin', 'member']),
    storageQuotaBytes: z.number().int(),
    preferences: UserPreferencesSchema,
    createdAt: z.string().datetime(),
  })
  .openapi('UserProfile');

export const RegisterRequestSchema = z
  .object({
    email: z.string().email().max(255),
    username: z
      .string()
      .min(3)
      .max(50)
      .regex(/^[a-zA-Z0-9_.-]+$/),
    password: z.string().min(8).max(128),
    displayName: z.string().max(255).optional(),
  })
  .openapi('RegisterRequest');

export const LoginRequestSchema = z
  .object({
    emailOrUsername: z.string().min(1),
    password: z.string().min(1),
    deviceName: z.string().max(255).optional().openapi({ example: "Thao's iPhone 16 Pro" }),
    clientPlatform: ClientPlatformSchema.optional().default('ios'),
  })
  .openapi('LoginRequest');

export const RefreshTokenRequestSchema = z
  .object({
    refreshToken: z.string().min(16),
  })
  .openapi('RefreshTokenRequest');

export const AuthSessionResponseSchema = z
  .object({
    user: UserProfileSchema,
    accessToken: z.string(),
    refreshToken: z.string(),
    expiresInSec: z.number().int().openapi({ example: 900 }),
  })
  .openapi('AuthSessionResponse');

export const UpdateProfileRequestSchema = z
  .object({
    displayName: z.string().max(255).optional(),
    preferences: UserPreferencesSchema.optional(),
  })
  .openapi('UpdateProfileRequest');

export const ChangePasswordRequestSchema = z
  .object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8).max(128),
  })
  .openapi('ChangePasswordRequest');

// ==========================================================
// Catalog, Audio DSP, Apple HLS Stream & Lyrics Schemas
// ==========================================================
export const ArtistRefSchema = z
  .object({
    id: z.number().int(),
    name: z.string(),
    role: z.string().default('primary'),
  })
  .openapi('ArtistRef');

export const AlbumRefSchema = z
  .object({
    id: z.number().int(),
    title: z.string(),
    releaseYear: z.number().int().nullable(),
    artworkUrl: z.string().nullable(),
    blurhash: z.string().nullable(),
    isGaplessAlbum: z.boolean(),
  })
  .openapi('AlbumRef');

export const AudioFeaturesSummarySchema = z
  .object({
    bpm: z.number().nullable().openapi({ example: 124.0 }),
    musicalKey: z.string().nullable().openapi({ example: 'A minor' }),
    camelotKey: z.string().nullable().openapi({ example: '8A' }),
    loudnessLufs: z.number().nullable().openapi({ example: -14.2 }),
    energy: z.number().nullable().openapi({ example: 0.78 }),
    introEndSec: z.number().nullable(),
    outroStartSec: z.number().nullable(),
    waveformUrl: z.string().nullable(),
    hasStems: z.boolean(),
  })
  .openapi('AudioFeaturesSummary');

export const TrackSummarySchema = z
  .object({
    id: z.number().int(),
    ownerId: z.number().int(),
    visibility: ResourceVisibilitySchema,
    title: z.string(),
    artists: z.array(ArtistRefSchema),
    album: AlbumRefSchema.nullable(),
    genres: z.array(z.string()),
    releaseYear: z.number().int().nullable(),
    durationMs: z.number().int().nullable(),
    status: TrackStatusSchema,
    analysisStatus: AnalysisStatusSchema,
    sourceType: TrackSourceTypeSchema,
    artworkUrl: z.string().nullable(),
    blurhash: z.string().nullable(),
    isFavorite: z.boolean(),
    hasSyncedLyrics: z.boolean(),
    audioFeatures: AudioFeaturesSummarySchema.nullable(),
    createdAt: z.string().datetime(),
  })
  .openapi('TrackSummary');

export const UpdateTrackRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(255),
  })
  .openapi('UpdateTrackRequest');

export const PaginatedTracksResponseSchema = z
  .object({
    items: z.array(TrackSummarySchema),
    total: z.number().int(),
    page: z.number().int(),
    limit: z.number().int(),
  })
  .openapi('PaginatedTracksResponse');

export const TrackSourceLookupResponseSchema = z
  .object({
    exists: z.boolean(),
    provider: z.string(),
    canonicalRef: z.string(),
    track: TrackSummarySchema.nullable(),
  })
  .openapi('TrackSourceLookupResponse');

export const StreamPlaybackDescriptorSchema = z
  .object({
    trackId: z.number().int(),
    protocol: z.literal('hls_cmaf'),
    hlsMasterUrl: z.string().openapi({
      description: 'HMAC-signed Apple CMAF fMP4 master.m3u8 URL (HE-AAC/AAC/ALAC/Opus)',
    }),
    losslessDirectUrl: z
      .string()
      .nullable()
      .openapi({ description: 'Optional signed direct FLAC/ALAC URL for Hi-Res passthrough' }),
    expiresAt: z.string().datetime(),
    loudnessLufs: z.number().nullable(),
    isGaplessAlbum: z.boolean(),
  })
  .openapi('StreamPlaybackDescriptor');

export const LyricLineSchema = z
  .object({
    timeMs: z.number().int(),
    text: z.string(),
  })
  .openapi('LyricLine');

export const LyricDocumentSchema = z
  .object({
    trackId: z.number().int(),
    language: z.string(),
    isSynced: z.boolean(),
    source: z.enum(['embedded', 'lrclib', 'whisper', 'manual']),
    plainText: z.string().nullable(),
    lrcContent: z.string().nullable(),
    lines: z.array(LyricLineSchema),
    updatedAt: z.string().datetime(),
  })
  .openapi('LyricDocument');

export const UpsertLyricRequestSchema = z
  .object({
    language: z.string().max(16).default('vi'),
    lrcContent: z.string().optional(),
    plainText: z.string().optional(),
    source: z.enum(['embedded', 'lrclib', 'whisper', 'manual']).default('manual'),
  })
  .openapi('UpsertLyricRequest');

// ==========================================================
// Fast Two-Stage Ingest Schemas (Direct S3 + Link Capture)
// ==========================================================
export const PresignUploadRequestSchema = z
  .object({
    fileName: z.string().min(1).max(255),
    mimeType: z.string().min(3).max(128),
    fileSizeBytes: z.number().int().positive().max(524_288_000), // Up to 500MB Hi-Res FLAC/WAV
    contentHashSha256: z.string().length(64).optional(),
    title: z.string().max(255).optional(),
    visibility: ResourceVisibilitySchema.default('shared'),
  })
  .openapi('PresignUploadRequest');

export const PresignUploadResponseSchema = z
  .object({
    deduplicated: z.boolean().openapi({
      description: 'True when identical SHA-256 master already exists (0.2s instant ready)',
    }),
    trackId: z.number().int(),
    uploadUrl: z.string().nullable(),
    objectKey: z.string().nullable(),
    expiresInSec: z.number().int().nullable(),
  })
  .openapi('PresignUploadResponse');

export const CompleteUploadRequestSchema = z
  .object({
    trackId: z.number().int().positive(),
    objectKey: z.string().min(1),
  })
  .openapi('CompleteUploadRequest');

export const IngestLinkRequestSchema = z
  .object({
    url: z.string().url(),
    title: z.string().max(255).optional(),
    targetPlaylistId: z.number().int().positive().optional(),
    visibility: ResourceVisibilitySchema.default('shared'),
  })
  .openapi('IngestLinkRequest');

export const IngestEnqueueResponseSchema = z
  .object({
    trackId: z.number().int(),
    jobId: z.string(),
    queue: z.literal('ingest-fast'),
    status: z.enum(['queued', 'already_ready', 'deduplicated']),
    provider: z.string().optional(),
  })
  .openapi('IngestEnqueueResponse');

// ==========================================================
// Playlists, Smart Playlists & Cross-Device Session Sync
// ==========================================================
export const PlaylistSummarySchema = z
  .object({
    id: z.number().int(),
    ownerId: z.number().int(),
    visibility: ResourceVisibilitySchema,
    title: z.string(),
    description: z.string().nullable(),
    coverUrl: z.string().nullable(),
    blurhash: z.string().nullable(),
    trackCount: z.number().int(),
    updatedAt: z.string().datetime(),
  })
  .openapi('PlaylistSummary');

export const CreatePlaylistRequestSchema = z
  .object({
    title: z.string().min(1).max(255),
    description: z.string().max(2000).optional(),
    visibility: ResourceVisibilitySchema.default('private'),
  })
  .openapi('CreatePlaylistRequest');

export const PlaylistDetailSchema = z
  .object({
    playlist: PlaylistSummarySchema,
    tracks: z.array(TrackSummarySchema),
  })
  .openapi('PlaylistDetail');

export const AddPlaylistTrackRequestSchema = z
  .object({
    trackId: z.number().int().positive(),
  })
  .openapi('AddPlaylistTrackRequest');

export const UserListeningStatsSchema = z
  .object({
    totalTracksVisible: z.number().int(),
    totalFavorites: z.number().int(),
    totalPlaylists: z.number().int(),
    totalPlays: z.number().int(),
    totalDurationPlayedMs: z.number().int(),
    recentTracks: z.array(TrackSummarySchema),
  })
  .openapi('UserListeningStats');

export const SmartPlaylistRulesSchema = z
  .object({
    query: z.string().optional(),
    genres: z.array(z.string()).optional(),
    minBpm: z.number().min(40).max(240).optional(),
    maxBpm: z.number().min(40).max(240).optional(),
    camelotKeys: z.array(z.string()).optional(),
    minEnergy: z.number().min(0).max(1).optional(),
    maxEnergy: z.number().min(0).max(1).optional(),
    minYear: z.number().int().optional(),
    maxYear: z.number().int().optional(),
    onlyFavorites: z.boolean().optional(),
    sortBy: z.enum(['recent', 'bpm', 'energy', 'random']).default('recent'),
    limit: z.number().int().min(1).max(200).default(50),
  })
  .openapi('SmartPlaylistRules');

export const CreateSmartPlaylistRequestSchema = z
  .object({
    title: z.string().min(1).max(255),
    description: z.string().max(2000).optional(),
    rules: SmartPlaylistRulesSchema,
  })
  .openapi('CreateSmartPlaylistRequest');

export const PlaybackSessionStateSchema = z
  .object({
    userId: z.number().int(),
    currentTrackId: z.number().int().nullable(),
    positionMs: z.number().int().min(0),
    isPlaying: z.boolean(),
    repeatMode: z.enum(['off', 'all', 'one']),
    shuffleEnabled: z.boolean(),
    queueTrackIds: z.array(z.number().int()),
    activeDeviceId: z.string().nullable(),
    activeDeviceName: z.string().nullable(),
    activePlatform: ClientPlatformSchema,
    updatedAt: z.string().datetime(),
  })
  .openapi('PlaybackSessionState');

export const UpdatePlaybackSessionRequestSchema = z
  .object({
    currentTrackId: z.number().int().nullable(),
    positionMs: z.number().int().min(0),
    isPlaying: z.boolean(),
    repeatMode: z.enum(['off', 'all', 'one']).default('off'),
    shuffleEnabled: z.boolean().default(false),
    queueTrackIds: z.array(z.number().int()).max(500).default([]),
    deviceId: z.string().min(1).max(128),
    deviceName: z.string().min(1).max(255),
    platform: ClientPlatformSchema.default('ios'),
  })
  .openapi('UpdatePlaybackSessionRequest');

export const RecordPlayEventRequestSchema = z
  .object({
    trackId: z.number().int().positive(),
    durationPlayedMs: z.number().int().min(0),
    completed: z.boolean().default(false),
    clientPlatform: ClientPlatformSchema.default('ios'),
  })
  .openapi('RecordPlayEventRequest');

// ==========================================================
// DJ Auto-Mix & Stem Mix Schemas
// ==========================================================
export const CreateAutoMixRequestSchema = z
  .object({
    title: z.string().max(255).optional(),
    trackCount: z.number().int().min(2).max(25).default(8),
    useStemSeparation: z.boolean().default(false),
    energyFlow: z.enum(['consistent', 'progressive', 'peak_time']).default('progressive'),
    minBpm: z.number().min(60).max(200).optional(),
    maxBpm: z.number().min(60).max(200).optional(),
    seedTrackId: z.number().int().positive().optional(),
  })
  .openapi('CreateAutoMixRequest');

export const MixSummarySchema = z
  .object({
    id: z.number().int(),
    ownerId: z.number().int(),
    title: z.string(),
    mixType: z.enum(['manual', 'auto', 'stem_ai']),
    status: z.enum(['queued', 'processing', 'ready', 'failed']),
    progressPercent: z.number().int().min(0).max(100),
    targetBpm: z.number().nullable(),
    energyFlow: z.enum(['consistent', 'progressive', 'peak_time']),
    durationMs: z.number().int().nullable(),
    trackIds: z.array(z.number().int()),
    createdAt: z.string().datetime(),
  })
  .openapi('MixSummary');

export const RealtimeEventEnvelopeSchema = z
  .object({
    type: z.enum([
      'connected',
      'track.queued',
      'track.ready',
      'track.enriched',
      'mix.progress',
      'mix.ready',
      'player.handoff',
    ]),
    timestamp: z.string().datetime(),
    payload: z.record(z.unknown()),
  })
  .openapi('RealtimeEventEnvelope');
