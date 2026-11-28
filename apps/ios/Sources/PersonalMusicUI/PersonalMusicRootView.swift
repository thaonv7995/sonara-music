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
            TimelineView(.animation(minimumInterval: 1.0 / 30.0)) { timeline in
                let t = timeline.date.timeIntervalSinceReferenceDate
                let pulse = 1.0 + sin(t * 2.4) * 0.035
                VStack(spacing: 16) {
                    SonaraBrandMark(theme: theme, size: 80)
                        .scaleEffect(pulse)
                    Text("Sonara")
                        .font(.title2.bold())
                        .foregroundStyle(.white)
                    ProgressView()
                        .tint(theme.accentColor)
                        .padding(.top, 4)
                }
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
                        if let handoff = player.remoteHandoffBanner {
                            Section {
                                Button {
                                    player.triggerHaptic(1)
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

                        if let dailyMixes = player.aiHome?.dailyMixes, !dailyMixes.isEmpty {
                            Section("Dành cho bạn hôm nay") {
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
                                                        size: 108,
                                                        cornerRadius: 16,
                                                        iconName: "music.note.list"
                                                    )
                                                    Text(mix.title.replacingOccurrences(of: "AI · ", with: ""))
                                                        .font(.caption.weight(.semibold))
                                                        .foregroundStyle(.primary)
                                                        .lineLimit(1)
                                                    Text("\(mix.trackCount) bài hát")
                                                        .font(.caption2)
                                                        .foregroundStyle(.secondary)
                                                }
                                                .frame(width: 108)
                                                .scrollTransition(.interactive, axis: .horizontal) { content, phase in
                                                    content
                                                        .scaleEffect(phase.isIdentity ? 1.0 : 0.94)
                                                        .opacity(phase.isIdentity ? 1.0 : 0.84)
                                                }
                                            }
                                            .buttonStyle(SonaraPressableButtonStyle(pressedScale: 0.96))
                                        }
                                    }
                                    .padding(.vertical, 4)
                                }
                                .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 6, trailing: 16))
                            }
                        }

                        let priorityShelf = player.aiHome?.shelves.first(where: { !$0.tracks.isEmpty })
                        if let shelf = priorityShelf, player.searchQuery.isEmpty {
                            Section("Nghe ngay lúc này") {
                                ForEach(shelf.tracks.prefix(10)) { track in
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
                                            let isFavActive = player.currentTrack?.id == fav.id
                                            Button {
                                                player.triggerHaptic(0)
                                                Task { await player.play(track: fav, in: favoriteTracks) }
                                            } label: {
                                                VStack(alignment: .leading, spacing: 6) {
                                                    ZStack(alignment: .bottomTrailing) {
                                                        TrackArtworkThumb(
                                                            seed: fav.id,
                                                            artworkURL: fav.artworkUrl,
                                                            size: 114,
                                                            cornerRadius: 16
                                                        )
                                                        Group {
                                                            if isFavActive && player.isPlaying {
                                                                LiveAudioWaveView(
                                                                    isPlaying: true,
                                                                    color: .white,
                                                                    barCount: 3,
                                                                    height: 11,
                                                                    barWidth: 2.2,
                                                                    spacing: 1.8
                                                                )
                                                                .padding(7)
                                                                .background(theme.accentColor, in: Circle())
                                                            } else {
                                                                Image(systemName: "play.fill")
                                                                    .font(.system(size: 10, weight: .bold))
                                                                    .foregroundStyle(.white)
                                                                    .padding(7)
                                                                    .background(.ultraThinMaterial, in: Circle())
                                                            }
                                                        }
                                                        .padding(7)
                                                    }
                                                    Text(fav.title)
                                                        .font(.caption.weight(.semibold))
                                                        .foregroundStyle(isFavActive ? theme.accentColor : .primary)
                                                        .lineLimit(1)
                                                    Text(fav.artistSubtitle)
                                                        .font(.caption2)
                                                        .foregroundStyle(.secondary)
                                                        .lineLimit(1)
                                                }
                                                .frame(width: 114)
                                                .scrollTransition(.interactive, axis: .horizontal) { content, phase in
                                                    content
                                                        .scaleEffect(phase.isIdentity ? 1.0 : 0.94)
                                                        .opacity(phase.isIdentity ? 1.0 : 0.84)
                                                }
                                            }
                                            .buttonStyle(SonaraPressableButtonStyle(pressedScale: 0.96))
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
                                    player.triggerHaptic(0)
                                    withAnimation(.spring(response: 0.34, dampingFraction: 0.82)) {
                                        player.selectTheme(item.rawValue)
                                    }
                                } label: {
                                    HStack(spacing: 12) {
                                        ZStack {
                                            RoundedRectangle(cornerRadius: 8, style: .continuous)
                                                .fill(item.canvasColor)
                                                .frame(width: 34, height: 34)
                                                .overlay(
                                                    RoundedRectangle(cornerRadius: 8, style: .continuous)
                                                        .stroke(
                                                            item == theme ? item.accentColor : .secondary.opacity(0.3),
                                                            lineWidth: item == theme ? 1.5 : 1
                                                        )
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
                                                .transition(.scale.combined(with: .opacity))
                                        }
                                    }
                                }
                            }
                        }

                        Section("Trợ lý âm nhạc") {
                            Button {
                                player.openAiAssistantSheet(initialTab: 0)
                            } label: {
                                Label("Mở Trợ lý & Tìm nhạc mới", systemImage: "sparkles")
                            }
                            Button {
                                Task { await player.runAiDailyCurator() }
                            } label: {
                                Label("Làm mới Trang chủ & Mix hôm nay", systemImage: "arrow.triangle.2.circlepath")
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

            // Sleek Floating Mini-Player Bar with Real Artwork, Swipe-to-Skip & Symbol Effects
            if let active = player.currentTrack {
                Button {
                    player.triggerHaptic(0)
                    player.isPlayerSheetPresented = true
                } label: {
                    VStack(spacing: 0) {
                        HStack(spacing: 12) {
                            TrackArtworkThumb(
                                seed: active.id,
                                artworkURL: active.artworkUrl,
                                size: 44,
                                cornerRadius: 10
                            )
                            .id("mini-art-\(active.id)")
                            .transition(.opacity.combined(with: .scale(scale: 0.92)))
                            .scaleEffect(player.isPlaying ? 1.0 : 0.94)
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
                            .id("mini-meta-\(active.id)")
                            .transition(.opacity)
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
                                player.triggerHaptic(0)
                                player.togglePlayPause()
                            } label: {
                                Image(systemName: player.isPlaying ? "pause.fill" : "play.fill")
                                    .font(.title3)
                                    .contentTransition(.symbolEffect(.replace))
                                    .padding(6)
                            }
                            .buttonStyle(SonaraPressableButtonStyle(pressedScale: 0.86))

                            Button {
                                player.triggerHaptic(0)
                                Task { await player.skipToNext() }
                            } label: {
                                Image(systemName: "forward.fill")
                                    .font(.subheadline)
                                    .padding(6)
                            }
                            .buttonStyle(SonaraPressableButtonStyle(pressedScale: 0.86))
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
                                    .animation(.linear(duration: 0.45), value: ratio)
                            }
                        }
                        .frame(height: 2.5)
                    }
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .stroke(
                                player.isPlaying ? theme.accentColor.opacity(0.42) : Color.secondary.opacity(0.18),
                                lineWidth: 1
                            )
                    )
                    .shadow(
                        color: player.isPlaying ? theme.accentColor.opacity(0.24) : .black.opacity(0.22),
                        radius: 18,
                        y: 6
                    )
                    .padding(.horizontal, 12)
                    .padding(.bottom, 56)
                }
                .buttonStyle(SonaraPressableButtonStyle(pressedScale: 0.985))
                .simultaneousGesture(
                    DragGesture(minimumDistance: 30)
                        .onEnded { value in
                            guard abs(value.translation.width) > abs(value.translation.height) * 1.4 else { return }
                            if value.translation.width < -36 {
                                player.triggerHaptic(0)
                                Task { await player.skipToNext() }
                            } else if value.translation.width > 36 {
                                player.triggerHaptic(0)
                                Task { await player.skipToPrevious() }
                            }
                        }
                )
                .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(.spring(response: 0.38, dampingFraction: 0.82), value: player.currentTrack?.id)
        .overlay(alignment: .top) {
            if let banner = player.statusBanner {
                SonaraFloatingToast(message: banner, accentColor: theme.accentColor) {
                    withAnimation(.spring(response: 0.28, dampingFraction: 0.85)) {
                        player.statusBanner = nil
                    }
                }
                .padding(.top, 8)
                .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
        .animation(.spring(response: 0.34, dampingFraction: 0.82), value: player.statusBanner)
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
        let manualPlaylists = player.playlists.filter { !($0.isAiManaged ?? false) }

        return Button {
            player.triggerHaptic(0)
            Task { await player.play(track: track, in: queue) }
        } label: {
            HStack(spacing: 12) {
                TrackArtworkThumb(
                    seed: track.id,
                    artworkURL: track.artworkUrl,
                    size: 46,
                    cornerRadius: 10
                )
                .scaleEffect(isCurrent && player.isPlaying ? 1.03 : 1.0)
                .animation(.spring(response: 0.35, dampingFraction: 0.72), value: isCurrent && player.isPlaying)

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
                    .transition(.scale.combined(with: .opacity))
                }

                if track.isFavorite {
                    Image(systemName: "heart.fill")
                        .font(.caption2)
                        .foregroundStyle(theme.accentColor)
                        .transition(.scale.combined(with: .opacity))
                }

                if let pct = downloadPct {
                    Text("\(Int(pct * 100))%")
                        .font(.caption2.monospacedDigit().weight(.semibold))
                        .foregroundStyle(theme.accentColor)
                        .contentTransition(.numericText())
                } else if player.downloadedTrackIds.contains(track.id) {
                    Image(systemName: "arrow.down.circle.fill")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            .opacity(isReady ? 1.0 : 0.65)
            .animation(.spring(response: 0.3, dampingFraction: 0.8), value: track.isFavorite)
            .animation(.spring(response: 0.3, dampingFraction: 0.8), value: isCurrent)
        }
        .foregroundStyle(.primary)
        .contextMenu {
            Button {
                player.triggerHaptic(1)
                Task { await player.toggleFavorite(for: track) }
            } label: {
                Label(
                    track.isFavorite ? "Bỏ yêu thích" : "Thêm vào yêu thích",
                    systemImage: track.isFavorite ? "heart.slash" : "heart"
                )
            }

            if isReady {
                Button {
                    player.triggerHaptic(0)
                    Task { await player.playSimilarRadio(for: track) }
                } label: {
                    Label("Phát nhạc tương tự", systemImage: "dot.radiowaves.left.and.right")
                }

                Button {
                    player.triggerHaptic(0)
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

            if !manualPlaylists.isEmpty {
                Menu {
                    ForEach(manualPlaylists) { pl in
                        Button(pl.title) {
                            player.triggerHaptic(0)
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
        .swipeActions(edge: .leading, allowsFullSwipe: true) {
            Button {
                player.triggerHaptic(1)
                Task { await player.toggleFavorite(for: track) }
            } label: {
                Label(
                    track.isFavorite ? "Bỏ thích" : "Thích",
                    systemImage: track.isFavorite ? "heart.slash.fill" : "heart.fill"
                )
            }
            .tint(theme.accentColor)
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
