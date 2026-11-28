import AudioEngineKit
import MusicAPI
import OfflineStoreKit
import SwiftUI
import UniformTypeIdentifiers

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

    private var theme: AppTheme {
        AppTheme.from(id: player.selectedThemeId)
    }

    private var miniPlayerBottomClearance: CGFloat {
        player.currentTrack != nil ? 86 : 12
    }

    public var body: some View {
        ZStack {
            if player.authState == .authenticated || player.offlineBypassEnabled {
                mainFourTabShell
                    .transition(.opacity)
            } else if player.authState == .checking {
                launchSplashScreen
                    .transition(.opacity)
            } else {
                authGateScreen
                    .transition(.opacity)
            }
        }
        .animation(.easeInOut(duration: 0.24), value: player.authState)
        .animation(.easeInOut(duration: 0.24), value: player.offlineBypassEnabled)
        .tint(theme.accentColor)
        .preferredColorScheme(theme.colorScheme)
        .task {
            await player.bootstrapSessionAndData()
        }
    }

    // MARK: - Zero-Flash Branded Launch Splash

    private var launchSplashScreen: some View {
        ZStack {
            ThemeMeshBackground(theme: theme, accentSeed: 4)
            VStack(spacing: 16) {
                SonaraBrandMark(theme: theme, size: 78)
                Text("Sonara")
                    .font(.title2.bold())
                    .foregroundStyle(.white)
                ProgressView()
                    .tint(theme.accentColor)
                    .padding(.top, 4)
            }
        }
    }

    // MARK: - Clean Apple Music / Spotify Sign-In Screen

    private var authGateScreen: some View {
        ZStack {
            ThemeMeshBackground(theme: theme, accentSeed: 4)

            ScrollView {
                VStack(spacing: 22) {
                    Spacer(minLength: 44)

                    SonaraBrandMark(theme: theme, size: 74)

                    VStack(spacing: 6) {
                        Text("Sonara")
                            .font(.title.bold())
                            .foregroundStyle(.white)
                        Text("Thư viện âm nhạc cá nhân chất lượng cao")
                            .font(.subheadline)
                            .foregroundStyle(.white.opacity(0.75))
                    }

                    VStack(spacing: 16) {
                        VStack(spacing: 12) {
                            TextField("admin@sonara.com", text: $player.authEmailOrUser)
                                .textFieldStyle(.roundedBorder)
                                .autocorrectionDisabled()
                                #if os(iOS)
                                .textInputAutocapitalization(.never)
                                .keyboardType(.emailAddress)
                                .textContentType(.username)
                                #endif

                            SecureField("Mật khẩu", text: $player.authPassword)
                                .textFieldStyle(.roundedBorder)
                                #if os(iOS)
                                .textContentType(.password)
                                #endif

                            Button {
                                player.setRememberCredentials(!player.rememberCredentials)
                            } label: {
                                HStack(spacing: 8) {
                                    Image(systemName: player.rememberCredentials ? "checkmark.square.fill" : "square")
                                        .font(.body)
                                        .foregroundStyle(player.rememberCredentials ? theme.accentColor : .white.opacity(0.65))
                                    Text("Lưu thông tin đăng nhập")
                                        .font(.footnote.weight(.medium))
                                        .foregroundStyle(.white.opacity(0.88))
                                    Spacer()
                                }
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .padding(.top, 2)
                        }

                        if let banner = player.statusBanner {
                            Text(banner)
                                .font(.caption)
                                .foregroundStyle(theme.accentColor)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }

                        Button {
                            Task { await player.submitAuth() }
                        } label: {
                            Text("Đăng nhập")
                                .font(.headline)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 12)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(theme.accentColor)

                        // Collapsible Server Address Editor
                        VStack(spacing: 8) {
                            Button {
                                withAnimation(.spring(response: 0.3)) {
                                    player.showServerUrlEditor.toggle()
                                }
                            } label: {
                                HStack(spacing: 6) {
                                    Image(systemName: "server.rack")
                                    Text(player.showServerUrlEditor ? "Ẩn địa chỉ máy chủ" : "Đổi địa chỉ máy chủ")
                                }
                                .font(.caption.weight(.medium))
                                .foregroundStyle(.white.opacity(0.78))
                            }

                            if player.showServerUrlEditor {
                                TextField(
                                    "http://192.168.1.161:22795",
                                    text: $player.serverUrlInput
                                )
                                .textFieldStyle(.roundedBorder)
                                .autocorrectionDisabled()
                                #if os(iOS)
                                .textInputAutocapitalization(.never)
                                .keyboardType(.URL)
                                #endif
                            }
                        }

                        Divider().overlay(.white.opacity(0.2))

                        Button {
                            player.offlineBypassEnabled = true
                        } label: {
                            Label("Mở nhạc đã tải ngoại tuyến", systemImage: "arrow.down.circle")
                                .font(.footnote.weight(.semibold))
                                .foregroundStyle(.white.opacity(0.9))
                        }
                    }
                    .padding(24)
                    .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
                    .padding(.horizontal, 20)
                }
            }
        }
    }

    // MARK: - Focused 4-Tab Apple Music / Spotify Native Shell

    private var mainFourTabShell: some View {
        ZStack(alignment: .bottom) {
            TabView {
                // TAB 1: TRANG CHỦ
                NavigationStack {
                    List {
                        if let banner = player.statusBanner {
                            Section {
                                HStack {
                                    Text(banner)
                                        .font(.caption.weight(.medium))
                                        .foregroundStyle(theme.accentColor)
                                    Spacer()
                                    Button {
                                        player.statusBanner = nil
                                    } label: {
                                        Image(systemName: "xmark.circle.fill")
                                            .foregroundStyle(.secondary)
                                    }
                                    .buttonStyle(.plain)
                                }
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
                                            .foregroundStyle(theme.accentColor)
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text("Đang phát trên \(handoff.activeDeviceName ?? "Trình duyệt Web")")
                                                .font(.subheadline.bold())
                                            Text("Chạm để nghe tiếp trên iPhone")
                                                .font(.caption)
                                                .foregroundStyle(.secondary)
                                        }
                                        Spacer()
                                        Image(systemName: "play.circle.fill")
                                            .font(.title2)
                                            .foregroundStyle(theme.accentColor)
                                    }
                                    .padding(.vertical, 4)
                                }
                            }
                        }

                        if let spotlight = player.aiHome?.spotlight {
                            Section("Tâm điểm AI · \(player.aiHome?.slotLabel ?? "Hôm nay")") {
                                VStack(alignment: .leading, spacing: 10) {
                                    HStack(spacing: 12) {
                                        TrackArtworkThumb(
                                            seed: spotlight.track.id,
                                            artworkURL: spotlight.track.artworkUrl,
                                            size: 64,
                                            cornerRadius: 14
                                        )
                                        VStack(alignment: .leading, spacing: 3) {
                                            Text(spotlight.headline)
                                                .font(.caption2.bold())
                                                .foregroundStyle(theme.accentColor)
                                            Text(spotlight.track.title)
                                                .font(.headline)
                                                .lineLimit(1)
                                            Text(spotlight.track.artistSubtitle)
                                                .font(.caption)
                                                .foregroundStyle(.secondary)
                                                .lineLimit(1)
                                        }
                                        Spacer()
                                        Button {
                                            let queue = player.aiHome?.shelves.first?.tracks ?? player.libraryTracks
                                            Task { await player.play(track: spotlight.track, in: queue) }
                                        } label: {
                                            Image(systemName: "play.circle.fill")
                                                .font(.largeTitle)
                                                .foregroundStyle(theme.accentColor)
                                        }
                                        .buttonStyle(.plain)
                                    }

                                    Text(spotlight.reason)
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                        .lineLimit(2)

                                    HStack(spacing: 10) {
                                        Button {
                                            player.openAiAssistantSheet(initialTab: 0)
                                        } label: {
                                            Label("Trợ lý AI", systemImage: "sparkles")
                                                .font(.caption.weight(.semibold))
                                        }
                                        .buttonStyle(.bordered)
                                        .controlSize(.small)

                                        Button {
                                            player.openAiAssistantSheet(initialTab: 1)
                                        } label: {
                                            Label("Khám phá mới", systemImage: "safari")
                                                .font(.caption.weight(.semibold))
                                        }
                                        .buttonStyle(.bordered)
                                        .controlSize(.small)
                                    }
                                }
                                .padding(.vertical, 4)
                            }
                        }

                        if let dailyMixes = player.aiHome?.dailyMixes, !dailyMixes.isEmpty {
                            Section("Daily Mixes do AI tuyển chọn") {
                                ScrollView(.horizontal, showsIndicators: false) {
                                    HStack(spacing: 12) {
                                        ForEach(dailyMixes) { mix in
                                            NavigationLink {
                                                playlistDetailScreen(for: mix)
                                            } label: {
                                                VStack(alignment: .leading, spacing: 6) {
                                                    TrackArtworkThumb(
                                                        seed: mix.id + 23,
                                                        artworkURL: mix.coverUrl,
                                                        size: 104,
                                                        cornerRadius: 16,
                                                        iconName: "sparkles"
                                                    )
                                                    Text(mix.title)
                                                        .font(.caption.weight(.semibold))
                                                        .foregroundStyle(.primary)
                                                        .lineLimit(1)
                                                    Text("\(mix.trackCount) bài hát")
                                                        .font(.caption2)
                                                        .foregroundStyle(.secondary)
                                                }
                                                .frame(width: 104)
                                            }
                                            .buttonStyle(.plain)
                                        }
                                    }
                                    .padding(.vertical, 4)
                                }
                                .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 6, trailing: 16))
                            }
                        }

                        let priorityShelf = player.aiHome?.shelves.first(where: { !$0.tracks.isEmpty })
                        if let shelf = priorityShelf, player.searchQuery.isEmpty {
                            Section(shelf.title) {
                                ForEach(shelf.tracks.prefix(12)) { track in
                                    trackRow(track, in: shelf.tracks)
                                }
                            }
                        }

                        let favoriteTracks = player.libraryTracks.filter(\.isFavorite)
                        if !favoriteTracks.isEmpty {
                            Section("Nghe nhanh yêu thích") {
                                ScrollView(.horizontal, showsIndicators: false) {
                                    HStack(spacing: 12) {
                                        ForEach(favoriteTracks.prefix(8)) { fav in
                                            Button {
                                                Task { await player.play(track: fav, in: favoriteTracks) }
                                            } label: {
                                                VStack(alignment: .leading, spacing: 6) {
                                                    TrackArtworkThumb(
                                                        seed: fav.id,
                                                        artworkURL: fav.artworkUrl,
                                                        size: 112,
                                                        cornerRadius: 16
                                                    )
                                                    Text(fav.title)
                                                        .font(.caption.weight(.semibold))
                                                        .foregroundStyle(.primary)
                                                        .lineLimit(1)
                                                    Text(fav.artistSubtitle)
                                                        .font(.caption2)
                                                        .foregroundStyle(.secondary)
                                                        .lineLimit(1)
                                                }
                                                .frame(width: 112)
                                            }
                                            .buttonStyle(.plain)
                                        }
                                    }
                                    .padding(.vertical, 4)
                                }
                                .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 6, trailing: 16))
                            }
                        }

                        Section("Mới thêm gần đây (\(max(player.totalTrackCount, player.libraryTracks.count)))") {
                            if player.libraryTracks.isEmpty {
                                Text("Chưa có bài hát nào. Bạn có thể thêm nhạc ở tab Thư viện.")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            } else {
                                ForEach(player.libraryTracks) { track in
                                    trackRow(track, in: player.libraryTracks)
                                        .onAppear {
                                            if track.id == player.libraryTracks.last?.id, player.hasMoreTracks {
                                                Task { await player.loadMoreTracks() }
                                            }
                                        }
                                }
                                if player.hasMoreTracks {
                                    HStack {
                                        Spacer()
                                        if player.isLoadingMore {
                                            ProgressView()
                                        } else {
                                            Button("Tải thêm bài hát") {
                                                Task { await player.loadMoreTracks() }
                                            }
                                            .font(.caption.weight(.semibold))
                                        }
                                        Spacer()
                                    }
                                }
                            }
                        }
                    }
                    .safeAreaPadding(.bottom, miniPlayerBottomClearance)
                    .navigationTitle(vietnameseTimeGreeting())
                    .toolbar {
                        ToolbarItem(placement: .automatic) {
                            Button {
                                player.openAiAssistantSheet(initialTab: 0)
                            } label: {
                                HStack(spacing: 4) {
                                    Image(systemName: "sparkles")
                                    let badge = (player.aiHome?.pendingActionCount ?? 0) + (player.aiHome?.pendingDiscoveryCount ?? 0)
                                    if badge > 0 {
                                        Text("\(badge)")
                                            .font(.caption2.bold())
                                    }
                                }
                            }
                        }
                    }
                    .searchable(text: $player.searchQuery, prompt: "Tìm bài hát, nghệ sĩ...")
                    .onChange(of: player.searchQuery) { _, _ in
                        player.scheduleSearchRefresh()
                    }
                    .refreshable {
                        await player.refreshAllTabs()
                    }
                }
                .tabItem {
                    Label("Trang chủ", systemImage: "house.fill")
                }

                // TAB 2: PLAYLIST
                NavigationStack {
                    List {
                        Section("Tạo playlist mới") {
                            HStack(spacing: 10) {
                                TextField("Tên playlist...", text: $player.newPlaylistTitle)
                                Button("Tạo") {
                                    Task { await player.createPlaylistFromInput() }
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(theme.accentColor)
                            }
                        }

                        Section("Playlist của bạn (\(player.playlists.count))") {
                            if player.playlists.isEmpty {
                                Text("Chưa có playlist nào. Hãy tạo danh sách phát đầu tiên ở trên.")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            } else {
                                ForEach(player.playlists) { pl in
                                    NavigationLink {
                                        playlistDetailScreen(for: pl)
                                    } label: {
                                        HStack(spacing: 12) {
                                            TrackArtworkThumb(
                                                seed: pl.id + 11,
                                                artworkURL: pl.coverUrl,
                                                size: 46,
                                                cornerRadius: 10,
                                                iconName: "music.note.list"
                                            )
                                            VStack(alignment: .leading, spacing: 3) {
                                                Text(pl.title)
                                                    .font(.body.weight(.semibold))
                                                Text("\(pl.trackCount) bài hát")
                                                    .font(.caption)
                                                    .foregroundStyle(.secondary)
                                            }
                                        }
                                    }
                                    .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                        Button(role: .destructive) {
                                            Task { await player.deletePlaylist(pl) }
                                        } label: {
                                            Label("Xoá", systemImage: "trash")
                                        }
                                    }
                                }
                            }
                        }
                    }
                    .safeAreaPadding(.bottom, miniPlayerBottomClearance)
                    .navigationTitle("Playlist")
                    .refreshable {
                        await player.refreshAllTabs()
                    }
                }
                .tabItem {
                    Label("Playlist", systemImage: "music.note.list")
                }

                // TAB 3: THƯ VIỆN & THÊM NHẠC (LINK + TỆP TỪ IPHONE)
                NavigationStack {
                    List {
                        Section("Thêm nhạc vào thư viện") {
                            HStack(spacing: 10) {
                                TextField(
                                    "Dán link YouTube, SoundCloud, Bandcamp...",
                                    text: $player.externalLinkInput
                                )
                                .autocorrectionDisabled()
                                #if os(iOS)
                                .textInputAutocapitalization(.never)
                                .keyboardType(.URL)
                                #endif
                                Button("Lưu") {
                                    Task { await player.captureExternalLinkFromInput() }
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(theme.accentColor)
                            }

                            Button {
                                player.isFileImporterPresented = true
                            } label: {
                                HStack(spacing: 10) {
                                    if player.isUploadingFile {
                                        ProgressView()
                                            .controlSize(.small)
                                    } else {
                                        Image(systemName: "square.and.arrow.up")
                                            .foregroundStyle(theme.accentColor)
                                    }
                                    Text(
                                        player.isUploadingFile
                                            ? "Đang tải tệp nhạc lên..."
                                            : "Chọn tệp nhạc từ iPhone (.flac, .mp3, .m4a, .wav)"
                                    )
                                    .font(.subheadline.weight(.medium))
                                }
                            }
                            .disabled(player.isUploadingFile)
                        }

                        Section {
                            Picker("Bộ lọc", selection: $player.libraryFilterMode) {
                                Text("Tất cả").tag(0)
                                Text("Yêu thích").tag(1)
                                Text("Đã tải").tag(2)
                            }
                            .pickerStyle(.segmented)
                        }

                        let displayedTracks = filteredLibraryTracks()
                        Section("Bài hát (\(displayedTracks.count))") {
                            if displayedTracks.isEmpty {
                                Text(
                                    player.libraryFilterMode == 2
                                        ? "Nhấn giữ một bài hát bất kỳ để tải về nghe ngoại tuyến."
                                        : "Không có bài hát nào trong mục này."
                                )
                                .font(.caption)
                                .foregroundStyle(.secondary)
                            } else {
                                ForEach(displayedTracks) { track in
                                    trackRow(track, in: displayedTracks)
                                        .onAppear {
                                            if player.libraryFilterMode == 0,
                                               track.id == displayedTracks.last?.id,
                                               player.hasMoreTracks
                                            {
                                                Task { await player.loadMoreTracks() }
                                            }
                                        }
                                }
                            }
                        }
                    }
                    .safeAreaPadding(.bottom, miniPlayerBottomClearance)
                    .navigationTitle("Thư viện")
                    .refreshable {
                        await player.refreshAllTabs()
                    }
                }
                .tabItem {
                    Label("Thư viện", systemImage: "square.stack.fill")
                }

                // TAB 4: CÀI ĐẶT (HỒ SƠ, CHỦ ĐỀ, THỐNG KÊ, ĐỔI MẬT KHẨU, MÁY CHỦ)
                NavigationStack {
                    List {
                        if let user = player.currentUser {
                            Section("Hồ sơ tài khoản") {
                                HStack(spacing: 14) {
                                    Circle()
                                        .fill(theme.accentColor.opacity(0.2))
                                        .frame(width: 48, height: 48)
                                        .overlay {
                                            Text(String(user.username.prefix(1)).uppercased())
                                                .font(.title3.bold())
                                                .foregroundStyle(theme.accentColor)
                                        }
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(user.displayName ?? "@\(user.username)")
                                            .font(.headline)
                                        Text("@\(user.username) · \(user.email)")
                                            .font(.caption)
                                            .foregroundStyle(.secondary)
                                    }
                                }
                                .padding(.vertical, 4)
                            }
                        }

                        Section("Giao diện & Chủ đề") {
                            ForEach(AppTheme.allCases) { item in
                                Button {
                                    player.selectTheme(item.rawValue)
                                } label: {
                                    HStack(spacing: 12) {
                                        ZStack {
                                            RoundedRectangle(cornerRadius: 8, style: .continuous)
                                                .fill(item.canvasColor)
                                                .frame(width: 34, height: 34)
                                                .overlay(
                                                    RoundedRectangle(cornerRadius: 8, style: .continuous)
                                                        .stroke(.secondary.opacity(0.3), lineWidth: 1)
                                                )
                                            Circle()
                                                .fill(item.accentColor)
                                                .frame(width: 14, height: 14)
                                        }
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text(item.displayName)
                                                .font(.subheadline.weight(.semibold))
                                                .foregroundStyle(.primary)
                                            Text(item.subtitle)
                                                .font(.caption2)
                                                .foregroundStyle(.secondary)
                                        }
                                        Spacer()
                                        if item == theme {
                                            Image(systemName: "checkmark.circle.fill")
                                                .foregroundStyle(theme.accentColor)
                                        }
                                    }
                                }
                            }
                        }

                        Section("Trợ lý AI cá nhân") {
                            let connectedCount = player.aiProviders.filter { $0.authStatus == "LOGGED_IN" }.count
                            LabeledContent(
                                "AI Providers kết nối",
                                value: connectedCount > 0 ? "\(connectedCount) đang sẵn sàng" : "Chế độ cơ bản"
                            )
                            if let comp = player.aiHome?.completeness {
                                LabeledContent("Độ hoàn thiện kho nhạc", value: "\(comp.completenessScore)%")
                            }
                            Button {
                                player.openAiAssistantSheet(initialTab: 0)
                            } label: {
                                Label("Mở Trợ lý AI & Khám phá (Discovery)", systemImage: "sparkles")
                            }
                            Button {
                                Task { await player.runAiDailyCurator() }
                            } label: {
                                Label("Chạy Daily Curator ngay", systemImage: "arrow.triangle.2.circlepath")
                            }
                            .disabled(player.isRunningAiJob)
                        }

                        if let st = player.listeningStats {
                            Section("Thống kê nghe") {
                                LabeledContent("Lượt phát", value: "\(st.totalPlays)")
                                LabeledContent("Thời lượng nghe", value: "\(st.totalDurationPlayedMs / 60_000) phút")
                                LabeledContent("Bài hát yêu thích", value: "\(st.totalFavorites)")
                                LabeledContent("Playlist", value: "\(st.totalPlaylists)")
                            }
                        }

                        Section("Đổi mật khẩu") {
                            SecureField("Mật khẩu hiện tại", text: $player.currentPasswordInput)
                            SecureField("Mật khẩu mới (tối thiểu 8 ký tự)", text: $player.newPasswordInput)
                            SecureField("Nhập lại mật khẩu mới", text: $player.confirmPasswordInput)

                            if let fb = player.passwordFeedback {
                                Text(fb)
                                    .font(.caption)
                                    .foregroundStyle(player.passwordFeedbackIsError ? Color.red : theme.accentColor)
                            }

                            Button {
                                Task { await player.changePassword() }
                            } label: {
                                HStack {
                                    if player.isUpdatingPassword {
                                        ProgressView()
                                            .controlSize(.small)
                                    }
                                    Text(player.isUpdatingPassword ? "Đang cập nhật..." : "Cập nhật mật khẩu")
                                        .fontWeight(.semibold)
                                }
                            }
                            .disabled(player.isUpdatingPassword)
                        }

                        Section("Máy chủ kết nối") {
                            HStack(spacing: 8) {
                                TextField("http://192.168.1.161:22795", text: $player.serverUrlInput)
                                    .autocorrectionDisabled()
                                    #if os(iOS)
                                    .textInputAutocapitalization(.never)
                                    .keyboardType(.URL)
                                    #endif
                                Button("Lưu") {
                                    Task { await player.updateServerEndpoint() }
                                }
                                .buttonStyle(.bordered)
                            }
                        }

                        Section {
                            Button(role: .destructive) {
                                Task { await player.signOut() }
                            } label: {
                                Label("Đăng xuất", systemImage: "rectangle.portrait.and.arrow.right")
                            }
                        }
                    }
                    .safeAreaPadding(.bottom, miniPlayerBottomClearance)
                    .navigationTitle("Cài đặt")
                }
                .tabItem {
                    Label("Cài đặt", systemImage: "gearshape.fill")
                }
            }

            // Sleek Floating Mini-Player Bar with Real Artwork & Live Animated Audio Wave
            if let active = player.currentTrack {
                Button {
                    player.isPlayerSheetPresented = true
                } label: {
                    VStack(spacing: 0) {
                        HStack(spacing: 12) {
                            TrackArtworkThumb(
                                seed: active.id,
                                artworkURL: active.artworkUrl,
                                size: 42,
                                cornerRadius: 10
                            )
                            .scaleEffect(player.isPlaying ? 1.0 : 0.95)
                            .animation(.spring(response: 0.4, dampingFraction: 0.72), value: player.isPlaying)

                            VStack(alignment: .leading, spacing: 2) {
                                Text(active.title)
                                    .font(.subheadline.weight(.semibold))
                                    .lineLimit(1)
                                HStack(spacing: 5) {
                                    Text(active.artistSubtitle)
                                        .font(.caption2)
                                        .foregroundStyle(.secondary)
                                        .lineLimit(1)
                                    if let quality = player.activeQuality {
                                        Text(quality.badge)
                                            .font(.system(size: 9, weight: .bold))
                                            .padding(.horizontal, 5)
                                            .padding(.vertical, 1.5)
                                            .background(
                                                quality.isLossless ? theme.accentColor.opacity(0.2) : Color.secondary.opacity(0.16),
                                                in: Capsule()
                                            )
                                            .foregroundStyle(quality.isLossless ? theme.accentColor : .secondary)
                                    }
                                }
                            }
                            Spacer(minLength: 4)

                            LiveAudioWaveView(
                                isPlaying: player.isPlaying,
                                color: theme.accentColor,
                                barCount: 5,
                                height: 18,
                                barWidth: 2.8,
                                spacing: 2.3
                            )
                            .padding(.trailing, 2)

                            Button {
                                player.togglePlayPause()
                            } label: {
                                Image(systemName: player.isPlaying ? "pause.fill" : "play.fill")
                                    .font(.title3)
                                    .padding(6)
                            }
                            .buttonStyle(.plain)

                            Button {
                                Task { await player.skipToNext() }
                            } label: {
                                Image(systemName: "forward.fill")
                                    .font(.subheadline)
                                    .padding(6)
                            }
                            .buttonStyle(.plain)
                        }
                        .padding(.horizontal, 12)
                        .padding(.vertical, 9)

                        GeometryReader { geo in
                            let ratio = player.durationMs > 0
                                ? min(1.0, max(0.0, Double(player.positionMs) / Double(player.durationMs)))
                                : 0.0
                            ZStack(alignment: .leading) {
                                Rectangle().fill(.secondary.opacity(0.18))
                                Rectangle()
                                    .fill(theme.accentColor)
                                    .frame(width: geo.size.width * ratio)
                            }
                        }
                        .frame(height: 2.5)
                    }
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .stroke(
                                player.isPlaying ? theme.accentColor.opacity(0.38) : Color.secondary.opacity(0.18),
                                lineWidth: 1
                            )
                    )
                    .shadow(
                        color: player.isPlaying ? theme.accentColor.opacity(0.22) : .black.opacity(0.2),
                        radius: 16,
                        y: 6
                    )
                    .padding(.horizontal, 12)
                    .padding(.bottom, 56)
                }
                .buttonStyle(.plain)
            }
        }
        .sheet(isPresented: $player.isPlayerSheetPresented) {
            NowPlayingFullSheet(player: player)
        }
        .sheet(isPresented: $player.isAiAssistantSheetPresented) {
            AiAssistantSheet(player: player)
        }
        .fileImporter(
            isPresented: $player.isFileImporterPresented,
            allowedContentTypes: [.audio],
            allowsMultipleSelection: false
        ) { result in
            if case let .success(urls) = result, let fileURL = urls.first {
                Task { await player.uploadLocalAudioFile(from: fileURL) }
            }
        }
        .alert(
            "Xoá bài hát khỏi thư viện?",
            isPresented: Binding(
                get: { player.pendingDeleteTrack != nil },
                set: { if !$0 { player.pendingDeleteTrack = nil } }
            ),
            presenting: player.pendingDeleteTrack
        ) { target in
            Button("Huỷ", role: .cancel) {
                player.pendingDeleteTrack = nil
            }
            Button("Xoá vĩnh viễn", role: .destructive) {
                let toDelete = target
                player.pendingDeleteTrack = nil
                Task { await player.deleteTrack(toDelete) }
            }
        } message: { target in
            Text("Bài hát \"\(target.title)\" sẽ bị xoá vĩnh viễn khỏi thư viện và bản tải ngoại tuyến.")
        }
        .alert(
            "Đổi tên bài hát",
            isPresented: Binding(
                get: { player.pendingRenameTrack != nil },
                set: { if !$0 { player.pendingRenameTrack = nil } }
            )
        ) {
            TextField("Tiêu đề mới", text: $player.renameTrackTitleInput)
            Button("Huỷ", role: .cancel) {
                player.pendingRenameTrack = nil
            }
            Button("Lưu") {
                Task { await player.confirmRenameTrack() }
            }
        } message: {
            Text("Nhập tên mới cho bài hát.")
        }
    }

    private func filteredLibraryTracks() -> [TrackSummary] {
        switch player.libraryFilterMode {
        case 1:
            return player.libraryTracks.filter(\.isFavorite)
        case 2:
            return player.libraryTracks.filter { player.downloadedTrackIds.contains($0.id) }
        default:
            return player.libraryTracks
        }
    }

    private func playlistDetailScreen(for summary: PlaylistSummary) -> some View {
        List {
            let tracks = player.selectedPlaylistDetail?.playlist.id == summary.id
                ? (player.selectedPlaylistDetail?.tracks ?? [])
                : []

            Section {
                VStack(spacing: 14) {
                    TrackArtworkThumb(
                        seed: summary.id + 11,
                        artworkURL: tracks.first?.artworkUrl ?? summary.coverUrl,
                        size: 160,
                        cornerRadius: 22,
                        iconName: "music.note.list"
                    )
                    Text(summary.title)
                        .font(.title2.bold())
                    Text("\(tracks.count) bài hát")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    if let first = tracks.first {
                        Button {
                            Task { await player.play(track: first, in: tracks) }
                        } label: {
                            Label("Phát tất cả", systemImage: "play.fill")
                                .font(.subheadline.weight(.semibold))
                                .padding(.horizontal, 24)
                                .padding(.vertical, 8)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(theme.accentColor)
                    }
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 12)
                .listRowBackground(Color.clear)
            }

            Section("Danh sách bài hát") {
                if tracks.isEmpty {
                    Text("Playlist chưa có bài hát nào. Nhấn giữ một bài hát ở Trang chủ để thêm vào đây.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                } else {
                    ForEach(tracks) { track in
                        trackRow(track, in: tracks, insidePlaylistId: summary.id)
                    }
                }
            }
        }
        .safeAreaPadding(.bottom, miniPlayerBottomClearance)
        .navigationTitle(summary.title)
        .task {
            await player.loadPlaylistDetail(summary.id)
        }
    }

    private func trackRow(
        _ track: TrackSummary,
        in queue: [TrackSummary],
        insidePlaylistId: Int? = nil
    ) -> some View {
        let isCurrent = player.currentTrack?.id == track.id
        let isReady = track.status == "ready" || player.downloadedTrackIds.contains(track.id)
        let downloadPct = player.downloadingProgress[track.id]

        return Button {
            Task { await player.play(track: track, in: queue) }
        } label: {
            HStack(spacing: 12) {
                TrackArtworkThumb(
                    seed: track.id,
                    artworkURL: track.artworkUrl,
                    size: 46,
                    cornerRadius: 10
                )

                VStack(alignment: .leading, spacing: 3) {
                    Text(track.title)
                        .font(.body.weight(isCurrent ? .bold : .medium))
                        .foregroundStyle(isCurrent ? theme.accentColor : .primary)
                        .lineLimit(1)
                    HStack(spacing: 6) {
                        Text(track.artistSubtitle)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                        if !isReady {
                            Text("· Đang xử lý")
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(theme.accentColor)
                        }
                    }
                }

                Spacer()

                if !isReady {
                    ProgressView()
                        .controlSize(.small)
                } else if isCurrent {
                    LiveAudioWaveView(
                        isPlaying: player.isPlaying,
                        color: theme.accentColor,
                        barCount: 4,
                        height: 15,
                        barWidth: 2.4,
                        spacing: 2.0
                    )
                }

                if track.isFavorite {
                    Image(systemName: "heart.fill")
                        .font(.caption2)
                        .foregroundStyle(theme.accentColor)
                }

                if let pct = downloadPct {
                    Text("\(Int(pct * 100))%")
                        .font(.caption2.monospacedDigit().weight(.semibold))
                        .foregroundStyle(theme.accentColor)
                } else if player.downloadedTrackIds.contains(track.id) {
                    Image(systemName: "arrow.down.circle.fill")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            .opacity(isReady ? 1.0 : 0.65)
        }
        .foregroundStyle(.primary)
        .contextMenu {
            Button {
                Task { await player.toggleFavorite(for: track) }
            } label: {
                Label(
                    track.isFavorite ? "Bỏ yêu thích" : "Thêm vào yêu thích",
                    systemImage: track.isFavorite ? "heart.slash" : "heart"
                )
            }

            if isReady {
                Button {
                    Task { await player.playSimilarRadio(for: track) }
                } label: {
                    Label("Phát nhạc tương tự", systemImage: "dot.radiowaves.left.and.right")
                }

                Button {
                    Task { await player.toggleOfflineDownload(for: track) }
                } label: {
                    Label(
                        downloadPct != nil
                            ? "Huỷ tải ngoại tuyến"
                            : player.downloadedTrackIds.contains(track.id)
                                ? "Xoá bản tải về"
                                : "Tải về nghe ngoại tuyến",
                        systemImage: player.downloadedTrackIds.contains(track.id)
                            ? "trash"
                            : "arrow.down.circle"
                    )
                }
            }

            Button {
                player.beginRenameTrack(track)
            } label: {
                Label("Đổi tên bài hát", systemImage: "pencil")
            }

            let isPinned = player.aiHome?.pinnedTrackIds.contains(track.id) ?? false
            Button {
                Task { await player.sendAiTrackFeedback(track: track, feedback: isPinned ? "unpin" : "pin") }
            } label: {
                Label(
                    isPinned ? "Bỏ ghim khỏi Trang chủ" : "Ghim ưu tiên lên Trang chủ",
                    systemImage: isPinned ? "pin.slash" : "pin.fill"
                )
            }

            Button {
                Task { await player.sendAiTrackFeedback(track: track, feedback: "demote") }
            } label: {
                Label("Ít hiện bài này trên Trang chủ", systemImage: "hand.thumbsdown")
            }

            Button {
                Task { await player.runAiTrackReview(track: track) }
            } label: {
                Label("Đánh giá lại bằng AI", systemImage: "sparkles")
            }

            if !player.playlists.isEmpty {
                Menu {
                    ForEach(player.playlists) { pl in
                        Button(pl.title) {
                            Task { await player.addTrack(track, to: pl) }
                        }
                    }
                } label: {
                    Label("Thêm vào playlist", systemImage: "text.badge.plus")
                }
            }

            Divider()

            if let playlistId = insidePlaylistId {
                Button(role: .destructive) {
                    Task { await player.removeTrack(track, fromPlaylist: playlistId) }
                } label: {
                    Label("Gỡ khỏi playlist", systemImage: "minus.circle")
                }
            }

            Button(role: .destructive) {
                player.pendingDeleteTrack = track
            } label: {
                Label("Xoá bài hát vĩnh viễn", systemImage: "trash")
            }
        }
        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
            if let playlistId = insidePlaylistId {
                Button(role: .destructive) {
                    Task { await player.removeTrack(track, fromPlaylist: playlistId) }
                } label: {
                    Label("Gỡ", systemImage: "minus.circle")
                }
            } else {
                Button(role: .destructive) {
                    player.pendingDeleteTrack = track
                } label: {
                    Label("Xoá", systemImage: "trash")
                }
            }
        }
    }
}
