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
        ZStack(alignment: .bottom) {
            TabView {
                NavigationStack {
                    List {
                        if let handoff = player.remoteHandoffBanner {
                            Section {
                                Button {
                                    Task { await player.acceptHandoff(handoff, catalog: player.libraryTracks) }
                                } label: {
                                    HStack(spacing: 12) {
                                        Image(systemName: "macbook.and.iphone")
                                            .font(.title2)
                                            .foregroundStyle(.tint)
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text("Đang phát trên \(handoff.activeDeviceName ?? "Thiết bị khác")")
                                                .font(.subheadline.bold())
                                            Text("Chạm để nghe tiếp ngay trên iPhone")
                                                .font(.caption)
                                                .foregroundStyle(.secondary)
                                        }
                                    }
                                }
                            }
                        }

                        Section("Thư viện Hi-Res & CMAF") {
                            ForEach(player.libraryTracks) { track in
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
                                        if track.hasSyncedLyrics {
                                            Image(systemName: "quote.bubble.fill")
                                                .font(.caption)
                                                .foregroundStyle(.secondary)
                                        }
                                    }
                                }
                                .foregroundStyle(.primary)
                            }
                        }
                    }
                    .navigationTitle("Personal Music")
                    .searchable(text: $player.searchQuery, prompt: "Tìm bài hát, nghệ sĩ, lời bài hát...")
                    .onChange(of: player.searchQuery) { _, q in
                        Task { await reloadCatalog(query: q) }
                    }
                }
                .tabItem {
                    Label("Khám phá", systemImage: "play.square.stack.fill")
                }

                NavigationStack {
                    ContentUnavailableView(
                        "AI Harmonic DJ Mixes",
                        systemImage: "dial.medium.fill",
                        description: Text("Tự động phối nhạc theo vòng hòa âm Camelot & tách Stem.")
                    )
                    .navigationTitle("DJ Mixes")
                }
                .tabItem {
                    Label("DJ Mixes", systemImage: "waveform.path.ecg")
                }
            }

            // Floating Glassmorphic Mini-Player Bar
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
        .task {
            await offlineStore.bootstrapFromDisk()
            await reloadCatalog(query: "")
            await player.refreshRemoteHandoffSession()
            _ = await offlineStore.flushOutbox(using: api)
        }
    }

    private func reloadCatalog(query: String) async {
        do {
            let remote = try await api.listTracks(query: query.isEmpty ? nil : query)
            await offlineStore.upsertTracks(remote.items)
            player.libraryTracks = remote.items
        } catch {
            player.libraryTracks = await offlineStore.searchCachedTracks(query: query)
        }
    }
}
