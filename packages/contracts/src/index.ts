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

export const TrackFacetsResponseSchema = z
  .object({
    artists: z.array(z.object({ id: z.number().int(), name: z.string() })),
    albums: z.array(z.object({ id: z.number().int(), name: z.string() })),
    genres: z.array(z.string()),
  })
  .openapi('TrackFacetsResponse');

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
    isAiManaged: z.boolean().optional().default(false),
    aiSlug: z.string().nullable().optional().default(null),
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
    skippedEarly: z.boolean().optional().default(false),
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
      'ai.review_ready',
      'ai.digest_ready',
      'ai.discovery_ready',
    ]),
    timestamp: z.string().datetime(),
    payload: z.record(z.unknown()),
  })
  .openapi('RealtimeEventEnvelope');

// ==========================================================
// AI Personal Music Assistant (Providers, Curator & Discovery)
// ==========================================================
export const AiProviderIdSchema = z
  .enum(['cli-agy', 'cli-claude', 'cli-codex', 'api-google', 'api-compatible'])
  .openapi('AiProviderId');

export const AiAuthStatusSchema = z
  .enum(['LOGGED_IN', 'LOGGED_OUT', 'INELIGIBLE', 'UNKNOWN'])
  .openapi('AiAuthStatus');

export const AiLoginPhaseSchema = z
  .enum(['idle', 'waiting', 'url', 'code', 'device', 'done', 'expired', 'error'])
  .openapi('AiLoginPhase');

export const AiTimeSlotSchema = z
  .enum(['morning', 'work', 'evening', 'late_night'])
  .openapi('AiTimeSlot');

export const AiActionTypeSchema = z
  .enum([
    'rename_track',
    'enrich_metadata',
    'add_to_playlist',
    'remove_duplicate',
    'archive_low_engagement',
    'fetch_missing_track',
  ])
  .openapi('AiActionType');

export const AiActionStatusSchema = z
  .enum(['pending', 'applied', 'dismissed'])
  .openapi('AiActionStatus');

export const AiDiscoverySeedTypeSchema = z
  .enum(['artist', 'composer', 'mood', 'daily_taste'])
  .openapi('AiDiscoverySeedType');

export const AiDiscoveryStatusSchema = z
  .enum(['pending', 'approved', 'ingesting', 'ingested', 'dismissed'])
  .openapi('AiDiscoveryStatus');

export const AiProviderStatusSchema = z
  .object({
    id: AiProviderIdSchema,
    displayName: z.string(),
    kind: z.enum(['cli', 'api']),
    description: z.string(),
    installed: z.boolean(),
    version: z.string().nullable(),
    authStatus: AiAuthStatusSchema,
    authEmail: z.string().nullable(),
    supportsInUiLogin: z.boolean(),
    models: z.array(z.string()),
    defaultModel: z.string(),
    quotaStatus: z.string().nullable(),
    detail: z.string().nullable(),
  })
  .openapi('AiProviderStatus');

export const AiLoginStateSchema = z
  .object({
    providerId: AiProviderIdSchema,
    state: AiLoginPhaseSchema,
    authUrl: z.string().nullable(),
    deviceCode: z.string().nullable(),
    promptHint: z.string().nullable(),
    needsCodeInput: z.boolean(),
    expiresAt: z.string().datetime().nullable(),
    error: z.string().nullable(),
  })
  .openapi('AiLoginState');

export const AiSubmitLoginCodeRequestSchema = z
  .object({
    code: z.string().trim().min(2).max(512),
  })
  .openapi('AiSubmitLoginCodeRequest');

export const AiApiProviderConfigViewSchema = z
  .object({
    hasApiKey: z.boolean(),
    maskedApiKey: z.string().nullable(),
    baseUrl: z.string().nullable(),
    model: z.string().nullable(),
  })
  .openapi('AiApiProviderConfigView');

export const AiTasteProfileSchema = z
  .object({
    topGenres: z.array(z.string()).default([]),
    topMoods: z.array(z.string()).default([]),
    topArtists: z.array(z.string()).default([]),
    preferredBpmRange: z.tuple([z.number(), z.number()]).nullable().optional(),
    listeningPeakSlot: AiTimeSlotSchema.nullable().optional(),
    summary: z.string().nullable().optional(),
    updatedAt: z.string().datetime().nullable().optional(),
  })
  .openapi('AiTasteProfile');

export const AiSettingsSchema = z
  .object({
    defaultProvider: AiProviderIdSchema,
    defaultModel: z.string(),
    fallbackProviders: z.array(AiProviderIdSchema),
    apiGoogle: AiApiProviderConfigViewSchema,
    apiCompatible: AiApiProviderConfigViewSchema,
    autoReviewOnIngest: z.boolean(),
    autoCleanTitle: z.boolean(),
    autoAssignPlaylists: z.boolean(),
    dailyCronHour: z.number().int().min(0).max(23),
    timezone: z.string(),
    tasteProfile: AiTasteProfileSchema,
    updatedAt: z.string().datetime(),
  })
  .openapi('AiSettings');

export const UpdateAiSettingsRequestSchema = z
  .object({
    defaultProvider: AiProviderIdSchema.optional(),
    defaultModel: z.string().max(128).optional(),
    fallbackProviders: z.array(AiProviderIdSchema).max(5).optional(),
    apiGoogle: z
      .object({
        apiKey: z.string().max(512).optional(),
        model: z.string().max(128).optional(),
      })
      .optional(),
    apiCompatible: z
      .object({
        apiKey: z.string().max(512).optional(),
        baseUrl: z.string().max(512).optional(),
        model: z.string().max(128).optional(),
      })
      .optional(),
    autoReviewOnIngest: z.boolean().optional(),
    autoCleanTitle: z.boolean().optional(),
    autoAssignPlaylists: z.boolean().optional(),
    dailyCronHour: z.number().int().min(0).max(23).optional(),
    timezone: z.string().max(64).optional(),
  })
  .openapi('UpdateAiSettingsRequest');

export const AiTestConnectionRequestSchema = z
  .object({
    providerId: AiProviderIdSchema.optional(),
    model: z.string().max(128).optional(),
  })
  .openapi('AiTestConnectionRequest');

export const AiTestConnectionResponseSchema = z
  .object({
    ok: z.boolean(),
    providerUsed: z.string(),
    modelUsed: z.string(),
    latencyMs: z.number().int(),
    message: z.string(),
  })
  .openapi('AiTestConnectionResponse');

export const AiTrackReviewSchema = z
  .object({
    trackId: z.number().int(),
    trackTitle: z.string().optional(),
    providerUsed: z.string(),
    modelUsed: z.string(),
    tasteMatchScore: z.number(),
    qualityScore: z.number(),
    priorityScore: z.number(),
    timeSlots: z.array(AiTimeSlotSchema),
    homepagePin: z.boolean(),
    cooldownUntil: z.string().datetime().nullable(),
    moods: z.array(z.string()),
    contexts: z.array(z.string()),
    genres: z.array(z.string()),
    suggestedTitle: z.string().nullable(),
    suggestedArtist: z.string().nullable(),
    summary: z.string(),
    possibleDuplicateTrackId: z.number().int().nullable(),
    reviewedAt: z.string().datetime(),
  })
  .openapi('AiTrackReview');

export const AiActionSchema = z
  .object({
    id: z.number().int(),
    trackId: z.number().int().nullable(),
    actionType: AiActionTypeSchema,
    payload: z.record(z.unknown()),
    reason: z.string(),
    status: AiActionStatusSchema,
    createdAt: z.string().datetime(),
    resolvedAt: z.string().datetime().nullable(),
  })
  .openapi('AiAction');

export const AiCompletenessStatsSchema = z
  .object({
    completenessScore: z.number().int().min(0).max(100),
    totalTracks: z.number().int(),
    metadataCoverage: z.number().int().min(0).max(100),
    artworkCoverage: z.number().int().min(0).max(100),
    lyricsCoverage: z.number().int().min(0).max(100),
    reviewCoverage: z.number().int().min(0).max(100),
  })
  .openapi('AiCompletenessStats');

export const AiDailyDigestSchema = z
  .object({
    id: z.number().int(),
    digestDate: z.string(),
    providerUsed: z.string(),
    headline: z.string(),
    summary: z.string(),
    stats: z.record(z.unknown()),
    generatedPlaylistIds: z.array(z.number().int()),
    createdAt: z.string().datetime(),
  })
  .openapi('AiDailyDigest');

export const AiHomeShelfSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    subtitle: z.string(),
    slot: AiTimeSlotSchema.nullable().optional(),
    tracks: z.array(TrackSummarySchema),
  })
  .openapi('AiHomeShelf');

export const AiHomeSpotlightSchema = z
  .object({
    track: TrackSummarySchema,
    headline: z.string(),
    reason: z.string(),
    slot: AiTimeSlotSchema,
    priorityScore: z.number(),
    moods: z.array(z.string()),
  })
  .openapi('AiHomeSpotlight');

export const AiHomeResponseSchema = z
  .object({
    currentSlot: AiTimeSlotSchema,
    slotLabel: z.string(),
    aiActive: z.boolean(),
    spotlight: AiHomeSpotlightSchema.nullable(),
    shelves: z.array(AiHomeShelfSchema),
    dailyMixes: z.array(PlaylistSummarySchema),
    digestSummary: z.string().nullable(),
    digestHeadline: z.string().nullable(),
    pendingActionCount: z.number().int(),
    pendingDiscoveryCount: z.number().int(),
    completeness: AiCompletenessStatsSchema,
    pinnedTrackIds: z.array(z.number().int()),
  })
  .openapi('AiHomeResponse');

export const AiOverviewResponseSchema = z
  .object({
    latestDigest: AiDailyDigestSchema.nullable(),
    dailyMixes: z.array(PlaylistSummarySchema),
    pendingActions: z.array(AiActionSchema),
    recentReviews: z.array(AiTrackReviewSchema),
    tasteProfile: AiTasteProfileSchema,
    completeness: AiCompletenessStatsSchema,
    activeProvider: z.string(),
  })
  .openapi('AiOverviewResponse');

export const AiTrackFeedbackRequestSchema = z
  .object({
    feedback: z.enum(['pin', 'unpin', 'demote']),
  })
  .openapi('AiTrackFeedbackRequest');

export const AiCollectionCompleteResponseSchema = z
  .object({
    scannedTracks: z.number().int(),
    artworkAdded: z.number().int(),
    lyricsAdded: z.number().int(),
    metadataUpdated: z.number().int(),
    reviewsCreated: z.number().int(),
    missingTrackActionsCreated: z.number().int(),
    completeness: AiCompletenessStatsSchema,
  })
  .openapi('AiCollectionCompleteResponse');

export const AiDiscoverySeedSchema = z
  .object({
    id: z.number().int().optional(),
    seedType: AiDiscoverySeedTypeSchema,
    value: z.string(),
    label: z.string(),
    subtitle: z.string().nullable().optional(),
    trackCount: z.number().int(),
    isCustom: z.boolean().optional().default(false),
  })
  .openapi('AiDiscoverySeed');

export const AiDiscoverySeedsResponseSchema = z
  .object({
    items: z.array(AiDiscoverySeedSchema).default([]),
    artists: z.array(AiDiscoverySeedSchema),
    moods: z.array(AiDiscoverySeedSchema),
    suggestedTopics: z.array(AiDiscoverySeedSchema),
  })
  .openapi('AiDiscoverySeedsResponse');

export const CreateCatalogSeedRequestSchema = z
  .object({
    kind: z.enum(['artist', 'composer', 'mood']).default('artist'),
    name: z.string().trim().min(1).max(255),
    subtitle: z.string().trim().max(255).optional(),
    aliases: z.array(z.string().trim().max(120)).max(10).optional().default([]),
  })
  .openapi('CreateCatalogSeedRequest');

export const AiDiscoveryRunRequestSchema = z
  .object({
    seedType: AiDiscoverySeedTypeSchema,
    seedValue: z.string().trim().min(1).max(255),
    platform: z.enum(['youtube', 'soundcloud']).optional().default('youtube'),
    limit: z.number().int().min(1).max(10).optional().default(6),
  })
  .openapi('AiDiscoveryRunRequest');

export const AiDiscoveryCandidateSchema = z
  .object({
    platform: z.enum(['youtube', 'soundcloud', 'external']),
    title: z.string(),
    channel: z.string(),
    url: z.string(),
    durationSec: z.number().int().nullable(),
    thumbnailUrl: z.string().nullable(),
    viewCount: z.number().int().nullable().optional(),
    score: z.number(),
  })
  .openapi('AiDiscoveryCandidate');

export const AiDiscoveryItemSchema = z
  .object({
    id: z.number().int(),
    seedType: AiDiscoverySeedTypeSchema,
    seedValue: z.string(),
    title: z.string(),
    artistName: z.string(),
    albumName: z.string().nullable(),
    releaseYear: z.number().int().nullable(),
    tasteMatchScore: z.number(),
    reason: z.string(),
    candidates: z.array(AiDiscoveryCandidateSchema),
    selectedCandidateIdx: z.number().int(),
    status: AiDiscoveryStatusSchema,
    ingestedTrackId: z.number().int().nullable(),
    createdAt: z.string().datetime(),
    resolvedAt: z.string().datetime().nullable(),
  })
  .openapi('AiDiscoveryItem');

export const AiDiscoveryApproveRequestSchema = z
  .object({
    candidateIndex: z.number().int().min(0).max(10).optional(),
    targetPlaylistId: z.number().int().positive().optional(),
  })
  .openapi('AiDiscoveryApproveRequest');

export const AiDiscoveryBatchApproveRequestSchema = z
  .object({
    items: z
      .array(
        z.object({
          itemId: z.number().int().positive(),
          candidateIndex: z.number().int().min(0).max(10).optional(),
        }),
      )
      .min(1)
      .max(25),
    targetPlaylistId: z.number().int().positive().optional(),
  })
  .openapi('AiDiscoveryBatchApproveRequest');

export const AiActionBatchResolveRequestSchema = z
  .object({
    mode: z.enum(['apply_safe', 'dismiss_all']),
  })
  .openapi('AiActionBatchResolveRequest');

export const AiActionBatchResolveResponseSchema = z
  .object({
    processedCount: z.number().int(),
    appliedIds: z.array(z.number().int()),
    dismissedIds: z.array(z.number().int()),
  })
  .openapi('AiActionBatchResolveResponse');
