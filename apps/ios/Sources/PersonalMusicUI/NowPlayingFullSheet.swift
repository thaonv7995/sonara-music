import AudioEngineKit
import MusicAPI
import SwiftUI

public struct NowPlayingFullSheet: View {
    @Bindable var player: PlaybackController
    @Environment(\.dismiss) private var dismiss

    public init(player: PlaybackController) {
        self.player = player
    }

    private var theme: AppTheme {
        AppTheme.from(id: player.selectedThemeId)
    }

    public var body: some View {
        ZStack {
            ThemeMeshBackground(theme: theme, accentSeed: player.currentTrack?.id ?? 1)

            VStack(spacing: 22) {
                Capsule()
                    .fill(.white.opacity(0.32))
                    .frame(width: 40, height: 5)
                    .padding(.top, 12)

                if player.isShowingLyrics {
                    if player.activeLyricLines.isEmpty {
                        Spacer()
                        VStack(spacing: 10) {
                            Image(systemName: "quote.bubble")
                                .font(.system(size: 38))
                                .foregroundStyle(.white.opacity(0.5))
                            Text("Chưa có lời bài hát")
                                .font(.headline)
                                .foregroundStyle(.white.opacity(0.85))
                            Text("Bạn có thể thêm lời đồng bộ từ giao diện Web.")
                                .font(.caption)
                                .foregroundStyle(.white.opacity(0.55))
                        }
                        Spacer()
                    } else {
                        SyncedLyricsSingView(
                            lines: player.activeLyricLines,
                            activeIndex: player.activeLyricIndex
                        ) { targetMs in
                            player.seek(toMs: targetMs)
                        }
                    }
                } else if player.isShowingQueue {
                    VStack(alignment: .leading, spacing: 12) {
                        Text("Tiếp theo (\(player.queue.count) bài)")
                            .font(.headline)
                            .foregroundStyle(.white)
                            .padding(.horizontal, 24)

                        ScrollView {
                            LazyVStack(spacing: 8) {
                                ForEach(player.queue) { item in
                                    let active = item.id == player.currentTrack?.id
                                    Button {
                                        Task { await player.play(track: item, in: player.queue) }
                                    } label: {
                                        HStack(spacing: 12) {
                                            TrackArtworkThumb(seed: item.id, size: 42, cornerRadius: 8)
                                            VStack(alignment: .leading, spacing: 2) {
                                                Text(item.title)
                                                    .font(.subheadline.weight(.semibold))
                                                    .foregroundStyle(active ? theme.accentColor : .white)
                                                    .lineLimit(1)
                                                Text(item.artistSubtitle)
                                                    .font(.caption)
                                                    .foregroundStyle(.white.opacity(0.65))
                                                    .lineLimit(1)
                                            }
                                            Spacer()
                                            if active {
                                                LiveAudioWaveView(
                                                    isPlaying: player.isPlaying,
                                                    color: theme.accentColor,
                                                    barCount: 4,
                                                    height: 15,
                                                    barWidth: 2.4,
                                                    spacing: 2.0
                                                )
                                            }
                                        }
                                        .padding(.horizontal, 14)
                                        .padding(.vertical, 8)
                                        .background(
                                            active ? Color.white.opacity(0.14) : Color.white.opacity(0.05),
                                            in: RoundedRectangle(cornerRadius: 12, style: .continuous)
                                        )
                                    }
                                    .buttonStyle(.plain)
                                }
                            }
                            .padding(.horizontal, 24)
                        }
                    }
                } else {
                    Spacer()
                    TrackArtworkThumb(
                        seed: player.currentTrack?.id ?? 1,
                        size: 280,
                        cornerRadius: 28,
                        iconName: "music.note"
                    )
                    .shadow(color: .black.opacity(0.45), radius: 28, y: 16)
                    .scaleEffect(player.isPlaying ? 1.0 : 0.9)
                    .animation(.spring(response: 0.48, dampingFraction: 0.74), value: player.isPlaying)

                    LiveAudioWaveView(
                        isPlaying: player.isPlaying,
                        color: .white.opacity(0.88),
                        barCount: 15,
                        height: 22,
                        barWidth: 3.0,
                        spacing: 4.0
                    )
                    .padding(.top, 12)
                    Spacer()
                }

                // Track Metadata + Offline Download + Favorite
                HStack(alignment: .center, spacing: 14) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(player.currentTrack?.title ?? "Chưa chọn bài hát")
                            .font(.title3.bold())
                            .foregroundStyle(.white)
                            .lineLimit(1)

                        HStack(spacing: 8) {
                            Text(player.currentTrack?.artistSubtitle ?? "")
                                .font(.subheadline)
                                .foregroundStyle(.white.opacity(0.75))
                                .lineLimit(1)

                            if player.isLosslessActive {
                                Text("LOSSLESS")
                                    .font(.system(size: 10, weight: .bold))
                                    .tracking(0.6)
                                    .padding(.horizontal, 7)
                                    .padding(.vertical, 2.5)
                                    .background(.white.opacity(0.18), in: Capsule())
                                    .foregroundStyle(.white)
                            }
                        }
                    }

                    Spacer()

                    if let active = player.currentTrack {
                        Button {
                            Task { await player.toggleOfflineDownload(for: active) }
                        } label: {
                            Image(
                                systemName: player.downloadedTrackIds.contains(active.id)
                                    ? "arrow.down.circle.fill"
                                    : "arrow.down.circle"
                            )
                            .font(.title3)
                            .foregroundStyle(
                                player.downloadedTrackIds.contains(active.id)
                                    ? theme.accentColor
                                    : .white.opacity(0.85)
                            )
                        }

                        Button {
                            Task { await player.toggleFavorite(for: active) }
                        } label: {
                            Image(systemName: active.isFavorite ? "heart.fill" : "heart")
                                .font(.title3)
                                .foregroundStyle(active.isFavorite ? theme.accentColor : .white.opacity(0.85))
                        }
                    }
                }
                .padding(.horizontal, 28)

                // Timeline Scrubber
                VStack(spacing: 6) {
                    Slider(
                        value: Binding(
                            get: { Double(player.positionMs) },
                            set: { player.seek(toMs: Int($0)) }
                        ),
                        in: 0 ... Double(max(1, player.durationMs))
                    )
                    .tint(.white)

                    HStack {
                        Text(formatTime(ms: player.positionMs))
                        Spacer()
                        Text(formatTime(ms: player.durationMs))
                    }
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(.white.opacity(0.65))
                }
                .padding(.horizontal, 28)

                // Transport Controls
                HStack(spacing: 30) {
                    Button {
                        player.shuffleEnabled.toggle()
                    } label: {
                        Image(systemName: "shuffle")
                            .font(.headline)
                            .foregroundStyle(player.shuffleEnabled ? theme.accentColor : .white.opacity(0.65))
                    }

                    Button {
                        Task { await player.skipToPrevious() }
                    } label: {
                        Image(systemName: "backward.fill")
                            .font(.title2)
                    }

                    Button {
                        player.togglePlayPause()
                    } label: {
                        Image(systemName: player.isPlaying ? "pause.circle.fill" : "play.circle.fill")
                            .font(.system(size: 64))
                    }

                    Button {
                        Task { await player.skipToNext() }
                    } label: {
                        Image(systemName: "forward.fill")
                            .font(.title2)
                    }

                    Button {
                        let modes = RepeatMode.allCases
                        let nextIdx = ((modes.firstIndex(of: player.repeatMode) ?? 0) + 1) % modes.count
                        player.repeatMode = modes[nextIdx]
                    } label: {
                        Image(systemName: player.repeatMode == .one ? "repeat.1" : "repeat")
                            .font(.headline)
                            .foregroundStyle(player.repeatMode != .off ? theme.accentColor : .white.opacity(0.65))
                    }
                }
                .foregroundStyle(.white)

                // Bottom Utility Bar: Lyrics, Up Next & Dismiss
                HStack(spacing: 36) {
                    Button {
                        withAnimation(.spring) {
                            player.isShowingLyrics.toggle()
                            if player.isShowingLyrics { player.isShowingQueue = false }
                        }
                    } label: {
                        Label("Lời bài hát", systemImage: player.isShowingLyrics ? "quote.bubble.fill" : "quote.bubble")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(player.isShowingLyrics ? theme.accentColor : .white.opacity(0.85))
                    }

                    Button {
                        withAnimation(.spring) {
                            player.isShowingQueue.toggle()
                            if player.isShowingQueue { player.isShowingLyrics = false }
                        }
                    } label: {
                        Label("Tiếp theo", systemImage: "list.bullet")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(player.isShowingQueue ? theme.accentColor : .white.opacity(0.85))
                    }

                    Button {
                        dismiss()
                    } label: {
                        Label("Thu gọn", systemImage: "chevron.down")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(.white.opacity(0.8))
                    }
                }
                .padding(.bottom, 22)
            }
        }
    }

    private func formatTime(ms: Int) -> String {
        let totalSec = max(0, ms / 1000)
        return String(format: "%d:%02d", totalSec / 60, totalSec % 60)
    }
}
