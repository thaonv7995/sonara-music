import CryptoKit
import Foundation

public enum MusicAPIError: Error, LocalizedError, Sendable {
    case unauthorized
    case serverError(statusCode: Int, message: String)
    case invalidURL

    public var errorDescription: String? {
        switch self {
        case .unauthorized:
            return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."
        case let .serverError(code, message):
            return "Lỗi máy chủ (\(code)): \(message)"
        case .invalidURL:
            return "Địa chỉ máy chủ không hợp lệ."
        }
    }
}

/// Computes lowercase hex SHA-256 of a local audio file using Apple CryptoKit for 0.2s server-side deduplication.
public func sha256Hex(of data: Data) -> String {
    let digest = SHA256.hash(data: data)
    return digest.map { String(format: "%02x", $0) }.joined()
}

/// Swift 6 Actor HTTP/3-ready API Client with automatic 401 JWT refresh rotation & S3 Presigned Upload.
public actor MusicAPIClient {
    public private(set) var baseURL: URL
    private let session: URLSession
    private let tokenVault: any TokenVault
    private let decoder = JSONDecoder()
    private let encoder = JSONEncoder()
    private var activeRefreshTask: Task<Bool, Never>?

    public init(
        baseURL: URL,
        tokenVault: any TokenVault = KeychainTokenVault(),
        session: URLSession? = nil
    ) {
        self.baseURL = baseURL
        self.tokenVault = tokenVault
        if let session {
            self.session = session
        } else {
            let config = URLSessionConfiguration.default
            config.waitsForConnectivity = false
            config.timeoutIntervalForRequest = 15
            self.session = URLSession(configuration: config)
        }
    }

    public func setBaseURL(_ newBaseURL: URL) {
        self.baseURL = newBaseURL
    }

    // MARK: - Authentication

    public func login(
        emailOrUsername: String,
        password: String,
        deviceName: String = "iPhone"
    ) async throws -> AuthSessionResponse {
        struct Payload: Encodable {
            let emailOrUsername: String
            let password: String
            let deviceName: String
            let clientPlatform: ClientPlatform
        }
        let response: AuthSessionResponse = try await request(
            path: "/api/v2/auth/login",
            method: "POST",
            body: Payload(
                emailOrUsername: emailOrUsername,
                password: password,
                deviceName: deviceName,
                clientPlatform: .ios
            ),
            authenticated: false
        )
        await tokenVault.saveTokens(
            accessToken: response.accessToken,
            refreshToken: response.refreshToken
        )
        return response
    }

    public func register(
        email: String,
        username: String,
        password: String
    ) async throws -> AuthSessionResponse {
        struct Payload: Encodable {
            let email: String
            let username: String
            let password: String
        }
        let response: AuthSessionResponse = try await request(
            path: "/api/v2/auth/register",
            method: "POST",
            body: Payload(email: email, username: username, password: password),
            authenticated: false
        )
        await tokenVault.saveTokens(
            accessToken: response.accessToken,
            refreshToken: response.refreshToken
        )
        return response
    }

    public func hasSavedSession() async -> Bool {
        await tokenVault.loadTokens() != nil
    }

    public func getCurrentUser() async throws -> UserProfile {
        try await request(path: "/api/v2/auth/me")
    }

    public func changePassword(
        currentPassword: String,
        newPassword: String
    ) async throws -> AuthSessionResponse {
        struct Payload: Encodable {
            let currentPassword: String
            let newPassword: String
        }
        let response: AuthSessionResponse = try await request(
            path: "/api/v2/auth/password",
            method: "PUT",
            body: Payload(currentPassword: currentPassword, newPassword: newPassword)
        )
        await tokenVault.saveTokens(
            accessToken: response.accessToken,
            refreshToken: response.refreshToken
        )
        return response
    }

    public func logout() async {
        await tokenVault.clearTokens()
    }

    // MARK: - Catalog, Apple CMAF HLS Stream, Radio & Synced Lyrics

    public func listTracks(
        query: String? = nil,
        page: Int = 1,
        limit: Int = 50
    ) async throws -> PaginatedTracksResponse {
        var items = [
            URLQueryItem(name: "page", value: String(page)),
            URLQueryItem(name: "limit", value: String(limit)),
        ]
        if let query, !query.isEmpty {
            items.append(URLQueryItem(name: "query", value: query))
        }
        return try await request(path: "/api/v2/tracks", queryItems: items)
    }

    public func getTrackStream(trackId: Int) async throws -> StreamPlaybackDescriptor {
        try await request(path: "/api/v2/tracks/\(trackId)/stream")
    }

    public func updateTrack(trackId: Int, title: String) async throws -> TrackSummary {
        struct Payload: Encodable { let title: String }
        return try await request(
            path: "/api/v2/tracks/\(trackId)",
            method: "PATCH",
            body: Payload(title: title)
        )
    }

    public func deleteTrack(trackId: Int) async throws {
        struct Ack: Decodable { let deleted: Bool }
        let _: Ack = try await request(path: "/api/v2/tracks/\(trackId)", method: "DELETE")
    }

    public func getTrackLyrics(trackId: Int, language: String? = nil) async throws -> LyricDocument {
        var items: [URLQueryItem] = []
        if let language { items.append(URLQueryItem(name: "lang", value: language)) }
        return try await request(path: "/api/v2/tracks/\(trackId)/lyrics", queryItems: items)
    }

    public func getTrackRadio(trackId: Int, limit: Int = 15) async throws -> [TrackSummary] {
        struct Wrapper: Decodable { let items: [TrackSummary] }
        let res: Wrapper = try await request(
            path: "/api/v2/tracks/\(trackId)/radio",
            queryItems: [URLQueryItem(name: "limit", value: String(limit))]
        )
        return res.items
    }

    // MARK: - Favorites, Offline History Replay & Cross-Device Handoff

    public func setFavorite(trackId: Int, isFavorite: Bool) async throws {
        struct Ack: Decodable { let trackId: Int }
        let _: Ack = try await request(
            path: "/api/v2/me/favorites/\(trackId)",
            method: isFavorite ? "PUT" : "DELETE"
        )
    }

    public func recordPlayEvent(_ event: RecordPlayEventRequest) async throws {
        struct Ack: Decodable { let recorded: Bool }
        let _: Ack = try await request(path: "/api/v2/me/history", method: "POST", body: event)
    }

    public func fetchPlaybackSession() async throws -> PlaybackSessionState {
        try await request(path: "/api/v2/me/player/session")
    }

    public func syncPlaybackSession(_ state: UpdatePlaybackSessionRequest) async throws -> PlaybackSessionState {
        try await request(path: "/api/v2/me/player/session", method: "PUT", body: state)
    }

    // MARK: - Playlists, DJ Auto-Mix & Personal Listening Stats

    public func listPlaylists() async throws -> [PlaylistSummary] {
        struct Wrapper: Decodable { let items: [PlaylistSummary] }
        let res: Wrapper = try await request(path: "/api/v2/playlists")
        return res.items
    }

    public func getPlaylistDetail(playlistId: Int) async throws -> PlaylistDetail {
        try await request(path: "/api/v2/playlists/\(playlistId)")
    }

    public func createPlaylist(title: String, visibility: ResourceVisibility = .private) async throws -> PlaylistSummary {
        struct Payload: Encodable {
            let title: String
            let visibility: ResourceVisibility
        }
        return try await request(
            path: "/api/v2/playlists",
            method: "POST",
            body: Payload(title: title, visibility: visibility)
        )
    }

    public func addTrackToPlaylist(playlistId: Int, trackId: Int) async throws -> PlaylistDetail {
        struct Payload: Encodable { let trackId: Int }
        return try await request(
            path: "/api/v2/playlists/\(playlistId)/tracks",
            method: "POST",
            body: Payload(trackId: trackId)
        )
    }

    public func removeTrackFromPlaylist(playlistId: Int, trackId: Int) async throws {
        struct Ack: Decodable { let removed: Bool }
        let _: Ack = try await request(
            path: "/api/v2/playlists/\(playlistId)/tracks/\(trackId)",
            method: "DELETE"
        )
    }

    public func deletePlaylist(playlistId: Int) async throws {
        struct Ack: Decodable { let deleted: Bool }
        let _: Ack = try await request(
            path: "/api/v2/playlists/\(playlistId)",
            method: "DELETE"
        )
    }

    public func listMixes() async throws -> [MixSummary] {
        struct Wrapper: Decodable { let items: [MixSummary] }
        let res: Wrapper = try await request(path: "/api/v2/mixes")
        return res.items
    }

    public func createAutoMix(
        trackCount: Int,
        energyFlow: String,
        useStemSeparation: Bool
    ) async throws -> MixSummary {
        struct Payload: Encodable {
            let trackCount: Int
            let energyFlow: String
            let useStemSeparation: Bool
        }
        return try await request(
            path: "/api/v2/mixes/auto",
            method: "POST",
            body: Payload(
                trackCount: trackCount,
                energyFlow: energyFlow,
                useStemSeparation: useStemSeparation
            )
        )
    }

    public func getListeningStats() async throws -> UserListeningStats {
        try await request(path: "/api/v2/me/stats")
    }

    // MARK: - AI Personal Music Assistant, Curator Home & Discovery

    public func fetchAiHome() async throws -> AiHomeResponse {
        try await request(path: "/api/v2/ai/home")
    }

    public func fetchAiOverview() async throws -> AiOverviewResponse {
        try await request(path: "/api/v2/ai/overview")
    }

    public func fetchAiProviders() async throws -> [AiProviderStatus] {
        struct Wrapper: Decodable { let items: [AiProviderStatus] }
        let res: Wrapper = try await request(path: "/api/v2/ai/providers")
        return res.items
    }

    public func sendAiTrackFeedback(trackId: Int, feedback: String) async throws -> AiTrackReview {
        struct Payload: Encodable { let feedback: String }
        return try await request(
            path: "/api/v2/ai/tracks/\(trackId)/feedback",
            method: "POST",
            body: Payload(feedback: feedback)
        )
    }

    public func runAiTrackReview(trackId: Int) async throws -> AiTrackReview {
        try await request(path: "/api/v2/ai/tracks/\(trackId)/review", method: "POST")
    }

    public func runAiDailyCurator() async throws -> AiDailyDigest {
        try await request(path: "/api/v2/ai/daily/run", method: "POST")
    }

    public func runAiCollectionComplete() async throws -> AiCollectionCompleteResponse {
        try await request(path: "/api/v2/ai/collection/complete", method: "POST")
    }

    public func applyAiAction(actionId: Int) async throws -> AiActionItem {
        try await request(path: "/api/v2/ai/actions/\(actionId)/apply", method: "POST")
    }

    public func dismissAiAction(actionId: Int) async throws -> AiActionItem {
        try await request(path: "/api/v2/ai/actions/\(actionId)/dismiss", method: "POST")
    }

    public func resolveAiActionsBatch(mode: String) async throws -> AiActionBatchResolveResponse {
        struct Payload: Encodable {
            let mode: String
        }
        return try await request(
            path: "/api/v2/ai/actions/resolve-batch",
            method: "POST",
            body: Payload(mode: mode)
        )
    }

    public func fetchAiDiscoverySeeds(query: String? = nil, limit: Int = 150) async throws -> AiDiscoverySeedsResponse {
        var items = [URLQueryItem(name: "limit", value: String(limit))]
        if let query, !query.isEmpty {
            items.append(URLQueryItem(name: "q", value: query))
        }
        return try await request(path: "/api/v2/ai/discovery/seeds", queryItems: items)
    }

    public func fetchAiDiscoveryItems(status: String? = nil) async throws -> [AiDiscoveryItem] {
        struct Wrapper: Decodable { let items: [AiDiscoveryItem] }
        var queryItems: [URLQueryItem] = []
        if let status {
            queryItems.append(URLQueryItem(name: "status", value: status))
        }
        let res: Wrapper = try await request(path: "/api/v2/ai/discovery/items", queryItems: queryItems)
        return res.items
    }

    public func runAiDiscovery(
        seedType: String,
        seedValue: String,
        platform: String = "youtube",
        limit: Int = 6
    ) async throws -> [AiDiscoveryItem] {
        struct Payload: Encodable {
            let seedType: String
            let seedValue: String
            let platform: String
            let limit: Int
        }
        struct Wrapper: Decodable { let items: [AiDiscoveryItem] }
        let res: Wrapper = try await request(
            path: "/api/v2/ai/discovery/run",
            method: "POST",
            body: Payload(seedType: seedType, seedValue: seedValue, platform: platform, limit: limit)
        )
        return res.items
    }

    public func approveAiDiscoveryItem(
        itemId: Int,
        candidateIndex: Int = 0,
        targetPlaylistId: Int? = nil
    ) async throws -> AiDiscoveryApproveResponse {
        struct Payload: Encodable {
            let candidateIndex: Int
            let targetPlaylistId: Int?
        }
        return try await request(
            path: "/api/v2/ai/discovery/items/\(itemId)/approve",
            method: "POST",
            body: Payload(candidateIndex: candidateIndex, targetPlaylistId: targetPlaylistId)
        )
    }

    public func dismissAiDiscoveryItem(itemId: Int) async throws -> AiDiscoveryItem {
        try await request(path: "/api/v2/ai/discovery/items/\(itemId)/dismiss", method: "POST")
    }

    // MARK: - iOS Share Extension & Direct CryptoKit Deduplicated Upload

    public func ingestExternalLink(
        url: String,
        title: String? = nil,
        targetPlaylistId: Int? = nil
    ) async throws -> IngestEnqueueResponse {
        struct Payload: Encodable {
            let url: String
            let title: String?
            let targetPlaylistId: Int?
        }
        return try await request(
            path: "/api/v2/ingest/link",
            method: "POST",
            body: Payload(url: url, title: title, targetPlaylistId: targetPlaylistId)
        )
    }

    public func uploadAudioFile(
        fileData: Data,
        fileName: String,
        mimeType: String,
        title: String? = nil
    ) async throws -> Int {
        struct PresignPayload: Encodable {
            let fileName: String
            let mimeType: String
            let fileSizeBytes: Int
            let contentHashSha256: String
            let title: String?
        }
        struct CompletePayload: Encodable {
            let trackId: Int
            let objectKey: String
        }

        let hash = sha256Hex(of: fileData)
        let presigned: PresignUploadResponse = try await request(
            path: "/api/v2/ingest/presign",
            method: "POST",
            body: PresignPayload(
                fileName: fileName,
                mimeType: mimeType,
                fileSizeBytes: fileData.count,
                contentHashSha256: hash,
                title: title
            )
        )

        // Instant 0.2s deduplication — skip S3 upload!
        if presigned.deduplicated {
            return presigned.trackId
        }

        guard let uploadUrlString = presigned.uploadUrl,
              let uploadURL = URL(string: uploadUrlString),
              let objectKey = presigned.objectKey
        else {
            throw MusicAPIError.invalidURL
        }

        var putReq = URLRequest(url: uploadURL)
        putReq.httpMethod = "PUT"
        putReq.setValue(mimeType, forHTTPHeaderField: "Content-Type")
        let (_, putResp) = try await session.upload(for: putReq, from: fileData)
        if let http = putResp as? HTTPURLResponse, !(200 ..< 300).contains(http.statusCode) {
            throw MusicAPIError.serverError(statusCode: http.statusCode, message: "S3 direct upload failed")
        }

        let _: IngestEnqueueResponse = try await request(
            path: "/api/v2/ingest/complete",
            method: "POST",
            body: CompletePayload(trackId: presigned.trackId, objectKey: objectKey)
        )
        return presigned.trackId
    }

    // MARK: - Core Request Transport with Silent Refresh Rotation

    private func request<T: Decodable>(
        path: String,
        method: String = "GET",
        queryItems: [URLQueryItem] = [],
        body: (any Encodable)? = nil,
        authenticated: Bool = true,
        allowRetryOn401: Bool = true
    ) async throws -> T {
        guard var components = URLComponents(
            url: baseURL.appendingPathComponent(path),
            resolvingAgainstBaseURL: false
        ) else {
            throw MusicAPIError.invalidURL
        }
        if !queryItems.isEmpty {
            components.queryItems = queryItems
        }
        guard let url = components.url else {
            throw MusicAPIError.invalidURL
        }

        var req = URLRequest(url: url)
        req.httpMethod = method
        if let body {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try encoder.encode(AnyEncodable(body))
        }
        if authenticated, let tokens = await tokenVault.loadTokens() {
            req.setValue("Bearer \(tokens.accessToken)", forHTTPHeaderField: "Authorization")
        }

        let (data, response) = try await session.data(for: req)
        guard let http = response as? HTTPURLResponse else {
            throw MusicAPIError.serverError(statusCode: 0, message: "Invalid HTTP response")
        }

        if http.statusCode == 401, authenticated, allowRetryOn401, await attemptTokenRefresh() {
            return try await request(
                path: path,
                method: method,
                queryItems: queryItems,
                body: body,
                authenticated: authenticated,
                allowRetryOn401: false
            )
        }

        if http.statusCode == 401 {
            throw MusicAPIError.unauthorized
        }

        guard (200 ..< 300).contains(http.statusCode) else {
            let msg = String(data: data, encoding: .utf8) ?? "Unknown error"
            throw MusicAPIError.serverError(statusCode: http.statusCode, message: msg)
        }

        return try decoder.decode(T.self, from: data)
    }

    /// Single-flight token refresh coalescing: concurrent 401 requests await the exact same
    /// rotation call so single-use refresh tokens are never raced or accidentally cleared.
    private func attemptTokenRefresh() async -> Bool {
        if let inFlight = activeRefreshTask {
            return await inFlight.value
        }

        let task = Task<Bool, Never> {
            guard let tokens = await self.tokenVault.loadTokens() else { return false }
            struct RefreshPayload: Encodable { let refreshToken: String }
            do {
                let rotated: AuthSessionResponse = try await self.request(
                    path: "/api/v2/auth/refresh",
                    method: "POST",
                    body: RefreshPayload(refreshToken: tokens.refreshToken),
                    authenticated: false,
                    allowRetryOn401: false
                )
                await self.tokenVault.saveTokens(
                    accessToken: rotated.accessToken,
                    refreshToken: rotated.refreshToken
                )
                return true
            } catch MusicAPIError.unauthorized {
                await self.tokenVault.clearTokens()
                return false
            } catch {
                // Keep saved tokens intact on transient offline / timeout errors
                return false
            }
        }

        activeRefreshTask = task
        let result = await task.value
        activeRefreshTask = nil
        return result
    }
}

private struct AnyEncodable: Encodable {
    private let encodeFn: (Encoder) throws -> Void
    init(_ wrapped: any Encodable) {
        self.encodeFn = wrapped.encode(to:)
    }
    func encode(to encoder: Encoder) throws {
        try encodeFn(encoder)
    }
}
