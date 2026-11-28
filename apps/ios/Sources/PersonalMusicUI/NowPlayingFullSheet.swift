import AudioEngineKit
import MusicAPI
import SwiftUI

public struct NowPlayingFullSheet: View {
    @Bindable var player: PlaybackController
    @Environment(\.dismiss) private var dismiss

    public init(player: PlaybackController) {
        self.player = player
    }

    public var body: some View {
        ZStack {
            ThemeMeshBackground(accentSeed: player.currentTrack?.id ?? 1)

            VStack(spacing: 22) {
                Capsule()
                    .fill(.white.opacity(0.35))
                    .frame(width: 42, height: 5)
                    .padding(.top, 12)

                if player.isShowingLyrics, !player.activeLyricLines.isEmpty {
                    SyncedLyricsSingView(
                        lines: player.activeLyricLines,
                        activeIndex: player.activeLyricIndex
                    ) { targetMs in
                        player.seek(toMs: targetMs)
                    }
                } else {
                    Spacer()
                    RoundedRectangle(cornerRadius: 26, style: .continuous)
                        .fill(.ultraThinMaterial)
                        .overlay {
                            Image(systemName: "waveform.circle.fill")
                                .resizable()
                                .scaledToFit()
                                .padding(56)
                                .foregroundStyle(.white.opacity(0.88))
                        }
                        .frame(width: 290, height: 290)
                        .shadow(color: .black.opacity(0.45), radius: 28, y: 16)
                        .scaleEffect(player.isPlaying ? 1.0 : 0.88)
                        .animation(.spring(response: 0.5, dampingFraction: 0.72), value: player.isPlaying)
                    Spacer()
                }

                // Track Metadata + Favorite + Offline Actions
                HStack(alignment: .center, spacing: 12) {
                    VStack(alignment: .leading, spacing: 5) {
                        Text(player.currentTrack?.title ?? "Chưa chọn bài hát")
                            .font(.title3.bold())
                            .foregroundStyle(.white)
                            .lineLimit(1)

                        HStack(spacing: 8) {
                            Text(player.currentTrack?.artistSubtitle ?? "")
                                .font(.subheadline)
                                .foregroundStyle(.white.opacity(0.75))

                            if player.isLosslessActive {
                                Label("ALAC Lossless", systemImage: "waveform")
                                    .font(.caption2.weight(.semibold))
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 3)
                                    .background(.ultraThinMaterial, in: Capsule())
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
                            .foregroundStyle(.white.opacity(0.9))
                        }

                        Button {
                            Task { await player.toggleFavorite(for: active) }
                        } label: {
                            Image(systemName: active.isFavorite ? "heart.fill" : "heart")
                                .font(.title3)
                                .foregroundStyle(active.isFavorite ? .pink : .white.opacity(0.9))
                        }
                    }
                }
                .padding(.horizontal, 28)

                // Scrubber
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

                // Shuffle, Prev, Play/Pause, Next, Repeat
                HStack(spacing: 30) {
                    Button {
                        player.shuffleEnabled.toggle()
                    } label: {
                        Image(systemName: "shuffle")
                            .font(.headline)
                            .foregroundStyle(player.shuffleEnabled ? .pink : .white.opacity(0.65))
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
                            .font(.system(size: 66))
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
                            .foregroundStyle(player.repeatMode != .off ? .pink : .white.opacity(0.65))
                    }
                }
                .foregroundStyle(.white)

                // Sing Lyrics & Dismiss Queue Bar
                HStack(spacing: 48) {
                    Button {
                        withAnimation(.spring) { player.isShowingLyrics.toggle() }
                    } label: {
                        Label("Sing Lyrics", systemImage: player.isShowingLyrics ? "quote.bubble.fill" : "quote.bubble")
                            .font(.subheadline.weight(.semibold))
                    }

                    Button {
                        dismiss()
                    } label: {
                        Label("Đóng", systemImage: "chevron.down")
                            .font(.subheadline.weight(.semibold))
                    }
                }
                .foregroundStyle(.white.opacity(0.85))
                .padding(.bottom, 22)
            }
        }
    }

    private func formatTime(ms: Int) -> String {
        let totalSec = max(0, ms / 1000)
        return String(format: "%d:%02d", totalSec / 60, totalSec % 60)
    }
}
