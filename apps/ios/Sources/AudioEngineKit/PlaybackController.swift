import AVFoundation
import Foundation
import MediaPlayer
import MusicAPI
import Observation
import OfflineStoreKit
#if canImport(UIKit)
import UIKit
#endif

public enum AuthBootState: Sendable, Equatable {
    case checking
    case authenticated
    case unauthenticated
}

/// Pure Native iOS 18 Playback Engine (`@Observable` + `@MainActor`)
/// Integrates `AVQueuePlayer`, native offline HLS downloads, automatic loudness matching,
/// Lock Screen / Dynamic Island `MPNowPlayingInfoCenter`, and Cross-Device Continue Listening.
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
    public private(set) var remoteHandoffBanner: PlaybackSessionState?
    public var repeatMode: RepeatMode = .off
    public var shuffleEnabled: Bool = false
    public var isShowingLyrics: Bool = false
    public var isShowingQueue: Bool = false
    public var isPlayerSheetPresented: Bool = false
    public var libraryTracks: [TrackSummary] = []
    public var searchQuery: String = ""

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
    public var newPlaylistTitle: String = ""
    public var externalLinkInput: String = ""
    public var listeningStats: UserListeningStats?
    public var downloadedTrackIds: Set<Int> = []

    private let player = AVQueuePlayer()
    private let apiClient: MusicAPIClient
    private let offlineAssets: HLSOfflineAssetManager
    private let offlineStore: OfflineLibraryStore
    private let deviceId: String
    private let deviceName: String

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

        configureAppleAudioSession()
        configureRemoteTransportCommands()
        observePlayerProgress()
        observePlaybackLifecycleNotifications()
    }

    public func selectTheme(_ themeId: String) {
        selectedThemeId = themeId
        UserDefaults.standard.set(themeId, forKey: "pm_app_theme")
    }

    // MARK: - Playback Lifecycle

    public func play(track: TrackSummary, in newQueue: [TrackSummary]? = nil) async {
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

        let playerItem: AVPlayerItem
        if let offlineAsset = offlineAssets.localOfflineAsset(forTrackId: track.id) {
            playerItem = AVPlayerItem(asset: offlineAsset)
            isLosslessActive = true
        } else {
            do {
                let descriptor = try await apiClient.getTrackStream(trackId: track.id)
                guard let url = URL(string: descriptor.hlsMasterUrl) else { return }
                let asset = AVURLAsset(url: url)
                playerItem = AVPlayerItem(asset: asset)
                isLosslessActive = descriptor.losslessDirectUrl != nil
                applyLoudnessNormalization(lufs: descriptor.loudnessLufs)
            } catch {
                statusBanner = "Không thể phát bài hát này lúc này."
                return
            }
        }

        activateAudioSession()
        player.automaticallyWaitsToMinimizeStalling = true
        player.removeAllItems()
        player.insert(playerItem, after: nil)
        player.play()
        isPlaying = true
        updateNowPlayingMetadata()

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

    public func skipToNext() async {
        guard let current = currentTrack, !queue.isEmpty else { return }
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
            UserDefaults.standard.set(cleanedUrl, forKey: "pm_server_url")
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
        UserDefaults.standard.set(cleaned, forKey: "pm_server_url")
        statusBanner = "Đã cập nhật địa chỉ máy chủ."
        await refreshAllTabs()
    }

    public func signOut() async {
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

    public func refreshAllTabs() async {
        if let res = try? await apiClient.listTracks(query: searchQuery.isEmpty ? nil : searchQuery) {
            await offlineStore.upsertTracks(res.items)
            libraryTracks = res.items
        } else {
            libraryTracks = await offlineStore.searchCachedTracks(query: searchQuery)
        }
        if isAuthenticated {
            playlists = (try? await apiClient.listPlaylists()) ?? playlists
            listeningStats = try? await apiClient.getListeningStats()
            await refreshRemoteHandoffSession()
        }
        refreshDownloadedIds()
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

    public func toggleFavorite(for track: TrackSummary) async {
        try? await apiClient.setFavorite(trackId: track.id, isFavorite: !track.isFavorite)
        await refreshAllTabs()
    }

    public func deleteTrack(_ track: TrackSummary) async {
        do {
            try await apiClient.deleteTrack(trackId: track.id)
            if offlineAssets.isDownloaded(trackId: track.id) {
                offlineAssets.removeOfflineDownload(trackId: track.id)
            }
            downloadedTrackIds.remove(track.id)
            queue.removeAll { $0.id == track.id }
            libraryTracks.removeAll { $0.id == track.id }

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
        if offlineAssets.isDownloaded(trackId: track.id) {
            offlineAssets.removeOfflineDownload(trackId: track.id)
            downloadedTrackIds.remove(track.id)
            statusBanner = "Đã xoá bản tải về của \(track.title)"
            return
        }
        guard let descriptor = try? await apiClient.getTrackStream(trackId: track.id),
              let url = URL(string: descriptor.hlsMasterUrl)
        else { return }
        offlineAssets.downloadHLSStream(
            trackId: track.id,
            title: track.title,
            hlsMasterURL: url,
            preferLosslessALAC: true
        )
        downloadedTrackIds.insert(track.id)
        statusBanner = "Đang tải về để nghe ngoại tuyến: \(track.title)"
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
            await refreshAllTabs()
        } else {
            statusBanner = "Liên kết chưa hợp lệ hoặc chưa được hỗ trợ."
        }
    }

    private func refreshDownloadedIds() {
        downloadedTrackIds = Set(
            libraryTracks.filter { offlineAssets.isDownloaded(trackId: $0.id) }.map(\.id)
        )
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
            // `.playback` + `.longFormAudio` natively supports AirPlay 2, Bluetooth A2DP,
            // hardware silent-switch bypass, and Lock Screen background playback.
            // Passing `.allowAirPlay` / `.allowBluetoothA2DP` options is rejected with `.playback` (OSStatus 0x60).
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

        // 1. Auto-advance seamlessly even while iPhone screen is locked / app is in background
        nc.addObserver(
            forName: .AVPlayerItemDidPlayToEndTime,
            object: nil,
            queue: .main
        ) { [weak self] notification in
            guard let self else { return }
            let finishedItem = notification.object as? AVPlayerItem
            Task { @MainActor [weak self] in
                guard let self, finishedItem == nil || finishedItem === self.player.currentItem else { return }
                await self.advanceInBackgroundSafely()
            }
        }

        #if os(iOS)
        // 2. Phone call / Siri / Alarm audio session interruption handling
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

        // 3. Pause cleanly when AirPods / headphones disconnect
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
        await skipToNext()
    }

    private func configureRemoteTransportCommands() {
        #if canImport(UIKit) && os(iOS)
        UIApplication.shared.beginReceivingRemoteControlEvents()
        #endif

        let center = MPRemoteCommandCenter.shared()
        center.playCommand.isEnabled = true
        center.playCommand.addTarget { [weak self] _ in
            Task { @MainActor in
                guard let self, !self.isPlaying else { return }
                self.togglePlayPause()
            }
            return .success
        }
        center.pauseCommand.isEnabled = true
        center.pauseCommand.addTarget { [weak self] _ in
            Task { @MainActor in
                guard let self, self.isPlaying else { return }
                self.togglePlayPause()
            }
            return .success
        }
        center.togglePlayPauseCommand.isEnabled = true
        center.togglePlayPauseCommand.addTarget { [weak self] _ in
            Task { @MainActor in self?.togglePlayPause() }
            return .success
        }
        center.nextTrackCommand.isEnabled = true
        center.nextTrackCommand.addTarget { [weak self] _ in
            Task { @MainActor in await self?.advanceInBackgroundSafely() }
            return .success
        }
        center.previousTrackCommand.isEnabled = true
        center.previousTrackCommand.addTarget { [weak self] _ in
            Task { @MainActor in await self?.skipToPrevious() }
            return .success
        }
        center.changePlaybackPositionCommand.isEnabled = true
        center.changePlaybackPositionCommand.addTarget { [weak self] event in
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
        let center = MPNowPlayingInfoCenter.default()
        center.nowPlayingInfo = info
        #if os(macOS)
        center.playbackState = isPlaying ? .playing : .paused
        #endif
    }
}
