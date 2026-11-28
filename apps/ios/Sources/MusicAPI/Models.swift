import Foundation

// MARK: - Shared Enums & Value Types (1:1 with packages/contracts/openapi.yaml)

public enum ResourceVisibility: String, Codable, Sendable, CaseIterable {
    case `private` = "private"
    case shared = "shared"
    case publicLink = "public_link"
}

public enum ClientPlatform: String, Codable, Sendable {
    case ios
    case ipados
    case macos
    case carplay
    case web
    case `extension`
    case api
}

public enum StreamQualityPreference: String, Codable, Sendable, CaseIterable {
    case auto = "auto"
    case highAAC = "high_aac"
    case opus = "opus"
    case losslessALAC = "lossless_alac"
}

public enum RepeatMode: String, Codable, Sendable, CaseIterable {
    case off
    case all
    case one
}

// MARK: - Auth & User Profile

public struct UserPreferences: Codable, Sendable, Equatable {
    public var theme: String?
    public var crossfadeSec: Double?
    public var preferredStreamTier: StreamQualityPreference?
    public var loudnessNormalization: Bool?

    public init(
        theme: String? = "system",
        crossfadeSec: Double? = 6.0,
        preferredStreamTier: StreamQualityPreference? = .losslessALAC,
        loudnessNormalization: Bool? = true
    ) {
        self.theme = theme
        self.crossfadeSec = crossfadeSec
        self.preferredStreamTier = preferredStreamTier
        self.loudnessNormalization = loudnessNormalization
    }
}

public struct UserProfile: Codable, Sendable, Identifiable, Equatable {
    public let id: Int
    public let email: String
    public let username: String
    public let displayName: String?
    public let avatarUrl: String?
    public let role: String
    public let storageQuotaBytes: Int64
    public let preferences: UserPreferences
    public let createdAt: String
}

public struct AuthSessionResponse: Codable, Sendable {
    public let user: UserProfile
    public let accessToken: String
    public let refreshToken: String
    public let expiresInSec: Int
}

// MARK: - Catalog, Apple CMAF HLS Stream & Synced Lyrics

public struct ArtistRef: Codable, Sendable, Identifiable, Equatable, Hashable {
    public let id: Int
    public let name: String
    public let role: String
}

public struct AlbumRef: Codable, Sendable, Identifiable, Equatable, Hashable {
    public let id: Int
    public let title: String
    public let releaseYear: Int?
    public let artworkUrl: String?
    public let blurhash: String?
    public let isGaplessAlbum: Bool
}

public struct AudioFeaturesSummary: Codable, Sendable, Equatable, Hashable {
    public let bpm: Double?
    public let musicalKey: String?
    public let camelotKey: String?
    public let loudnessLufs: Double?
    public let energy: Double?
    public let introEndSec: Double?
    public let outroStartSec: Double?
    public let waveformUrl: String?
    public let hasStems: Bool
}

public struct TrackSummary: Codable, Sendable, Identifiable, Equatable, Hashable {
    public let id: Int
    public let ownerId: Int
    public let visibility: ResourceVisibility
    public var title: String
    public let artists: [ArtistRef]
    public let album: AlbumRef?
    public let genres: [String]
    public let releaseYear: Int?
    public let durationMs: Int?
    public let status: String
    public let analysisStatus: String
    public let sourceType: String
    public let artworkUrl: String?
    public let blurhash: String?
    public var isFavorite: Bool
    public let hasSyncedLyrics: Bool
    public let audioFeatures: AudioFeaturesSummary?
    public let createdAt: String

    public var artistSubtitle: String {
        artists.isEmpty ? "Thư viện cá nhân" : artists.map(\.name).joined(separator: ", ")
    }
}

public struct PaginatedTracksResponse: Codable, Sendable {
    public let items: [TrackSummary]
    public let total: Int
    public let page: Int
    public let limit: Int
}

public struct StreamPlaybackDescriptor: Codable, Sendable, Equatable {
    public let trackId: Int
    public let protocolName: String
    public let hlsMasterUrl: String
    public let losslessDirectUrl: String?
    public let expiresAt: String
    public let loudnessLufs: Double?
    public let isGaplessAlbum: Bool

    enum CodingKeys: String, CodingKey {
        case trackId
        case protocolName = "protocol"
        case hlsMasterUrl
        case losslessDirectUrl
        case expiresAt
        case loudnessLufs
        case isGaplessAlbum
    }
}

public struct LyricLine: Codable, Sendable, Equatable, Identifiable {
    public var id: Int { timeMs }
    public let timeMs: Int
    public let text: String

    public init(timeMs: Int, text: String) {
        self.timeMs = timeMs
        self.text = text
    }
}

public struct LyricDocument: Codable, Sendable, Equatable {
    public let trackId: Int
    public let language: String
    public let isSynced: Bool
    public let source: String
    public let plainText: String?
    public let lrcContent: String?
    public let lines: [LyricLine]
    public let updatedAt: String
}

// MARK: - Cross-Device Handoff & DJ Mixes

public struct PlaybackSessionState: Codable, Sendable, Equatable {
    public let userId: Int
    public let currentTrackId: Int?
    public let positionMs: Int
    public let isPlaying: Bool
    public let repeatMode: RepeatMode
    public let shuffleEnabled: Bool
    public let queueTrackIds: [Int]
    public let activeDeviceId: String?
    public let activeDeviceName: String?
    public let activePlatform: ClientPlatform
    public let updatedAt: String
}

public struct UpdatePlaybackSessionRequest: Codable, Sendable {
    public let currentTrackId: Int?
    public let positionMs: Int
    public let isPlaying: Bool
    public let repeatMode: RepeatMode
    public let shuffleEnabled: Bool
    public let queueTrackIds: [Int]
    public let deviceId: String
    public let deviceName: String
    public let platform: ClientPlatform

    public init(
        currentTrackId: Int?,
        positionMs: Int,
        isPlaying: Bool,
        repeatMode: RepeatMode,
        shuffleEnabled: Bool,
        queueTrackIds: [Int],
        deviceId: String,
        deviceName: String,
        platform: ClientPlatform = .ios
    ) {
        self.currentTrackId = currentTrackId
        self.positionMs = positionMs
        self.isPlaying = isPlaying
        self.repeatMode = repeatMode
        self.shuffleEnabled = shuffleEnabled
        self.queueTrackIds = queueTrackIds
        self.deviceId = deviceId
        self.deviceName = deviceName
        self.platform = platform
    }
}

public struct RecordPlayEventRequest: Codable, Sendable {
    public let trackId: Int
    public let durationPlayedMs: Int
    public let completed: Bool
    public let skippedEarly: Bool
    public let clientPlatform: ClientPlatform

    public init(
        trackId: Int,
        durationPlayedMs: Int,
        completed: Bool,
        skippedEarly: Bool = false,
        clientPlatform: ClientPlatform = .ios
    ) {
        self.trackId = trackId
        self.durationPlayedMs = durationPlayedMs
        self.completed = completed
        self.skippedEarly = skippedEarly
        self.clientPlatform = clientPlatform
    }
}

public struct MixSummary: Codable, Sendable, Identifiable, Equatable {
    public let id: Int
    public let ownerId: Int
    public let title: String
    public let mixType: String
    public let status: String
    public let progressPercent: Int
    public let targetBpm: Double?
    public let energyFlow: String
    public let durationMs: Int?
    public let trackIds: [Int]
    public let createdAt: String
}

public struct PresignUploadResponse: Codable, Sendable {
    public let deduplicated: Bool
    public let trackId: Int
    public let uploadUrl: String?
    public let objectKey: String?
    public let expiresInSec: Int?
}

public struct IngestEnqueueResponse: Codable, Sendable {
    public let trackId: Int
    public let jobId: String
    public let queue: String
    public let status: String
    public let provider: String?
}

public struct PlaylistSummary: Codable, Sendable, Identifiable, Equatable, Hashable {
    public let id: Int
    public let ownerId: Int
    public let visibility: ResourceVisibility
    public let title: String
    public let description: String?
    public let coverUrl: String?
    public let blurhash: String?
    public let trackCount: Int
    public let isAiManaged: Bool?
    public let aiSlug: String?
    public let updatedAt: String
}

public struct PlaylistDetail: Codable, Sendable, Equatable {
    public let playlist: PlaylistSummary
    public let tracks: [TrackSummary]

    public init(playlist: PlaylistSummary, tracks: [TrackSummary]) {
        self.playlist = playlist
        self.tracks = tracks
    }
}

public struct UserListeningStats: Codable, Sendable, Equatable {
    public let totalTracksVisible: Int
    public let totalFavorites: Int
    public let totalPlaylists: Int
    public let totalPlays: Int
    public let totalDurationPlayedMs: Int
    public let recentTracks: [TrackSummary]
}

// MARK: - AI Personal Music Assistant, Curator Home & Discovery

public struct AiCompletenessStats: Codable, Sendable, Equatable {
    public let completenessScore: Int
    public let totalTracks: Int
    public let metadataCoverage: Int
    public let artworkCoverage: Int
    public let lyricsCoverage: Int
    public let reviewCoverage: Int
}

public struct AiHomeSpotlight: Codable, Sendable, Equatable {
    public let track: TrackSummary
    public let headline: String
    public let reason: String
    public let slot: String
    public let priorityScore: Double
    public let moods: [String]
}

public struct AiHomeShelf: Codable, Sendable, Identifiable, Equatable {
    public let id: String
    public let title: String
    public let subtitle: String
    public let slot: String?
    public let tracks: [TrackSummary]
}

public struct AiHomeResponse: Codable, Sendable, Equatable {
    public let currentSlot: String
    public let slotLabel: String
    public let aiActive: Bool
    public let spotlight: AiHomeSpotlight?
    public let shelves: [AiHomeShelf]
    public let dailyMixes: [PlaylistSummary]
    public let digestSummary: String?
    public let digestHeadline: String?
    public let pendingActionCount: Int
    public let pendingDiscoveryCount: Int
    public let completeness: AiCompletenessStats
    public let pinnedTrackIds: [Int]
}

public struct AiTrackReview: Codable, Sendable, Identifiable, Equatable {
    public var id: Int { trackId }
    public let trackId: Int
    public let trackTitle: String?
    public let providerUsed: String
    public let modelUsed: String
    public let tasteMatchScore: Double
    public let qualityScore: Double
    public let priorityScore: Double
    public let timeSlots: [String]
    public let homepagePin: Bool
    public let cooldownUntil: String?
    public let moods: [String]
    public let contexts: [String]
    public let genres: [String]
    public let suggestedTitle: String?
    public let suggestedArtist: String?
    public let summary: String
    public let possibleDuplicateTrackId: Int?
    public let reviewedAt: String
}

public struct AiActionPayload: Codable, Sendable, Equatable {
    public let currentTitle: String?
    public let suggestedTitle: String?
    public let suggestedArtist: String?
    public let keepTitle: String?
    public let keepQuality: String?
    public let keepDurationMs: Int?
    public let deleteTitle: String?
    public let deleteQuality: String?
    public let deleteDurationMs: Int?
}

public struct AiActionItem: Codable, Sendable, Identifiable, Equatable {
    public let id: Int
    public let trackId: Int?
    public let actionType: String
    public let payload: AiActionPayload?
    public let reason: String
    public let status: String
    public let createdAt: String
    public let resolvedAt: String?
}

public struct AiActionBatchResolveResponse: Codable, Sendable, Equatable {
    public let processedCount: Int
    public let appliedIds: [Int]
    public let dismissedIds: [Int]
}

public struct AiDailyDigest: Codable, Sendable, Identifiable, Equatable {
    public let id: Int
    public let digestDate: String
    public let providerUsed: String
    public let headline: String
    public let summary: String
    public let generatedPlaylistIds: [Int]
    public let createdAt: String
}

public struct AiTasteProfile: Codable, Sendable, Equatable {
    public let topGenres: [String]
    public let topMoods: [String]
    public let topArtists: [String]
    public let listeningPeakSlot: String?
    public let summary: String?
}

public struct AiOverviewResponse: Codable, Sendable, Equatable {
    public let latestDigest: AiDailyDigest?
    public let dailyMixes: [PlaylistSummary]
    public let pendingActions: [AiActionItem]
    public let recentReviews: [AiTrackReview]
    public let tasteProfile: AiTasteProfile
    public let completeness: AiCompletenessStats
    public let activeProvider: String
}

public struct AiCollectionCompleteResponse: Codable, Sendable, Equatable {
    public let scannedTracks: Int
    public let artworkAdded: Int
    public let lyricsAdded: Int
    public let metadataUpdated: Int
    public let reviewsCreated: Int
    public let missingTrackActionsCreated: Int
    public let completeness: AiCompletenessStats
}

public struct AiProviderStatus: Codable, Sendable, Identifiable, Equatable {
    public let id: String
    public let displayName: String
    public let kind: String
    public let description: String
    public let installed: Bool
    public let version: String?
    public let authStatus: String
    public let authEmail: String?
    public let detail: String?
}

public struct AiDiscoverySeed: Codable, Sendable, Identifiable, Equatable {
    public var id: String { "\(seedType):\(value)" }
    public let seedType: String
    public let value: String
    public let label: String
    public let subtitle: String?
    public let trackCount: Int
}

public struct AiDiscoverySeedsResponse: Codable, Sendable, Equatable {
    public let items: [AiDiscoverySeed]?
    public let artists: [AiDiscoverySeed]
    public let moods: [AiDiscoverySeed]
    public let suggestedTopics: [AiDiscoverySeed]
}

public struct AiDiscoveryCandidate: Codable, Sendable, Equatable {
    public let platform: String
    public let title: String
    public let channel: String
    public let url: String
    public let durationSec: Int?
    public let thumbnailUrl: String?
    public let score: Double
}

public struct AiDiscoveryItem: Codable, Sendable, Identifiable, Equatable {
    public let id: Int
    public let seedType: String
    public let seedValue: String
    public let title: String
    public let artistName: String
    public let albumName: String?
    public let releaseYear: Int?
    public let tasteMatchScore: Double
    public let reason: String
    public let candidates: [AiDiscoveryCandidate]
    public let selectedCandidateIdx: Int
    public let status: String
    public let ingestedTrackId: Int?
    public let createdAt: String
}

public struct AiDiscoveryApproveResponse: Codable, Sendable, Equatable {
    public let item: AiDiscoveryItem
    public let trackId: Int
    public let jobId: String
}
