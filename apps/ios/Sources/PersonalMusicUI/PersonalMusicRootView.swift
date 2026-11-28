import AudioEngineKit
import MusicAPI
import OfflineStoreKit
import SwiftUI

public struct PersonalMusicRootView: View {
    @Bindable private var player: PlaybackController
    private let api: MusicAPIClient
    private let offlineStore: OfflineLibraryStore

    public init(
        player: PlaybackController,
        api: MusicAPIClient,
        offlineStore: OfflineLibraryStore
    ) {
        self.player = player
        self.api = api
        self.offlineStore = offlineStore
    }

    public var body: some View {
        Group {
            if !player.isAuthenticated && !player.offlineBypassEnabled {
                authGateScreen
            } else {
                authenticatedFiveTabShell
            }
        }
        .task {
            await player.bootstrapSessionAndData()
        }
    }

    // MARK: - Native MeshGradient Sign-In & Offline Bypass Screen

    private var authGateScreen: some View {
        ZStack {
            ThemeMeshBackground(accentSeed: 8)

            VStack(spacing: 22) {
                Image(systemName: "waveform.badge.magnifyingglass")
                    .font(.system(size: 54))
                    .foregroundStyle(.white)

                VStack(spacing: 4) {
                    Text("Personal Music v2")
                        .font(.title.bold())
                        .foregroundStyle(.white)
                    Text("Apple CMAF • ALAC Lossless • Offline Sync")
                        .font(.caption)
                        .foregroundStyle(.white.opacity(0.75))
                }

                Picker("Chế độ", selection: $player.authIsRegisterMode) {
                    Text("Đăng nhập").tag(false)
                    Text("Tạo tài khoản").tag(true)
                }
                .pickerStyle(.segmented)

                VStack(spacing: 12) {
                    TextField(
                        "Server URL (vd: http://192.168.1.161:8088)",
                        text: $player.serverUrlInput
                    )
                    .textFieldStyle(.roundedBorder)
                    .autocorrectionDisabled()
                    #if os(iOS)
                    .textInputAutocapitalization(.never)
                    .keyboardType(.URL)
                    #endif

                    TextField(
                        player.authIsRegisterMode ? "Email" : "Email hoặc Username",
                        text: $player.authEmailOrUser
                    )
                    .textFieldStyle(.roundedBorder)
                    .autocorrectionDisabled()
                    #if os(iOS)
                    .textInputAutocapitalization(.never)
                    #endif

                    if player.authIsRegisterMode {
                        TextField("Username", text: $player.authUsername)
                            .textFieldStyle(.roundedBorder)
                            .autocorrectionDisabled()
                            #if os(iOS)
                            .textInputAutocapitalization(.never)
                            #endif
                    }

                    SecureField("Mật khẩu (tối thiểu 8 ký tự)", text: $player.authPassword)
                        .textFieldStyle(.roundedBorder)
                }

                if let banner = player.statusBanner {
                    Text(banner)
                        .font(.caption)
                        .foregroundStyle(.pink)
                }

                Button {
                    Task { await player.submitAuth() }
                } label: {
                    Text(player.authIsRegisterMode ? "Khởi tạo tài khoản" : "Đăng nhập")
                        .font(.headline)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                }
                .buttonStyle(.borderedProminent)
                .tint(.pink)

                Button {
                    player.offlineBypassEnabled = true
                } label: {
                    Label("Mở kho nhạc đã tải Offline", systemImage: "icloud.slash")
                        .font(.footnote.weight(.medium))
                        .foregroundStyle(.white.opacity(0.85))
                }
            }
            .padding(28)
            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
            .padding(.horizontal, 24)
        }
    }

    // MARK: - Complete 5-Tab Apple Music-Class iOS 18 Shell

    private var authenticatedFiveTabShell: some View {
        ZStack(alignment: .bottom) {
            TabView {
                // TAB 1: KHÁM PHÁ & HANDOFF
                NavigationStack {
                    List {
                        if let banner = player.statusBanner {
                            Section {
                                Text(banner).font(.caption).foregroundStyle(.pink)
                            }
                        }

                        if let handoff = player.remoteHandoffBanner {
                            Section {
                                Button {
                                    Task { await player.acceptHandoff(handoff, catalog: player.libraryTracks) }
                                } label: {
                                    HStack(spacing: 12) {
                                        Image(systemName: "macbook.and.iphone")
                                            .font(.title2)
                                            .foregroundStyle(.pink)
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text("Đang phát trên \(handoff.activeDeviceName ?? "Studio Web")")
                                                .font(.subheadline.bold())
                                            Text("Chạm để chuyển phiên phát sang iPhone")
                                                .font(.caption)
                                                .foregroundStyle(.secondary)
                                        }
                                    }
                                }
                            }
                        }

                        Section("Kho nhạc Hi-Res & CMAF (\(player.libraryTracks.count))") {
                            ForEach(player.libraryTracks) { track in
                                trackRow(track)
                            }
                        }
                    }
                    .navigationTitle("Khám phá")
                    .searchable(text: $player.searchQuery, prompt: "Tìm không dấu bài hát, nghệ sĩ...")
                    .onChange(of: player.searchQuery) { _, _ in
                        Task { await player.refreshAllTabs() }
                    }
                    .refreshable {
                        await player.refreshAllTabs()
                    }
                }
                .tabItem {
                    Label("Khám phá", systemImage: "play.square.stack.fill")
                }

                // TAB 2: PLAYLISTS
                NavigationStack {
                    List {
                        Section("Tạo Playlist mới") {
                            HStack {
                                TextField("Tên Playlist...", text: $player.newPlaylistTitle)
                                Button("Tạo") {
                                    Task { await player.createPlaylistFromInput() }
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(.pink)
                            }
                        }

                        Section("Danh sách phát (\(player.playlists.count))") {
                            ForEach(player.playlists) { pl in
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(pl.title).font(.headline)
                                    Text("\(pl.trackCount) bài hát • \(pl.visibility.rawValue)")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                    .navigationTitle("Playlists")
                }
                .tabItem {
                    Label("Playlists", systemImage: "music.note.list")
                }

                // TAB 3: AI STEM DJ MIX STUDIO
                NavigationStack {
                    List {
                        Section("Phòng phối AI Stem Harmonic DJ") {
                            Stepper(
                                "Số bài phối: \(player.mixTrackCount) bài",
                                value: $player.mixTrackCount,
                                in: 2 ... 20
                            )

                            Picker("Năng lượng", selection: $player.mixEnergyFlow) {
                                Text("Progressive (Tăng dần)").tag("progressive")
                                Text("Consistent (Ổn định)").tag("consistent")
                                Text("Peak Time (Cao trào)").tag("peak_time")
                            }

                            Toggle("Tách Vocal/Beat bằng AI Stem", isOn: $player.mixUseStems)

                            Button {
                                Task { await player.createAutoMixFromStudio() }
                            } label: {
                                Label("Khởi tạo Bản phối Tự động", systemImage: "wand.and.stars")
                                    .frame(maxWidth: .infinity)
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(.purple)
                        }

                        Section("Bản phối của tôi (\(player.mixes.count))") {
                            ForEach(player.mixes) { mix in
                                HStack {
                                    VStack(alignment: .leading, spacing: 4) {
                                        Text(mix.title).font(.subheadline.bold())
                                        Text("\(mix.mixType.uppercased()) • \(mix.trackIds.count) bài")
                                            .font(.caption)
                                            .foregroundStyle(.secondary)
                                    }
                                    Spacer()
                                    Text(mix.status == "ready" ? "Sẵn sàng" : "\(mix.progressPercent)%")
                                        .font(.caption.monospacedDigit().weight(.semibold))
                                        .foregroundStyle(.purple)
                                }
                            }
                        }
                    }
                    .navigationTitle("DJ Mixes")
                }
                .tabItem {
                    Label("DJ Mixes", systemImage: "waveform.path.ecg")
                }

                // TAB 4: OFFLINE VAULT & QUICK LINK CAPTURE
                NavigationStack {
                    List {
                        Section("Thu nạp nhanh YouTube / SoundCloud / Bandcamp") {
                            HStack {
                                TextField("Dán link bài hát...", text: $player.externalLinkInput)
                                Button("Lưu") {
                                    Task { await player.captureExternalLinkFromInput() }
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(.pink)
                            }
                        }

                        Section("Đã tải Offline HLS .movpkg (\(player.downloadedTrackIds.count))") {
                            let offlineTracks = player.libraryTracks.filter {
                                player.downloadedTrackIds.contains($0.id)
                            }
                            if offlineTracks.isEmpty {
                                Text("Nhấn giữ vào bài hát bất kỳ ở tab Khám phá để tải Offline ALAC/AAC.")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            } else {
                                ForEach(offlineTracks) { track in
                                    trackRow(track)
                                }
                            }
                        }
                    }
                    .navigationTitle("Offline & Thu nạp")
                }
                .tabItem {
                    Label("Offline", systemImage: "arrow.down.circle.fill")
                }

                // TAB 5: CÁ NHÂN & THỐNG KÊ HI-RES
                NavigationStack {
                    List {
                        if let user = player.currentUser {
                            Section("Tài khoản") {
                                LabeledContent("Người dùng", value: "@\(user.username)")
                                LabeledContent("Email", value: user.email)
                                LabeledContent("Chuẩn phát ưu tiên", value: "Apple ALAC Lossless")
                            }
                        }

                        if let st = player.listeningStats {
                            Section("Thống kê Thưởng thức Cá nhân") {
                                LabeledContent("Tổng lượt phát", value: "\(st.totalPlays)")
                                LabeledContent("Thời lượng nghe", value: "\(st.totalDurationPlayedMs / 60_000) phút")
                                LabeledContent("Bài hát yêu thích", value: "\(st.totalFavorites)")
                                LabeledContent("Playlists sở hữu", value: "\(st.totalPlaylists)")
                            }
                        }

                        Section {
                            Button(role: .destructive) {
                                Task { await player.signOut() }
                            } label: {
                                Label("Đăng xuất khỏi iPhone", systemImage: "rectangle.portrait.and.arrow.right")
                            }
                        }
                    }
                    .navigationTitle("Cá nhân")
                }
                .tabItem {
                    Label("Cá nhân", systemImage: "person.crop.circle.fill")
                }
            }

            // Persistent Floating Glassmorphic Mini-Player Bar
            if let active = player.currentTrack {
                Button {
                    player.isPlayerSheetPresented = true
                } label: {
                    HStack(spacing: 12) {
                        Image(systemName: "waveform")
                            .font(.title3)
                            .frame(width: 38, height: 38)
                            .background(.thinMaterial, in: RoundedRectangle(cornerRadius: 8))

                        VStack(alignment: .leading, spacing: 2) {
                            Text(active.title)
                                .font(.subheadline.weight(.semibold))
                                .lineLimit(1)
                            Text(active.artistSubtitle)
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        }
                        Spacer()
                        Button {
                            player.togglePlayPause()
                        } label: {
                            Image(systemName: player.isPlaying ? "pause.fill" : "play.fill")
                                .font(.title3)
                                .padding(8)
                        }
                        .buttonStyle(.plain)
                    }
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                    .shadow(color: .black.opacity(0.18), radius: 12, y: 4)
                    .padding(.horizontal, 12)
                    .padding(.bottom, 56)
                }
                .buttonStyle(.plain)
            }
        }
        .sheet(isPresented: $player.isPlayerSheetPresented) {
            NowPlayingFullSheet(player: player)
        }
    }

    private func trackRow(_ track: TrackSummary) -> some View {
        Button {
            Task { await player.play(track: track, in: player.libraryTracks) }
        } label: {
            HStack(spacing: 14) {
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .fill(.quaternary)
                    .frame(width: 48, height: 48)
                    .overlay {
                        Image(systemName: "music.note")
                            .foregroundStyle(.secondary)
                    }

                VStack(alignment: .leading, spacing: 3) {
                    Text(track.title)
                        .font(.body.weight(.medium))
                        .lineLimit(1)
                    Text(track.artistSubtitle)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                if player.downloadedTrackIds.contains(track.id) {
                    Image(systemName: "arrow.down.circle.fill")
                        .font(.caption)
                        .foregroundStyle(.pink)
                }
                if track.hasSyncedLyrics {
                    Image(systemName: "quote.bubble.fill")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
        }
        .foregroundStyle(.primary)
        .contextMenu {
            Button {
                Task { await player.toggleFavorite(for: track) }
            } label: {
                Label(track.isFavorite ? "Bỏ yêu thích" : "Yêu thích", systemImage: "heart")
            }

            Button {
                Task { await player.toggleOfflineDownload(for: track) }
            } label: {
                Label(
                    player.downloadedTrackIds.contains(track.id) ? "Xoá bản Offline" : "Tải Offline Apple HLS",
                    systemImage: "arrow.down.circle"
                )
            }

            ForEach(player.playlists) { pl in
                Button {
                    Task {
                        _ = try? await api.addTrackToPlaylist(playlistId: pl.id, trackId: track.id)
                        await player.refreshAllTabs()
                    }
                } label: {
                    Label("Thêm vào \(pl.title)", systemImage: "plus")
                }
            }
        }
    }
}
