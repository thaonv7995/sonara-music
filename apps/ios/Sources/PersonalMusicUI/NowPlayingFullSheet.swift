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

            VStack(spacing: 24) {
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
                    RoundedRectangle(cornerRadius: 24, style: .continuous)
                        .fill(.ultraThinMaterial)
                        .overlay {
                            Image(systemName: "waveform.circle.fill")
                                .resizable()
                                .scaledToFit()
                                .padding(56)
                                .foregroundStyle(.white.opacity(0.85))
                        }
                        .frame(width: 300, height: 300)
                        .shadow(color: .black.opacity(0.45), radius: 28, y: 16)
                        .scaleEffect(player.isPlaying ? 1.0 : 0.88)
                        .animation(.spring(response: 0.5, dampingFraction: 0.72), value: player.isPlaying)
                    Spacer()
                }

                // Track Info + Apple Lossless ALAC Badge
                VStack(spacing: 6) {
                    Text(player.currentTrack?.title ?? "Chưa chọn bài hát")
                        .font(.title2.bold())
                        .foregroundStyle(.white)
                        .lineLimit(1)

                    HStack(spacing: 8) {
                        Text(player.currentTrack?.artistSubtitle ?? "")
                            .font(.subheadline)
                            .foregroundStyle(.white.opacity(0.75))

                        if player.isLosslessActive {
                            Label("Lossless ALAC", systemImage: "waveform")
                                .font(.caption2.weight(.semibold))
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(.ultraThinMaterial, in: Capsule())
                                .foregroundStyle(.white)
                        }

                        if let camelot = player.currentTrack?.audioFeatures?.camelotKey,
                           let bpm = player.currentTrack?.audioFeatures?.bpm
                        {
                            Text("\(Int(bpm)) BPM • \(camelot)")
                                .font(.caption2.monospacedDigit())
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(.white.opacity(0.14), in: Capsule())
                                .foregroundStyle(.white.opacity(0.9))
                        }
                    }
                }
                .padding(.horizontal, 24)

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

                // Primary Transport Controls
                HStack(spacing: 44) {
                    Button {
                        player.seek(toMs: 0)
                    } label: {
                        Image(systemName: "backward.fill")
                            .font(.title)
                    }

                    Button {
                        player.togglePlayPause()
                    } label: {
                        Image(systemName: player.isPlaying ? "pause.circle.fill" : "play.circle.fill")
                            .font(.system(size: 68))
                    }

                    Button {
                        Task { await player.skipToNext() }
                    } label: {
                        Image(systemName: "forward.fill")
                            .font(.title)
                    }
                }
                .foregroundStyle(.white)

                // Bottom Mode Bar (Sing Lyrics & Dismiss)
                HStack(spacing: 48) {
                    Button {
                        withAnimation(.spring) { player.isShowingLyrics.toggle() }
                    } label: {
                        Label("Lyrics", systemImage: player.isShowingLyrics ? "quote.bubble.fill" : "quote.bubble")
                            .font(.subheadline.weight(.semibold))
                    }

                    Button {
                        dismiss()
                    } label: {
                        Label("Queue", systemImage: "list.bullet")
                            .font(.subheadline.weight(.semibold))
                    }
                }
                .foregroundStyle(.white.opacity(0.85))
                .padding(.bottom, 24)
            }
        }
    }

    private func formatTime(ms: Int) -> String {
        let totalSec = max(0, ms / 1000)
        return String(format: "%d:%02d", totalSec / 60, totalSec % 60)
    }
}
