import AVFoundation
import Foundation
import MediaPlayer
import MusicAPI
import Observation
import OfflineStoreKit
#if canImport(UIKit)
import UIKit

/// Constructs `MPMediaItemArtwork` strictly outside `@MainActor` isolation so MediaRemote's
/// background queue can invoke the `requestHandler` closure without triggering Swift 6's
/// `@MainActor` executor assertion crash (`_dispatch_assert_queue_fail`).
private func buildSafeNowPlayingArtwork(from data: Data) -> MPMediaItemArtwork? {
    guard data.count <= 8_000_000,
          let image = UIImage(data: data),
          image.size.width > 0,
          image.size.height > 0
    else {
        return nil
    }
    return MPMediaItemArtwork(boundsSize: image.size) { _ in image }
}
#endif

/// Helper to register `MPRemoteCommand` targets outside `@MainActor` isolation so callbacks
/// invoked from MediaRemote's non-main queues never hit Swift 6 MainActor executor traps.
private func registerNonIsolatedCommand(
    _ command: MPRemoteCommand,
    handler: @escaping @Sendable (MPRemoteCommandEvent) -> MPRemoteCommandHandlerStatus
) {
    command.isEnabled = true
    command.addTarget { event in
        handler(event)
    }
}

public enum AuthBootState: Sendable, Equatable {
    case checking
    case authenticated
    case unauthenticated
}

public enum SleepTimerPreset: Int, CaseIterable, Identifiable, Sendable {
    case off = 0
    case minutes15 = 15
    case minutes30 = 30
    case minutes45 = 45
    case minutes60 = 60
    case endOfTrack = -1

    public var id: Int { rawValue }

    public var displayTitle: String {
        switch self {
        case .off: return "Tắt hẹn giờ"
        case .minutes15: return "15 phút"
        case .minutes30: return "30 phút"
        case .minutes45: return "45 phút"
        case .minutes60: return "60 phút"
        case .endOfTrack: return "Hết bài hiện tại"
        }
    }
}

public enum PreferredAudioQuality: String, CaseIterable, Identifiable, Sendable {
    case auto
    case lossless
    case high256
    case balanced160
    case dataSaver64

    public var id: String { rawValue }

    public var displayTitle: String {
        switch self {
        case .auto: return "Tự động (Cao nhất)"
        case .lossless: return "Lossless (ALAC)"
        case .high256: return "Cao · AAC 256 kbps"
        case .balanced160: return "Cân bằng · Opus 160 kbps"
        case .dataSaver64: return "Tiết kiệm 4G · AAC 64 kbps"
        }
    }

    public var peakBitRate: Double {
        switch self {
        case .auto, .lossless: return 0 // Unlimited -> AVPlayer picks ALAC or 256k AAC
        case .high256: return 300_000
        case .balanced160: return 195_000
        case .dataSaver64: return 85_000
        }
    }
}

public struct ActiveAudioQualityInfo: Sendable, Equatable {
    public let badge: String
    public let detail: String
    public let isLossless: Bool
    public let isOffline: Bool

    public init(badge: String, detail: String, isLossless: Bool, isOffline: Bool) {
        self.badge = badge
        self.detail = detail
        self.isLossless = isLossless
        self.isOffline = isOffline
    }
}

/// Pure Native iOS 18 Playback Engine (`@Observable` + `@MainActor`)
/// Integrates `AVQueuePlayer`, native offline HLS downloads with real progress, automatic loudness
/// matching, Lock Screen / Dynamic Island `MPNowPlayingInfoCenter` (with real artwork),
/// Sleep Timer, Haptics, Offline Play History Outbox, and Cross-Device Continue Listening.
@MainActor
@Observable
public final class PlaybackController {
    public private(set) var currentTrack: TrackSummary?
    public private(set) var queue: [TrackSummary] = []
    public private(set) var isPlaying: Bool = false
    public private(set) var positionMs: Int = 0
    public private(set) var durationMs: Int = 0
    public private(set) var activeLyricLines: [LyricLine] = []
    public private(set) var activeLyricIndex: Int?
    public private(set) var isLosslessActive: Bool = false
    public private(set) var activeQuality: ActiveAudioQualityInfo?
    public private(set) var preferredQuality: PreferredAudioQuality =
        PreferredAudioQuality(rawValue: UserDefaults.standard.string(forKey: "pm_preferred_quality") ?? "") ?? .auto
    public private(set) var remoteHandoffBanner: PlaybackSessionState?
    public var repeatMode: RepeatMode = .off
    public var shuffleEnabled: Bool = false
    public var isShowingLyrics: Bool = false
    public var isShowingQueue: Bool = false
    public var isPlayerSheetPresented: Bool = false
    public var isScrubbing: Bool = false
    public var scrubPositionMs: Double = 0
    public var isFileImporterPresented: Bool = false
    public var libraryTracks: [TrackSummary] = []
    public var searchQuery: String = ""

    // Pagination & Processing Poll State
    public private(set) var currentPage: Int = 1
    public private(set) var totalTrackCount: Int = 0
    public private(set) var isLoadingMore: Bool = false
    public var hasMoreTracks: Bool {
        libraryTracks.count < totalTrackCount
    }

    // Sleep Timer State
    public private(set) var sleepTimerPreset: SleepTimerPreset = .off
    public private(set) var sleepTimerRemainingSec: Int = 0

    // Session, Theme & Library Navigation State
    public var selectedThemeId: String = UserDefaults.standard.string(forKey: "pm_app_theme") ?? "obsidian"
    public var authState: AuthBootState = .checking
    public var isAuthenticated: Bool = false
    public var offlineBypassEnabled: Bool = false
    public var showServerUrlEditor: Bool = false
    public var serverUrlInput: String = ""
    public var authEmailOrUser: String = ""
    public var authPassword: String = ""
    public var rememberCredentials: Bool = UserDefaults.standard.object(forKey: "pm_remember_credentials") as? Bool ?? true
    public var currentPasswordInput: String = ""
    public var newPasswordInput: String = ""
    public var confirmPasswordInput: String = ""
    public var isUpdatingPassword: Bool = false
    public var passwordFeedback: String?
    public var passwordFeedbackIsError: Bool = false
    public var currentUser: UserProfile?
    public var statusBanner: String?

    public var libraryFilterMode: Int = 0
    public var playlists: [PlaylistSummary] = []
    public var selectedPlaylistDetail: PlaylistDetail?
    public var pendingDeleteTrack: TrackSummary?
    public var pendingRenameTrack: TrackSummary?
    public var renameTrackTitleInput: String = ""
    public var isUploadingFile: Bool = false
    public var newPlaylistTitle: String = ""
    public var externalLinkInput: String = ""
    public var listeningStats: UserListeningStats?
    public var downloadedTrackIds: Set<Int> = []
    public var downloadingProgress: [Int: Double] = [:]

    // AI Personal Music Assistant, Curator Home & Discovery State (no @State macros needed in SwiftUI)
    public var aiHome: AiHomeResponse?
    public var aiOverview: AiOverviewResponse?
    public var aiProviders: [AiProviderStatus] = []
    public var aiDiscoverySeeds: AiDiscoverySeedsResponse?
    public var aiDiscoveryItems: [AiDiscoveryItem] = []
    public var isAiAssistantSheetPresented: Bool = false
    public var aiAssistantTab: Int = 0
    public var isRunningAiJob: Bool = false
    public var discoverySeedType: String = "artist"
    public var discoverySeedInput: String = ""
    public var discoveryPlatform: String = "youtube"
    public var discoveryCandidateChoices: [Int: Int] = [:]
    public var showAllPendingAiActions: Bool = false

    private let player = AVQueuePlayer()
    private let apiClient: MusicAPIClient
    private let offlineAssets: HLSOfflineAssetManager
    private let offlineStore: OfflineLibraryStore
    private let deviceId: String
    private let deviceName: String

    private var playRequestGeneration: Int = 0
    private var recordedPlayTrackId: Int?
    private var searchDebounceTask: Task<Void, Never>?
    private var processingPollTask: Task<Void, Never>?
    private var sleepTimerTask: Task<Void, Never>?
    private var artworkImageCache: [String: Data] = [:]
    #if canImport(UIKit)
    private var currentTrackArtwork: MPMediaItemArtwork?
    #endif

    public init(
        apiClient: MusicAPIClient,
        offlineAssets: HLSOfflineAssetManager = HLSOfflineAssetManager(),
        offlineStore: OfflineLibraryStore = OfflineLibraryStore(),
        deviceId: String = UUID().uuidString,
        deviceName: String = "iPhone"
    ) {
        self.apiClient = apiClient
        self.offlineAssets = offlineAssets
        self.offlineStore = offlineStore
        self.deviceId = deviceId
        self.deviceName = deviceName

        // Resolve Keychain session synchronously on frame 0 so already signed-in users
        // land directly on the library shell with zero login-screen flash.
        if KeychainTokenVault.hasStoredSessionSync() {
            self.isAuthenticated = true
            self.authState = .authenticated
            if let data = UserDefaults.standard.data(forKey: "pm_cached_user_profile"),
               let cached = try? JSONDecoder().decode(UserProfile.self, from: data)
            {
                self.currentUser = cached
            }
        } else {
            self.isAuthenticated = false
            self.authState = .checking
        }

        // Pre-fill saved login credentials from Apple Keychain if the user enabled Remember Login
        if self.rememberCredentials,
           let savedCreds = KeychainTokenVault.loadRememberedCredentials()
        {
            self.authEmailOrUser = savedCreds.emailOrUsername
            self.authPassword = savedCreds.password
        }

        bindOfflineDownloadCallbacks()
        configureAppleAudioSession()
        configureRemoteTransportCommands()
        observePlayerProgress()
        observePlaybackLifecycleNotifications()
    }

    public func selectTheme(_ themeId: String) {
        selectedThemeId = themeId
        UserDefaults.standard.set(themeId, forKey: "pm_app_theme")
    }

    // MARK: - Haptic Feedback

    public func triggerHaptic(_ style: Int = 0) {
        #if canImport(UIKit) && os(iOS)
        let generator: UIImpactFeedbackGenerator
        switch style {
        case 1:
            generator = UIImpactFeedbackGenerator(style: .medium)
        default:
            generator = UIImpactFeedbackGenerator(style: .light)
        }
        generator.impactOccurred()
        #endif
    }

    // MARK: - Playback Lifecycle

    public func play(track: TrackSummary, in newQueue: [TrackSummary]? = nil) async {
        guard track.status == "ready" || offlineAssets.isDownloaded(trackId: track.id) else {
            statusBanner = "Bài hát \"\(track.title)\" đang được xử lý, vui lòng đợi vài giây."
            scheduleProcessingPollIfNeeded()
            return
        }

        playRequestGeneration += 1
        let myGen = playRequestGeneration

        if let newQueue {
            queue = newQueue
        } else if !queue.contains(where: { $0.id == track.id }) {
            queue.append(track)
        }

        currentTrack = track
        durationMs = track.durationMs ?? 0
        positionMs = 0
        activeLyricLines = []
        activeLyricIndex = nil
        #if canImport(UIKit)
        currentTrackArtwork = nil
        #endif
        recordedPlayTrackId = nil

        let playerItem: AVPlayerItem
        let playingOffline: Bool
        if let offlineAsset = offlineAssets.localOfflineAsset(forTrackId: track.id) {
            playerItem = AVPlayerItem(asset: offlineAsset)
            playingOffline = true
            isLosslessActive = true
            activeQuality = ActiveAudioQualityInfo(
                badge: "Ngoại tuyến",
                detail: "Bản tải về chất lượng cao",
                isLossless: true,
                isOffline: true
            )
        } else {
            do {
                let descriptor = try await apiClient.getTrackStream(trackId: track.id)
                guard myGen == playRequestGeneration else { return }
                guard let url = URL(string: descriptor.hlsMasterUrl) else { return }
                let asset = AVURLAsset(url: url)
                playerItem = AVPlayerItem(asset: asset)
                playerItem.preferredPeakBitRate = preferredQuality.peakBitRate
                playingOffline = false
                let hasLossless = descriptor.losslessDirectUrl != nil
                isLosslessActive = hasLossless && (preferredQuality == .auto || preferredQuality == .lossless)
                activeQuality = Self.initialQualityBadge(
                    hasLossless: hasLossless,
                    preferred: preferredQuality
                )
                applyLoudnessNormalization(lufs: descriptor.loudnessLufs)
            } catch {
                guard myGen == playRequestGeneration else { return }
                statusBanner = "Không thể phát bài hát này lúc này."
                return
            }
        }
        _ = playingOffline

        guard myGen == playRequestGeneration else { return }

        activateAudioSession()
        player.automaticallyWaitsToMinimizeStalling = true
        player.removeAllItems()
        player.insert(playerItem, after: nil)
        player.play()
        isPlaying = true
        triggerHaptic(0)
        updateNowPlayingMetadata()

        Task { await loadLockScreenArtwork(for: track, generation: myGen) }
        await loadLyrics(for: track.id)
        await pushCrossDeviceSession()
    }

    public func togglePlayPause() {
        if isPlaying {
            player.pause()
            isPlaying = false
        } else {
            activateAudioSession()
            player.play()
            isPlaying = true
        }
        triggerHaptic(0)
        updateNowPlayingMetadata()
        Task { await pushCrossDeviceSession() }
    }

    public func seek(toMs targetMs: Int) {
        let clamped = max(0, targetMs)
        let cmTime = CMTime(value: CMTimeValue(clamped), timescale: 1000)
        player.seek(to: cmTime, toleranceBefore: .zero, toleranceAfter: .zero)
        positionMs = clamped
        activeLyricIndex = LRCParser.activeLineIndex(in: activeLyricLines, atMs: clamped)
        updateNowPlayingMetadata()
    }

    public func skipToNext(isManualSkip: Bool = true) async {
        guard let current = currentTrack, !queue.isEmpty else { return }

        // Report early skip (< 15s) to AI Curator so Homepage adapts immediately
        if isManualSkip && positionMs > 1_000 && positionMs < 15_000 {
            let skippedMs = positionMs
            Task {
                await self.recordPlayTelemetry(
                    for: current,
                    playedMs: skippedMs,
                    completed: false,
                    skippedEarly: true
                )
            }
        }

        if sleepTimerPreset == .endOfTrack {
            player.pause()
            isPlaying = false
            setSleepTimer(.off)
            statusBanner = "Đã dừng phát nhạc sau khi kết thúc bài hát."
            updateNowPlayingMetadata()
            return
        }

        if repeatMode == .one {
            await play(track: current)
            return
        }
        if shuffleEnabled, queue.count > 1 {
            let candidates = queue.filter { $0.id != current.id }
            if let next = candidates.randomElement() {
                await play(track: next)
            }
            return
        }
        guard let idx = queue.firstIndex(where: { $0.id == current.id }) else { return }
        if idx + 1 < queue.count {
            await play(track: queue[idx + 1])
        } else if repeatMode == .all, let first = queue.first {
            await play(track: first)
        }
    }

    public func skipToPrevious() async {
        if positionMs > 3_500 {
            seek(toMs: 0)
            return
        }
        guard let current = currentTrack,
              let idx = queue.firstIndex(where: { $0.id == current.id }),
              idx > 0
        else {
            seek(toMs: 0)
            return
        }
        await play(track: queue[idx - 1])
    }

    // MARK: - Audio Quality Selection & Realtime AVPlayer AccessLog Inspection

    public func setPreferredQuality(_ quality: PreferredAudioQuality) {
        preferredQuality = quality
        UserDefaults.standard.set(quality.rawValue, forKey: "pm_preferred_quality")
        player.currentItem?.preferredPeakBitRate = quality.peakBitRate
        if let active = activeQuality, !active.isOffline {
            activeQuality = Self.initialQualityBadge(hasLossless: isLosslessActive, preferred: quality)
        }
        triggerHaptic(0)
        statusBanner = "Chất lượng phát: \(quality.displayTitle)"
    }

    private static func initialQualityBadge(
        hasLossless: Bool,
        preferred: PreferredAudioQuality
    ) -> ActiveAudioQualityInfo {
        switch preferred {
        case .dataSaver64:
            return ActiveAudioQualityInfo(badge: "AAC 64k", detail: "AAC · 64 kbps · Tiết kiệm 4G", isLossless: false, isOffline: false)
        case .balanced160:
            return ActiveAudioQualityInfo(badge: "Opus 160k", detail: "Opus · 160 kbps · 48 kHz", isLossless: false, isOffline: false)
        case .high256:
            return ActiveAudioQualityInfo(badge: "AAC 256k", detail: "AAC · 256 kbps · 44.1 kHz", isLossless: false, isOffline: false)
        case .auto, .lossless:
            if hasLossless {
                return ActiveAudioQualityInfo(badge: "ALAC Lossless", detail: "ALAC · Lossless", isLossless: true, isOffline: false)
            }
            return ActiveAudioQualityInfo(badge: "AAC 256k", detail: "AAC · 256 kbps · 44.1 kHz", isLossless: false, isOffline: false)
        }
    }

    private func refreshQualityFromAccessLog() {
        guard let item = player.currentItem,
              let event = item.accessLog()?.events.last
        else { return }
        let uri = (event.uri ?? "").lowercased()
        let bitrate = event.indicatedBitrate > 0 ? event.indicatedBitrate : event.observedBitrate
        let kbps = bitrate > 0 ? Int(round(bitrate / 1000.0)) : 0
        let isOffline = activeQuality?.isOffline ?? false

        if uri.contains("alac_lossless") || kbps >= 500 {
            let detail = kbps > 0 ? "ALAC · ~\(kbps) kbps" : "ALAC · Lossless"
            isLosslessActive = true
            activeQuality = ActiveAudioQualityInfo(
                badge: isOffline ? "ALAC · Ngoại tuyến" : "ALAC Lossless",
                detail: detail,
                isLossless: true,
                isOffline: isOffline
            )
        } else if uri.contains("opus_160") {
            isLosslessActive = false
            activeQuality = ActiveAudioQualityInfo(
                badge: isOffline ? "Opus 160k · Ngoại tuyến" : "Opus 160k",
                detail: "Opus · 160 kbps · 48 kHz",
                isLossless: false,
                isOffline: isOffline
            )
        } else if uri.contains("aac_64") || (kbps > 0 && kbps <= 96) {
            isLosslessActive = false
            activeQuality = ActiveAudioQualityInfo(
                badge: isOffline ? "AAC 64k · Ngoại tuyến" : "AAC 64k",
                detail: "AAC · 64 kbps · Tiết kiệm 4G",
                isLossless: false,
                isOffline: isOffline
            )
        } else if uri.contains("aac_256") || kbps >= 180 {
            isLosslessActive = false
            activeQuality = ActiveAudioQualityInfo(
                badge: isOffline ? "AAC 256k · Ngoại tuyến" : "AAC 256k",
                detail: "AAC · 256 kbps · 44.1 kHz",
                isLossless: false,
                isOffline: isOffline
            )
        }
    }

    // MARK: - Sleep Timer

    public func setSleepTimer(_ preset: SleepTimerPreset) {
        sleepTimerTask?.cancel()
        sleepTimerTask = nil
        sleepTimerPreset = preset

        switch preset {
        case .off:
            sleepTimerRemainingSec = 0
        case .endOfTrack:
            sleepTimerRemainingSec = 0
            statusBanner = "Hẹn giờ tắt: sẽ dừng sau khi hết bài hiện tại."
        default:
            sleepTimerRemainingSec = preset.rawValue * 60
            statusBanner = "Hẹn giờ tắt nhạc sau \(preset.displayTitle)."
            sleepTimerTask = Task { @MainActor [weak self] in
                while let self, self.sleepTimerRemainingSec > 0, !Task.isCancelled {
                    try? await Task.sleep(for: .seconds(1))
                    if Task.isCancelled { return }
                    self.sleepTimerRemainingSec = max(0, self.sleepTimerRemainingSec - 1)
                }
                guard let self, !Task.isCancelled, self.sleepTimerPreset != .off else { return }
                self.player.pause()
                self.isPlaying = false
                self.sleepTimerPreset = .off
                self.sleepTimerRemainingSec = 0
                self.statusBanner = "Đã dừng phát nhạc theo hẹn giờ."
                self.updateNowPlayingMetadata()
            }
        }
    }

    // MARK: - Auth, Playlists, Library & Offline Downloads

    public func bootstrapSessionAndData() async {
        if serverUrlInput.isEmpty {
            serverUrlInput = await apiClient.baseURL.absoluteString
        }
        await offlineStore.bootstrapFromDisk()
        let cachedTracks = await offlineStore.searchCachedTracks(query: "")
        if libraryTracks.isEmpty && !cachedTracks.isEmpty {
            libraryTracks = cachedTracks
        }
        refreshDownloadedIds()

        guard await apiClient.hasSavedSession() else {
            isAuthenticated = false
            authState = .unauthenticated
            return
        }

        // Optimistically enter the app immediately while validating session in the background
        isAuthenticated = true
        authState = .authenticated

        do {
            let me = try await apiClient.getCurrentUser()
            currentUser = me
            cacheUserProfile(me)
            await refreshAllTabs()
            _ = await offlineStore.flushOutbox(using: apiClient)
        } catch MusicAPIError.unauthorized {
            await apiClient.logout()
            clearCachedUserProfile()
            currentUser = nil
            isAuthenticated = false
            authState = .unauthenticated
            statusBanner = "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."
        } catch {
            // Transient network/server issue: keep user signed in and let them play cached/offline tracks
            if !cachedTracks.isEmpty {
                statusBanner = "Đang ở chế độ ngoại tuyến — hiển thị thư viện đã lưu."
            }
        }
    }

    public func setRememberCredentials(_ enabled: Bool) {
        rememberCredentials = enabled
        UserDefaults.standard.set(enabled, forKey: "pm_remember_credentials")
        if !enabled {
            KeychainTokenVault.clearRememberedCredentials()
        }
    }

    public func submitAuth() async {
        let cleanedUrl = serverUrlInput.trimmingCharacters(in: .whitespacesAndNewlines)
        if !cleanedUrl.isEmpty, let parsedUrl = URL(string: cleanedUrl) {
            await apiClient.setBaseURL(parsedUrl)
            SonaraSharedDefaults.saveServerURL(cleanedUrl)
        }
        let cleanedEmail = authEmailOrUser.trimmingCharacters(in: .whitespacesAndNewlines)
        let enteredPassword = authPassword
        do {
            let session = try await apiClient.login(
                emailOrUsername: cleanedEmail,
                password: enteredPassword,
                deviceName: deviceName
            )
            currentUser = session.user
            cacheUserProfile(session.user)
            UserDefaults.standard.set(rememberCredentials, forKey: "pm_remember_credentials")
            if rememberCredentials {
                KeychainTokenVault.saveRememberedCredentials(
                    emailOrUsername: cleanedEmail,
                    password: enteredPassword
                )
            } else {
                KeychainTokenVault.clearRememberedCredentials()
                authPassword = ""
            }
            isAuthenticated = true
            authState = .authenticated
            statusBanner = nil
            await refreshAllTabs()
        } catch {
            statusBanner = error.localizedDescription
        }
    }

    public func changePassword() async {
        passwordFeedback = nil
        passwordFeedbackIsError = false

        guard !currentPasswordInput.isEmpty else {
            passwordFeedback = "Vui lòng nhập mật khẩu hiện tại."
            passwordFeedbackIsError = true
            return
        }
        guard newPasswordInput.count >= 8 else {
            passwordFeedback = "Mật khẩu mới cần tối thiểu 8 ký tự."
            passwordFeedbackIsError = true
            return
        }
        guard newPasswordInput == confirmPasswordInput else {
            passwordFeedback = "Mật khẩu xác nhận không khớp."
            passwordFeedbackIsError = true
            return
        }
        guard newPasswordInput != currentPasswordInput else {
            passwordFeedback = "Mật khẩu mới phải khác mật khẩu hiện tại."
            passwordFeedbackIsError = true
            return
        }

        isUpdatingPassword = true
        defer { isUpdatingPassword = false }

        do {
            let updatedPassword = newPasswordInput
            let session = try await apiClient.changePassword(
                currentPassword: currentPasswordInput,
                newPassword: updatedPassword
            )
            currentUser = session.user
            cacheUserProfile(session.user)
            if rememberCredentials {
                KeychainTokenVault.saveRememberedCredentials(
                    emailOrUsername: session.user.email,
                    password: updatedPassword
                )
                authEmailOrUser = session.user.email
                authPassword = updatedPassword
            }
            currentPasswordInput = ""
            newPasswordInput = ""
            confirmPasswordInput = ""
            passwordFeedback = "Đã cập nhật mật khẩu mới thành công."
            passwordFeedbackIsError = false
            statusBanner = "Đã cập nhật mật khẩu mới."
        } catch {
            passwordFeedback = error.localizedDescription
            passwordFeedbackIsError = true
        }
    }

    public func updateServerEndpoint() async {
        let cleaned = serverUrlInput.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleaned.isEmpty, let parsed = URL(string: cleaned) else {
            statusBanner = "Địa chỉ máy chủ không hợp lệ."
            return
        }
        await apiClient.setBaseURL(parsed)
        SonaraSharedDefaults.saveServerURL(cleaned)
        statusBanner = "Đã cập nhật địa chỉ máy chủ."
        await refreshAllTabs()
    }

    public func signOut() async {
        processingPollTask?.cancel()
        sleepTimerTask?.cancel()
        await apiClient.logout()
        clearCachedUserProfile()
        isAuthenticated = false
        authState = .unauthenticated
        offlineBypassEnabled = false
        currentUser = nil
        if rememberCredentials, let savedCreds = KeychainTokenVault.loadRememberedCredentials() {
            authEmailOrUser = savedCreds.emailOrUsername
            authPassword = savedCreds.password
        } else {
            authPassword = ""
        }
    }

    private func cacheUserProfile(_ profile: UserProfile) {
        if let data = try? JSONEncoder().encode(profile) {
            UserDefaults.standard.set(data, forKey: "pm_cached_user_profile")
        }
    }

    private func clearCachedUserProfile() {
        UserDefaults.standard.removeObject(forKey: "pm_cached_user_profile")
    }

    public func scheduleSearchRefresh() {
        searchDebounceTask?.cancel()
        searchDebounceTask = Task { @MainActor [weak self] in
            try? await Task.sleep(for: .milliseconds(300))
            guard let self, !Task.isCancelled else { return }
            await self.refreshLibraryTracksOnly()
        }
    }

    public func refreshLibraryTracksOnly() async {
        let trimmedQuery = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        if let res = try? await apiClient.listTracks(
            query: trimmedQuery.isEmpty ? nil : trimmedQuery,
            page: 1,
            limit: 50
        ) {
            currentPage = res.page
            totalTrackCount = res.total
            libraryTracks = res.items
            if trimmedQuery.isEmpty {
                await offlineStore.replaceTracks(res.items)
            } else {
                await offlineStore.upsertTracks(res.items)
            }
        } else {
            libraryTracks = await offlineStore.searchCachedTracks(query: trimmedQuery)
            totalTrackCount = libraryTracks.count
        }
        refreshDownloadedIds()
        scheduleProcessingPollIfNeeded()
    }

    public func loadMoreTracks() async {
        guard !isLoadingMore, hasMoreTracks else { return }
        isLoadingMore = true
        defer { isLoadingMore = false }

        let nextPage = currentPage + 1
        let trimmedQuery = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        if let res = try? await apiClient.listTracks(
            query: trimmedQuery.isEmpty ? nil : trimmedQuery,
            page: nextPage,
            limit: 50
        ) {
            currentPage = res.page
            totalTrackCount = res.total
            let existingIds = Set(libraryTracks.map(\.id))
            let appended = res.items.filter { !existingIds.contains($0.id) }
            libraryTracks.append(contentsOf: appended)
            await offlineStore.upsertTracks(appended)
            refreshDownloadedIds()
        }
    }

    public func refreshAllTabs() async {
        await refreshLibraryTracksOnly()
        if isAuthenticated {
            async let pls = try? apiClient.listPlaylists()
            async let st = try? apiClient.getListeningStats()
            async let home = try? apiClient.fetchAiHome()
            async let provs = try? apiClient.fetchAiProviders()
            playlists = (await pls) ?? playlists
            listeningStats = await st
            if let fetchedHome = await home {
                aiHome = fetchedHome
            }
            if let fetchedProvs = await provs {
                aiProviders = fetchedProvs
            }
            await refreshRemoteHandoffSession()
        }
    }

    // MARK: - AI Personal Music Assistant Actions

    public func openAiAssistantSheet(initialTab: Int = 0) {
        aiAssistantTab = initialTab
        isAiAssistantSheetPresented = true
        Task { await refreshAiAssistantData() }
    }

    public func refreshAiAssistantData() async {
        guard isAuthenticated else { return }
        async let home = try? apiClient.fetchAiHome()
        async let overview = try? apiClient.fetchAiOverview()
        async let seeds = try? apiClient.fetchAiDiscoverySeeds()
        async let items = try? apiClient.fetchAiDiscoveryItems(status: "pending")
        async let provs = try? apiClient.fetchAiProviders()

        if let h = await home { aiHome = h }
        if let o = await overview { aiOverview = o }
        if let s = await seeds { aiDiscoverySeeds = s }
        if let d = await items { aiDiscoveryItems = d }
        if let p = await provs { aiProviders = p }
    }

    public func runAiDailyCurator() async {
        guard !isRunningAiJob else { return }
        isRunningAiJob = true
        defer { isRunningAiJob = false }
        do {
            let digest = try await apiClient.runAiDailyCurator()
            statusBanner = "Daily Curator: \(digest.headline)"
            await refreshAllTabs()
            await refreshAiAssistantData()
        } catch {
            statusBanner = "Không thể chạy Daily Curator: \(error.localizedDescription)"
        }
    }

    public func runAiCollectionComplete() async {
        guard !isRunningAiJob else { return }
        isRunningAiJob = true
        defer { isRunningAiJob = false }
        do {
            let res = try await apiClient.runAiCollectionComplete()
            statusBanner = "Hoàn thiện kho nhạc \(res.completeness.completenessScore)% (+\(res.artworkAdded) ảnh, +\(res.lyricsAdded) lời)"
            await refreshAllTabs()
            await refreshAiAssistantData()
        } catch {
            statusBanner = "Hoàn thiện bộ sưu tập thất bại: \(error.localizedDescription)"
        }
    }

    public func sendAiTrackFeedback(track: TrackSummary, feedback: String) async {
        do {
            _ = try await apiClient.sendAiTrackFeedback(trackId: track.id, feedback: feedback)
            triggerHaptic(0)
            switch feedback {
            case "pin":
                statusBanner = "Đã ghim \"\(track.title)\" lên Trang chủ."
            case "unpin":
                statusBanner = "Đã bỏ ghim \"\(track.title)\"."
            default:
                statusBanner = "AI sẽ giảm hiển thị \"\(track.title)\" trên Trang chủ trong 14 ngày."
            }
            await refreshAiAssistantData()
        } catch {
            statusBanner = "Không thể gửi phản hồi AI."
        }
    }

    public func runAiTrackReview(track: TrackSummary) async {
        do {
            let review = try await apiClient.runAiTrackReview(trackId: track.id)
            statusBanner = "AI đánh giá \"\(track.title)\": Ưu tiên \(Int(round(review.priorityScore))) · \(review.moods.joined(separator: ", "))"
            await refreshAiAssistantData()
        } catch {
            statusBanner = "Không thể phân tích AI cho bài này."
        }
    }

    public func resolveAiAction(_ action: AiActionItem, apply: Bool) async {
        do {
            if apply {
                _ = try await apiClient.applyAiAction(actionId: action.id)
                statusBanner = "Đã áp dụng đề xuất AI."
            } else {
                _ = try await apiClient.dismissAiAction(actionId: action.id)
                statusBanner = "Đã bỏ qua đề xuất."
            }
            await refreshAllTabs()
            await refreshAiAssistantData()
        } catch {
            statusBanner = "Không thể xử lý đề xuất AI."
        }
    }

    public func resolveAiActionsBatch(mode: String) async {
        do {
            let res = try await apiClient.resolveAiActionsBatch(mode: mode)
            if mode == "apply_safe" {
                statusBanner = "Đã làm sạch tên \(res.appliedIds.count) bài hát."
            } else {
                statusBanner = "Đã bỏ qua \(res.dismissedIds.count) đề xuất."
            }
            showAllPendingAiActions = false
            await refreshAllTabs()
            await refreshAiAssistantData()
        } catch {
            statusBanner = "Không thể xử lý hàng loạt đề xuất."
        }
    }

    public func runAiDiscovery(seedType: String? = nil, seedValue: String? = nil) async {
        let chosenType = seedType ?? discoverySeedType
        let chosenValue = (seedValue ?? discoverySeedInput).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !chosenValue.isEmpty else {
            statusBanner = "Hãy nhập tên Ca sĩ / Nhạc sĩ / Mood để AI tìm bài còn thiếu."
            return
        }
        discoverySeedType = chosenType
        discoverySeedInput = chosenValue
        discoveryCandidateChoices = [:]
        aiDiscoveryItems = []
        isRunningAiJob = true
        defer { isRunningAiJob = false }
        do {
            let created = try await apiClient.runAiDiscovery(
                seedType: chosenType,
                seedValue: chosenValue,
                platform: discoveryPlatform,
                limit: 6
            )
            aiDiscoveryItems = created
            statusBanner = created.isEmpty
                ? "Không còn bài thiếu mới cho \"\(chosenValue)\"."
                : "Tìm thấy \(created.count) bài mới cho \"\(chosenValue)\" chờ bạn duyệt tải!"
        } catch {
            statusBanner = "Khám phá AI thất bại: \(error.localizedDescription)"
        }
    }

    public func approveAiDiscoveryItem(_ item: AiDiscoveryItem) async {
        let idx = discoveryCandidateChoices[item.id] ?? item.selectedCandidateIdx
        do {
            _ = try await apiClient.approveAiDiscoveryItem(itemId: item.id, candidateIndex: idx)
            triggerHaptic(1)
            statusBanner = "Đã duyệt tải \"\(item.artistName) - \(item.title)\" vào Sonara!"
            aiDiscoveryItems.removeAll { $0.id == item.id }
            await refreshAllTabs()
        } catch {
            statusBanner = "Không thể duyệt tải bài này: \(error.localizedDescription)"
        }
    }

    public func dismissAiDiscoveryItem(_ item: AiDiscoveryItem) async {
        _ = try? await apiClient.dismissAiDiscoveryItem(itemId: item.id)
        aiDiscoveryItems.removeAll { $0.id == item.id }
    }

    private func scheduleProcessingPollIfNeeded() {
        let hasPending = libraryTracks.contains { $0.status == "queued" || $0.status == "processing" }
        if !hasPending {
            processingPollTask?.cancel()
            processingPollTask = nil
            return
        }
        if processingPollTask != nil { return }

        processingPollTask = Task { @MainActor [weak self] in
            for _ in 0 ..< 30 {
                try? await Task.sleep(for: .seconds(4))
                guard let self, !Task.isCancelled else { return }
                await self.refreshLibraryTracksOnly()
                let stillPending = self.libraryTracks.contains {
                    $0.status == "queued" || $0.status == "processing"
                }
                if !stillPending { break }
            }
            self?.processingPollTask = nil
        }
    }

    public func loadPlaylistDetail(_ playlistId: Int) async {
        selectedPlaylistDetail = try? await apiClient.getPlaylistDetail(playlistId: playlistId)
    }

    public func addTrack(_ track: TrackSummary, to playlist: PlaylistSummary) async {
        if let updated = try? await apiClient.addTrackToPlaylist(playlistId: playlist.id, trackId: track.id) {
            if selectedPlaylistDetail?.playlist.id == playlist.id {
                selectedPlaylistDetail = updated
            }
            statusBanner = "Đã thêm vào playlist \"\(playlist.title)\""
            playlists = (try? await apiClient.listPlaylists()) ?? playlists
        }
    }

    public func removeTrack(_ track: TrackSummary, fromPlaylist playlistId: Int) async {
        do {
            try await apiClient.removeTrackFromPlaylist(playlistId: playlistId, trackId: track.id)
            if let detail = selectedPlaylistDetail, detail.playlist.id == playlistId {
                let updatedTracks = detail.tracks.filter { $0.id != track.id }
                selectedPlaylistDetail = PlaylistDetail(playlist: detail.playlist, tracks: updatedTracks)
            }
            playlists = (try? await apiClient.listPlaylists()) ?? playlists
            statusBanner = "Đã gỡ \"\(track.title)\" khỏi playlist."
        } catch {
            statusBanner = "Không thể gỡ bài hát khỏi playlist."
        }
    }

    public func deletePlaylist(_ playlist: PlaylistSummary) async {
        do {
            try await apiClient.deletePlaylist(playlistId: playlist.id)
            playlists.removeAll { $0.id == playlist.id }
            if selectedPlaylistDetail?.playlist.id == playlist.id {
                selectedPlaylistDetail = nil
            }
            statusBanner = "Đã xoá playlist \"\(playlist.title)\""
        } catch {
            statusBanner = "Không thể xoá playlist: \(error.localizedDescription)"
        }
    }

    public func toggleFavorite(for track: TrackSummary) async {
        let nextFav = !track.isFavorite
        triggerHaptic(0)
        applyFavoriteState(trackId: track.id, isFavorite: nextFav)

        do {
            try await apiClient.setFavorite(trackId: track.id, isFavorite: nextFav)
            listeningStats = try? await apiClient.getListeningStats()
        } catch {
            // Rollback optimistic update on failure
            applyFavoriteState(trackId: track.id, isFavorite: !nextFav)
            statusBanner = "Không thể cập nhật trạng thái yêu thích."
        }
    }

    private func applyFavoriteState(trackId: Int, isFavorite: Bool) {
        if var active = currentTrack, active.id == trackId {
            active.isFavorite = isFavorite
            currentTrack = active
        }
        if let idx = libraryTracks.firstIndex(where: { $0.id == trackId }) {
            libraryTracks[idx].isFavorite = isFavorite
        }
        if let idx = queue.firstIndex(where: { $0.id == trackId }) {
            queue[idx].isFavorite = isFavorite
        }
        if let detail = selectedPlaylistDetail {
            var updatedTracks = detail.tracks
            if let idx = updatedTracks.firstIndex(where: { $0.id == trackId }) {
                updatedTracks[idx].isFavorite = isFavorite
                selectedPlaylistDetail = PlaylistDetail(playlist: detail.playlist, tracks: updatedTracks)
            }
        }
    }

    public func playSimilarRadio(for track: TrackSummary) async {
        do {
            let similar = try await apiClient.getTrackRadio(trackId: track.id, limit: 20)
            let radioQueue = [track] + similar.filter { $0.id != track.id && $0.status == "ready" }
            await play(track: track, in: radioQueue)
            statusBanner = "Đang phát nhạc tương tự \"\(track.title)\" (\(radioQueue.count) bài)."
        } catch {
            statusBanner = "Chưa có gợi ý nhạc tương tự cho bài hát này."
        }
    }

    public func beginRenameTrack(_ track: TrackSummary) {
        pendingRenameTrack = track
        renameTrackTitleInput = track.title
    }

    public func confirmRenameTrack() async {
        guard let target = pendingRenameTrack else { return }
        let trimmed = renameTrackTitleInput.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        pendingRenameTrack = nil

        do {
            let updated = try await apiClient.updateTrack(trackId: target.id, title: trimmed)
            if currentTrack?.id == updated.id {
                currentTrack = updated
                updateNowPlayingMetadata()
            }
            if let idx = libraryTracks.firstIndex(where: { $0.id == updated.id }) {
                libraryTracks[idx] = updated
            }
            if let idx = queue.firstIndex(where: { $0.id == updated.id }) {
                queue[idx] = updated
            }
            if let detail = selectedPlaylistDetail {
                let updatedTracks = detail.tracks.map { $0.id == updated.id ? updated : $0 }
                selectedPlaylistDetail = PlaylistDetail(playlist: detail.playlist, tracks: updatedTracks)
            }
            await offlineStore.upsertTracks([updated])
            statusBanner = "Đã đổi tên thành \"\(updated.title)\"."
        } catch {
            statusBanner = "Không thể đổi tên bài hát: \(error.localizedDescription)"
        }
    }

    public func deleteTrack(_ track: TrackSummary) async {
        do {
            try await apiClient.deleteTrack(trackId: track.id)
            if offlineAssets.isDownloaded(trackId: track.id) || offlineAssets.isDownloading(trackId: track.id) {
                offlineAssets.removeOfflineDownload(trackId: track.id)
            }
            downloadedTrackIds.remove(track.id)
            downloadingProgress.removeValue(forKey: track.id)
            await offlineStore.removeTrack(trackId: track.id)

            queue.removeAll { $0.id == track.id }
            libraryTracks.removeAll { $0.id == track.id }
            totalTrackCount = max(0, totalTrackCount - 1)

            if currentTrack?.id == track.id {
                player.pause()
                player.removeAllItems()
                currentTrack = nil
                isPlaying = false
                positionMs = 0
                durationMs = 0
                activeLyricLines = []
                activeLyricIndex = nil
                isPlayerSheetPresented = false
                MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
            }

            if let detail = selectedPlaylistDetail {
                let updatedTracks = detail.tracks.filter { $0.id != track.id }
                selectedPlaylistDetail = PlaylistDetail(playlist: detail.playlist, tracks: updatedTracks)
            }

            statusBanner = "Đã xoá bài hát \"\(track.title)\""
            await refreshAllTabs()
        } catch {
            statusBanner = "Không thể xoá bài hát: \(error.localizedDescription)"
        }
    }

    public func toggleOfflineDownload(for track: TrackSummary) async {
        if offlineAssets.isDownloading(trackId: track.id) {
            offlineAssets.cancelDownload(trackId: track.id)
            downloadingProgress.removeValue(forKey: track.id)
            statusBanner = "Đã huỷ tải ngoại tuyến \"\(track.title)\"."
            return
        }
        if offlineAssets.isDownloaded(trackId: track.id) {
            offlineAssets.removeOfflineDownload(trackId: track.id)
            downloadedTrackIds.remove(track.id)
            statusBanner = "Đã xoá bản tải về của \"\(track.title)\"."
            return
        }
        guard let descriptor = try? await apiClient.getTrackStream(trackId: track.id),
              let url = URL(string: descriptor.hlsMasterUrl)
        else {
            statusBanner = "Không thể bắt đầu tải ngoại tuyến lúc này."
            return
        }
        downloadingProgress[track.id] = 0.02
        offlineAssets.downloadHLSStream(
            trackId: track.id,
            title: track.title,
            hlsMasterURL: url,
            preferLosslessALAC: true
        )
        statusBanner = "Đang tải ngoại tuyến \"\(track.title)\"..."
    }

    public func uploadLocalAudioFile(from fileURL: URL) async {
        let accessed = fileURL.startAccessingSecurityScopedResource()
        defer {
            if accessed { fileURL.stopAccessingSecurityScopedResource() }
        }
        isUploadingFile = true
        defer { isUploadingFile = false }

        do {
            let data = try Data(contentsOf: fileURL)
            let fileName = fileURL.lastPathComponent
            let ext = fileURL.pathExtension.lowercased()
            let mimeType: String
            switch ext {
            case "flac": mimeType = "audio/flac"
            case "mp3": mimeType = "audio/mpeg"
            case "m4a", "mp4": mimeType = "audio/mp4"
            case "wav": mimeType = "audio/wav"
            case "ogg", "opus": mimeType = "audio/ogg"
            default: mimeType = "application/octet-stream"
            }

            statusBanner = "Đang tải lên \"\(fileName)\"..."
            _ = try await apiClient.uploadAudioFile(
                fileData: data,
                fileName: fileName,
                mimeType: mimeType
            )
            statusBanner = "Đã tải lên \"\(fileName)\". Hệ thống đang xử lý để phát nhạc."
            await refreshLibraryTracksOnly()
        } catch {
            statusBanner = "Không thể tải tệp lên: \(error.localizedDescription)"
        }
    }

    public func createPlaylistFromInput() async {
        let trimmed = newPlaylistTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        _ = try? await apiClient.createPlaylist(title: trimmed)
        newPlaylistTitle = ""
        statusBanner = "Đã tạo playlist \"\(trimmed)\""
        playlists = (try? await apiClient.listPlaylists()) ?? playlists
    }

    public func captureExternalLinkFromInput() async {
        let trimmed = externalLinkInput.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        if let _ = try? await apiClient.ingestExternalLink(url: trimmed) {
            externalLinkInput = ""
            statusBanner = "Đã thêm liên kết vào hàng đợi tải về thư viện."
            await refreshLibraryTracksOnly()
        } else {
            statusBanner = "Liên kết chưa hợp lệ hoặc chưa được hỗ trợ."
        }
    }

    private func bindOfflineDownloadCallbacks() {
        offlineAssets.onDownloadProgress = { [weak self] trackId, progress in
            self?.downloadingProgress[trackId] = progress
        }
        offlineAssets.onDownloadFinished = { [weak self] trackId in
            guard let self else { return }
            self.downloadingProgress.removeValue(forKey: trackId)
            self.downloadedTrackIds.insert(trackId)
            if let title = self.libraryTracks.first(where: { $0.id == trackId })?.title {
                self.statusBanner = "Đã tải xong ngoại tuyến: \"\(title)\"."
            }
        }
        offlineAssets.onDownloadFailed = { [weak self] trackId, message in
            guard let self else { return }
            self.downloadingProgress.removeValue(forKey: trackId)
            self.statusBanner = "Tải ngoại tuyến thất bại: \(message)"
        }
    }

    private func refreshDownloadedIds() {
        downloadedTrackIds = Set(
            libraryTracks.filter { offlineAssets.isDownloaded(trackId: $0.id) }.map(\.id)
        )
    }

    // MARK: - Listening History Telemetry (Online + Offline Outbox)

    private func recordPlayTelemetry(
        for track: TrackSummary,
        playedMs: Int,
        completed: Bool,
        skippedEarly: Bool = false
    ) async {
        let event = RecordPlayEventRequest(
            trackId: track.id,
            durationPlayedMs: skippedEarly ? max(1_000, playedMs) : max(10_000, playedMs),
            completed: completed,
            skippedEarly: skippedEarly,
            clientPlatform: .ios
        )
        do {
            try await apiClient.recordPlayEvent(event)
        } catch {
            await offlineStore.enqueuePlayEvent(event)
        }
    }

    // MARK: - Cross-Device Continue Listening (Web <-> iPhone)

    public func refreshRemoteHandoffSession() async {
        guard let session = try? await apiClient.fetchPlaybackSession() else { return }
        if session.activeDeviceId != deviceId, session.currentTrackId != nil {
            remoteHandoffBanner = session
        } else {
            remoteHandoffBanner = nil
        }
    }

    public func acceptHandoff(_ session: PlaybackSessionState, catalog: [TrackSummary]) async {
        guard let trackId = session.currentTrackId,
              let track = catalog.first(where: { $0.id == trackId })
        else { return }
        await play(track: track)
        seek(toMs: session.positionMs)
        remoteHandoffBanner = nil
    }

    // MARK: - Loudness Normalization Math (-14 LUFS)

    public nonisolated static func computeLinearGain(loudnessLufs: Double?, targetLufs: Double = -14.0) -> Float {
        guard let lufs = loudnessLufs, lufs.isFinite else { return 1.0 }
        let deltaDb = min(0.0, targetLufs - lufs)
        return Float(max(0.1, min(1.0, pow(10.0, deltaDb / 20.0))))
    }

    private func applyLoudnessNormalization(lufs: Double?) {
        player.volume = Self.computeLinearGain(loudnessLufs: lufs)
    }

    private func loadLyrics(for trackId: Int) async {
        if let cached = await offlineStore.loadCachedLyrics(trackId: trackId) {
            activeLyricLines = cached.lines.isEmpty
                ? LRCParser.parse(cached.lrcContent ?? "")
                : cached.lines
            return
        }
        if let remote = try? await apiClient.getTrackLyrics(trackId: trackId) {
            await offlineStore.cacheLyrics(remote)
            activeLyricLines = remote.lines.isEmpty
                ? LRCParser.parse(remote.lrcContent ?? "")
                : remote.lines
        }
    }

    private func loadLockScreenArtwork(for track: TrackSummary, generation: Int) async {
        #if canImport(UIKit)
        guard let rawUrl = track.artworkUrl, let url = URL(string: rawUrl) else { return }
        if let cached = artworkImageCache[rawUrl] {
            guard generation == playRequestGeneration else { return }
            currentTrackArtwork = buildSafeNowPlayingArtwork(from: cached)
            updateNowPlayingMetadata()
            return
        }
        do {
            let (data, response) = try await URLSession.shared.data(from: url)
            guard generation == playRequestGeneration,
                  let http = response as? HTTPURLResponse,
                  (200 ..< 300).contains(http.statusCode),
                  !data.isEmpty,
                  data.count <= 8_000_000
            else { return }
            guard let artwork = buildSafeNowPlayingArtwork(from: data) else { return }
            if artworkImageCache.count >= 24, let oldest = artworkImageCache.keys.first {
                artworkImageCache.removeValue(forKey: oldest)
            }
            artworkImageCache[rawUrl] = data
            currentTrackArtwork = artwork
            updateNowPlayingMetadata()
        } catch {
            // Optional Lock Screen artwork fetch; never disrupt playback
        }
        #endif
    }

    private func pushCrossDeviceSession() async {
        let req = UpdatePlaybackSessionRequest(
            currentTrackId: currentTrack?.id,
            positionMs: positionMs,
            isPlaying: isPlaying,
            repeatMode: repeatMode,
            shuffleEnabled: shuffleEnabled,
            queueTrackIds: queue.map(\.id),
            deviceId: deviceId,
            deviceName: deviceName,
            platform: .ios
        )
        _ = try? await apiClient.syncPlaybackSession(req)
    }

    // MARK: - Apple Media Session, Background Audio, AirPlay 2 & Lock Screen

    private func configureAppleAudioSession() {
        #if os(iOS)
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(
                .playback,
                mode: .default,
                policy: .longFormAudio,
                options: []
            )
            try session.setActive(true)
        } catch {
            try? session.setCategory(.playback, mode: .default)
            try? session.setActive(true)
        }
        #endif
    }

    private func activateAudioSession() {
        #if os(iOS)
        try? AVAudioSession.sharedInstance().setActive(true)
        #endif
    }

    private func observePlaybackLifecycleNotifications() {
        let nc = NotificationCenter.default

        nc.addObserver(
            forName: .AVPlayerItemNewAccessLogEntry,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor [weak self] in
                self?.refreshQualityFromAccessLog()
            }
        }

        nc.addObserver(
            forName: .AVPlayerItemDidPlayToEndTime,
            object: nil,
            queue: .main
        ) { [weak self] notification in
            guard let self else { return }
            let finishedItem = notification.object as? AVPlayerItem
            Task { @MainActor [weak self] in
                guard let self, finishedItem == nil || finishedItem === self.player.currentItem else { return }
                if let finishedTrack = self.currentTrack {
                    let played = max(self.durationMs, self.positionMs)
                    Task { await self.recordPlayTelemetry(for: finishedTrack, playedMs: played, completed: true) }
                }
                await self.advanceInBackgroundSafely()
            }
        }

        #if os(iOS)
        nc.addObserver(
            forName: AVAudioSession.interruptionNotification,
            object: nil,
            queue: .main
        ) { [weak self] notification in
            let typeRaw = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
            let optionsRaw = notification.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
            Task { @MainActor [weak self] in
                guard let self,
                      let typeRaw,
                      let type = AVAudioSession.InterruptionType(rawValue: typeRaw)
                else { return }
                switch type {
                case .began:
                    self.player.pause()
                    self.isPlaying = false
                    self.updateNowPlayingMetadata()
                case .ended:
                    let options = AVAudioSession.InterruptionOptions(rawValue: optionsRaw)
                    if options.contains(.shouldResume) {
                        self.activateAudioSession()
                        self.player.play()
                        self.isPlaying = true
                        self.updateNowPlayingMetadata()
                    }
                @unknown default:
                    break
                }
            }
        }

        nc.addObserver(
            forName: AVAudioSession.routeChangeNotification,
            object: nil,
            queue: .main
        ) { [weak self] notification in
            let reasonRaw = notification.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt
            Task { @MainActor [weak self] in
                guard let self,
                      let reasonRaw,
                      let reason = AVAudioSession.RouteChangeReason(rawValue: reasonRaw),
                      reason == .oldDeviceUnavailable
                else { return }
                self.player.pause()
                self.isPlaying = false
                self.updateNowPlayingMetadata()
            }
        }
        #endif
    }

    private func advanceInBackgroundSafely() async {
        #if canImport(UIKit) && os(iOS)
        var bgTaskId = UIBackgroundTaskIdentifier.invalid
        bgTaskId = UIApplication.shared.beginBackgroundTask(withName: "SonaraNextTrack") {
            if bgTaskId != .invalid {
                UIApplication.shared.endBackgroundTask(bgTaskId)
                bgTaskId = .invalid
            }
        }
        defer {
            if bgTaskId != .invalid {
                UIApplication.shared.endBackgroundTask(bgTaskId)
            }
        }
        #endif
        await skipToNext(isManualSkip: false)
    }

    private func configureRemoteTransportCommands() {
        #if canImport(UIKit) && os(iOS)
        UIApplication.shared.beginReceivingRemoteControlEvents()
        #endif

        let center = MPRemoteCommandCenter.shared()
        registerNonIsolatedCommand(center.playCommand) { [weak self] _ in
            Task { @MainActor in
                guard let self, !self.isPlaying else { return }
                self.togglePlayPause()
            }
            return .success
        }
        registerNonIsolatedCommand(center.pauseCommand) { [weak self] _ in
            Task { @MainActor in
                guard let self, self.isPlaying else { return }
                self.togglePlayPause()
            }
            return .success
        }
        registerNonIsolatedCommand(center.togglePlayPauseCommand) { [weak self] _ in
            Task { @MainActor in self?.togglePlayPause() }
            return .success
        }
        registerNonIsolatedCommand(center.nextTrackCommand) { [weak self] _ in
            Task { @MainActor in await self?.advanceInBackgroundSafely() }
            return .success
        }
        registerNonIsolatedCommand(center.previousTrackCommand) { [weak self] _ in
            Task { @MainActor in await self?.skipToPrevious() }
            return .success
        }
        registerNonIsolatedCommand(center.changePlaybackPositionCommand) { [weak self] event in
            guard let posEvent = event as? MPChangePlaybackPositionCommandEvent else {
                return .commandFailed
            }
            let ms = Int(posEvent.positionTime * 1000)
            Task { @MainActor in self?.seek(toMs: ms) }
            return .success
        }
    }

    private func observePlayerProgress() {
        let interval = CMTime(value: 1, timescale: 10)
        player.addPeriodicTimeObserver(forInterval: interval, queue: .main) { [weak self] time in
            guard let self else { return }
            let ms = max(0, Int(CMTimeGetSeconds(time) * 1000))
            Task { @MainActor in
                self.positionMs = ms
                if let itemDuration = self.player.currentItem?.duration,
                   itemDuration.isNumeric && !itemDuration.isIndefinite
                {
                    let totalMs = max(0, Int(CMTimeGetSeconds(itemDuration) * 1000))
                    if totalMs > 0 && abs(totalMs - self.durationMs) > 500 {
                        self.durationMs = totalMs
                        self.updateNowPlayingMetadata()
                    }
                }
                self.activeLyricIndex = LRCParser.activeLineIndex(in: self.activeLyricLines, atMs: ms)

                // Record play event once listener has heard >= 15 seconds of the track
                if ms >= 15_000,
                   let track = self.currentTrack,
                   self.recordedPlayTrackId != track.id
                {
                    self.recordedPlayTrackId = track.id
                    Task { await self.recordPlayTelemetry(for: track, playedMs: ms, completed: false) }
                }
            }
        }
    }

    private func updateNowPlayingMetadata() {
        guard let track = currentTrack else { return }
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: track.title,
            MPMediaItemPropertyArtist: track.artistSubtitle,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: Double(positionMs) / 1000.0,
            MPMediaItemPropertyPlaybackDuration: Double(durationMs) / 1000.0,
            MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? 1.0 : 0.0,
        ]
        if let albumTitle = track.album?.title {
            info[MPMediaItemPropertyAlbumTitle] = albumTitle
        }
        #if canImport(UIKit)
        if let artwork = currentTrackArtwork {
            info[MPMediaItemPropertyArtwork] = artwork
        }
        #endif
        let center = MPNowPlayingInfoCenter.default()
        center.nowPlayingInfo = info
        #if os(macOS)
        center.playbackState = isPlaying ? .playing : .paused
        #endif
    }
}
