import AVFoundation
import Foundation
import MediaPlayer
import MusicAPI
import Observation
import OfflineStoreKit

/// Pure Native iOS 18 Playback Engine (`@Observable` + `@MainActor`)
/// Integrates `AVQueuePlayer`, offline `.movpkg` HLS resolution, EBU R128 LUFS loudness matching,
/// Lock Screen / Dynamic Island `MPNowPlayingInfoCenter`, and Cross-Device Handoff.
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
    public var isPlayerSheetPresented: Bool = false
    public var libraryTracks: [TrackSummary] = []
    public var searchQuery: String = ""

    // Full Multi-Tab & Auth Session State
    public var isAuthenticated: Bool = false
    public var offlineBypassEnabled: Bool = false
    public var authIsRegisterMode: Bool = false
    public var serverUrlInput: String = ""
    public var authEmailOrUser: String = ""
    public var authUsername: String = ""
    public var authPassword: String = ""
    public var currentUser: UserProfile?
    public var statusBanner: String?

    public var playlists: [PlaylistSummary] = []
    public var newPlaylistTitle: String = ""
    public var mixes: [MixSummary] = []
    public var mixTrackCount: Int = 6
    public var mixEnergyFlow: String = "progressive"
    public var mixUseStems: Bool = true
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

        configureAppleAudioSession()
        configureRemoteTransportCommands()
        observePlayerProgress()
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

        // 1. Prefer offline .movpkg HLS bundle if downloaded on iPhone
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
                return
            }
        }

        player.removeAllItems()
        player.insert(playerItem, after: nil)
        player.play()
        isPlaying = true
        updateNowPlayingMetadata()

        // 2. Load Synced Lyrics asynchronously (Disk cache -> API)
        await loadLyrics(for: track.id)
        await pushCrossDeviceSession()
    }

    public func togglePlayPause() {
        if isPlaying {
            player.pause()
            isPlaying = false
        } else {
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
        guard let current = currentTrack,
              let idx = queue.firstIndex(where: { $0.id == current.id })
        else { return }
        if shuffleEnabled, queue.count > 1 {
            if let randomPick = queue.filter({ $0.id != current.id }).randomElement() {
                await play(track: randomPick)
                return
            }
        }
        let nextIdx = idx + 1
        if nextIdx < queue.count {
            await play(track: queue[nextIdx])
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

    // MARK: - Auth, Playlists, Mixes & Native HLS Offline Actions

    public func bootstrapSessionAndData() async {
        if serverUrlInput.isEmpty {
            serverUrlInput = await apiClient.baseURL.absoluteString
        }
        await offlineStore.bootstrapFromDisk()
        if await apiClient.hasSavedSession(), let me = try? await apiClient.getCurrentUser() {
            currentUser = me
            isAuthenticated = true
            await refreshAllTabs()
            _ = await offlineStore.flushOutbox(using: apiClient)
        } else {
            libraryTracks = await offlineStore.searchCachedTracks(query: "")
            refreshDownloadedIds()
        }
    }

    public func submitAuth() async {
        let cleanedUrl = serverUrlInput.trimmingCharacters(in: .whitespacesAndNewlines)
        if !cleanedUrl.isEmpty, let parsedUrl = URL(string: cleanedUrl) {
            await apiClient.setBaseURL(parsedUrl)
            UserDefaults.standard.set(cleanedUrl, forKey: "pm_server_url")
        }
        do {
            let session: AuthSessionResponse
            if authIsRegisterMode {
                session = try await apiClient.register(
                    email: authEmailOrUser,
                    username: authUsername.isEmpty ? authEmailOrUser : authUsername,
                    password: authPassword
                )
            } else {
                session = try await apiClient.login(
                    emailOrUsername: authEmailOrUser,
                    password: authPassword,
                    deviceName: deviceName
                )
            }
            currentUser = session.user
            isAuthenticated = true
            statusBanner = nil
            authPassword = ""
            await refreshAllTabs()
        } catch {
            statusBanner = error.localizedDescription
        }
    }

    public func signOut() async {
        await apiClient.logout()
        isAuthenticated = false
        offlineBypassEnabled = false
        currentUser = nil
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
            mixes = (try? await apiClient.listMixes()) ?? mixes
            listeningStats = try? await apiClient.getListeningStats()
            await refreshRemoteHandoffSession()
        }
        refreshDownloadedIds()
    }

    public func toggleFavorite(for track: TrackSummary) async {
        try? await apiClient.setFavorite(trackId: track.id, isFavorite: !track.isFavorite)
        await refreshAllTabs()
    }

    public func toggleOfflineDownload(for track: TrackSummary) async {
        if offlineAssets.isDownloaded(trackId: track.id) {
            offlineAssets.removeOfflineDownload(trackId: track.id)
            downloadedTrackIds.remove(track.id)
            statusBanner = "Đã xoá bản tải Offline của \(track.title)"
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
        statusBanner = "Đang tải ngầm luồng Apple HLS (.movpkg) cho \(track.title)"
    }

    public func createPlaylistFromInput() async {
        let trimmed = newPlaylistTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        _ = try? await apiClient.createPlaylist(title: trimmed)
        newPlaylistTitle = ""
        playlists = (try? await apiClient.listPlaylists()) ?? playlists
    }

    public func createAutoMixFromStudio() async {
        do {
            let mix = try await apiClient.createAutoMix(
                trackCount: mixTrackCount,
                energyFlow: mixEnergyFlow,
                useStemSeparation: mixUseStems
            )
            statusBanner = "Đang kết xuất ngầm: \(mix.title)"
            mixes = (try? await apiClient.listMixes()) ?? mixes
        } catch {
            statusBanner = "Cần ít nhất 2 bài hát sẵn sàng để phối tự động."
        }
    }

    public func captureExternalLinkFromInput() async {
        let trimmed = externalLinkInput.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        if let res = try? await apiClient.ingestExternalLink(url: trimmed) {
            externalLinkInput = ""
            statusBanner = "Đã xếp hàng thu nạp link \(res.provider ?? "nhạc") (\(res.status))"
            await refreshAllTabs()
        }
    }

    private func refreshDownloadedIds() {
        downloadedTrackIds = Set(
            libraryTracks.filter { offlineAssets.isDownloaded(trackId: $0.id) }.map(\.id)
        )
    }

    // MARK: - Cross-Device Handoff (Mac/Web -> iPhone)

    public func refreshRemoteHandoffSession() async {
        guard let session = try? await apiClient.fetchPlaybackSession() else { return }
        if session.activeDeviceId != deviceId, session.currentTrackId != nil {
            remoteHandoffBanner = session
        } else {
            remoteHandoffBanner = nil
        }
    }

    public func acceptHandoff(_ session: PlaybackSessionState, catalog: [TrackSummary]) async {
        guard let targetId = session.currentTrackId,
              let track = catalog.first(where: { $0.id == targetId })
        else { return }
        remoteHandoffBanner = nil
        await play(track: track, in: catalog)
        seek(toMs: session.positionMs)
    }

    // MARK: - EBU R128 Loudness Normalization (-14 LUFS target)

    public nonisolated static func computeLinearGain(
        loudnessLufs: Double?,
        targetLufs: Double = -14.0
    ) -> Float {
        guard let loudnessLufs else { return 1.0 }
        let deltaDb = min(0.0, targetLufs - loudnessLufs) // Attenuate hot masters without clipping
        let linear = pow(10.0, deltaDb / 20.0)
        return Float(min(max(linear, 0.25), 1.0))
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

    // MARK: - Apple Media Session, AirPlay 2 & Lock Screen / Dynamic Island

    private func configureAppleAudioSession() {
        #if os(iOS)
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(
            .playback,
            mode: .default,
            policy: .longFormAudio,
            options: [.allowAirPlay, .allowBluetoothA2DP]
        )
        try? session.setActive(true)
        #endif
    }

    private func configureRemoteTransportCommands() {
        let center = MPRemoteCommandCenter.shared()
        center.playCommand.addTarget { [weak self] _ in
            Task { @MainActor in self?.togglePlayPause() }
            return .success
        }
        center.pauseCommand.addTarget { [weak self] _ in
            Task { @MainActor in self?.togglePlayPause() }
            return .success
        }
        center.nextTrackCommand.addTarget { [weak self] _ in
            Task { @MainActor in await self?.skipToNext() }
            return .success
        }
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
        let interval = CMTime(value: 1, timescale: 10) // 100ms tick for silky LRC sync
        player.addPeriodicTimeObserver(forInterval: interval, queue: .main) { [weak self] time in
            guard let self else { return }
            let ms = max(0, Int(CMTimeGetSeconds(time) * 1000))
            Task { @MainActor in
                self.positionMs = ms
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
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }
}
