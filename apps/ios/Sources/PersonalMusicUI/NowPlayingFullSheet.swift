import AudioEngineKit
import AVKit
import MusicAPI
import SwiftUI

#if canImport(UIKit)
private struct AirPlayRoutePickerButton: UIViewRepresentable {
    func makeUIView(context: Context) -> AVRoutePickerView {
        let picker = AVRoutePickerView()
        picker.activeTintColor = UIColor.white
        picker.tintColor = UIColor.white.withAlphaComponent(0.85)
        picker.prioritizesVideoDevices = false
        return picker
    }

    func updateUIView(_ uiView: AVRoutePickerView, context: Context) {}
}
#endif

public struct NowPlayingFullSheet: View {
    @Bindable var player: PlaybackController
    @Environment(\.dismiss) private var dismiss

    public init(player: PlaybackController) {
        self.player = player
    }

    private var theme: AppTheme {
        AppTheme.from(id: player.selectedThemeId)
    }

    private var displayedPositionMs: Int {
        player.isScrubbing ? Int(player.scrubPositionMs) : player.positionMs
    }

    private var progressRatio: Double {
        guard player.durationMs > 0 else { return 0 }
        return min(1.0, max(0.0, Double(displayedPositionMs) / Double(player.durationMs)))
    }

    private var remainingMs: Int {
        max(0, player.durationMs - displayedPositionMs)
    }

    public var body: some View {
        ZStack {
            ThemeMeshBackground(theme: theme, accentSeed: player.currentTrack?.id ?? 1)
                .animation(.easeInOut(duration: 0.65), value: player.currentTrack?.id)

            VStack(spacing: 20) {
                Capsule()
                    .fill(.white.opacity(0.35))
                    .frame(width: 40, height: 5)
                    .padding(.top, 12)

                // Stage Area: Smooth spring transitions between Artwork / Lyrics / Queue
                ZStack {
                    if player.isShowingLyrics {
                        lyricsStage
                            .transition(
                                .asymmetric(
                                    insertion: .opacity.combined(with: .scale(scale: 0.96)),
                                    removal: .opacity.combined(with: .scale(scale: 0.98))
                                )
                            )
                    } else if player.isShowingQueue {
                        queueStage
                            .transition(
                                .asymmetric(
                                    insertion: .opacity.combined(with: .move(edge: .bottom)),
                                    removal: .opacity.combined(with: .scale(scale: 0.98))
                                )
                            )
                    } else {
                        artworkStage
                            .transition(
                                .asymmetric(
                                    insertion: .opacity.combined(with: .scale(scale: 0.95)),
                                    removal: .opacity.combined(with: .scale(scale: 0.97))
                                )
                            )
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .animation(.spring(response: 0.42, dampingFraction: 0.84), value: player.isShowingLyrics)
                .animation(.spring(response: 0.42, dampingFraction: 0.84), value: player.isShowingQueue)

                // Track Metadata + Quality Menu + Offline Download + Favorite
                HStack(alignment: .center, spacing: 14) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(player.currentTrack?.title ?? "Chưa chọn bài hát")
                            .font(.title3.bold())
                            .foregroundStyle(.white)
                            .lineLimit(1)
                            .id("title-\(player.currentTrack?.id ?? 0)")
                            .transition(.opacity)

                        HStack(spacing: 8) {
                            Text(player.currentTrack?.artistSubtitle ?? "")
                                .font(.subheadline)
                                .foregroundStyle(.white.opacity(0.75))
                                .lineLimit(1)

                            if let quality = player.activeQuality {
                                Menu {
                                    Section("Đang phát: \(quality.detail)") {
                                        ForEach(PreferredAudioQuality.allCases) { option in
                                            Button {
                                                player.setPreferredQuality(option)
                                                player.triggerHaptic(0)
                                            } label: {
                                                if player.preferredQuality == option {
                                                    Label(option.displayTitle, systemImage: "checkmark")
                                                } else {
                                                    Text(option.displayTitle)
                                                }
                                            }
                                        }
                                    }
                                } label: {
                                    HStack(spacing: 4) {
                                        Image(systemName: quality.isLossless ? "waveform.badge.magnifyingglass" : "waveform")
                                            .font(.system(size: 9, weight: .bold))
                                        Text(quality.badge.uppercased())
                                            .font(.system(size: 9.5, weight: .bold))
                                            .tracking(0.5)
                                    }
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 3)
                                    .background(
                                        quality.isLossless ? theme.accentColor.opacity(0.32) : Color.white.opacity(0.16),
                                        in: Capsule()
                                    )
                                    .overlay(
                                        Capsule().stroke(
                                            quality.isLossless ? theme.accentColor.opacity(0.7) : Color.white.opacity(0.22),
                                            lineWidth: 0.8
                                        )
                                    )
                                    .foregroundStyle(.white)
                                }
                            }
                        }
                    }
                    .animation(.easeInOut(duration: 0.25), value: player.currentTrack?.id)

                    Spacer()

                    if let active = player.currentTrack {
                        Button {
                            player.triggerHaptic(0)
                            Task { await player.toggleOfflineDownload(for: active) }
                        } label: {
                            if let progress = player.downloadingProgress[active.id] {
                                ZStack {
                                    Circle()
                                        .stroke(.white.opacity(0.25), lineWidth: 2.5)
                                        .frame(width: 24, height: 24)
                                    Circle()
                                        .trim(from: 0, to: progress)
                                        .stroke(theme.accentColor, style: StrokeStyle(lineWidth: 2.5, lineCap: .round))
                                        .rotationEffect(.degrees(-90))
                                        .frame(width: 24, height: 24)
                                        .animation(.linear(duration: 0.25), value: progress)
                                    Image(systemName: "stop.fill")
                                        .font(.system(size: 8))
                                        .foregroundStyle(.white)
                                }
                            } else {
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
                                .contentTransition(.symbolEffect(.replace))
                            }
                        }
                        .buttonStyle(SonaraPressableButtonStyle(pressedScale: 0.88))

                        Button {
                            player.triggerHaptic(1)
                            Task { await player.toggleFavorite(for: active) }
                        } label: {
                            Image(systemName: active.isFavorite ? "heart.fill" : "heart")
                                .font(.title3)
                                .foregroundStyle(active.isFavorite ? theme.accentColor : .white.opacity(0.85))
                                .contentTransition(.symbolEffect(.replace))
                                .scaleEffect(active.isFavorite ? 1.12 : 1.0)
                                .animation(.spring(response: 0.28, dampingFraction: 0.55), value: active.isFavorite)
                        }
                        .buttonStyle(SonaraPressableButtonStyle(pressedScale: 0.85))
                    }
                }
                .padding(.horizontal, 28)

                // Apple Music-style Elastic Scrubbing Bar (expands smoothly while dragging)
                VStack(spacing: 8) {
                    GeometryReader { geo in
                        let barHeight: CGFloat = player.isScrubbing ? 9.5 : 5.0
                        let filledWidth = max(barHeight, geo.size.width * progressRatio)

                        ZStack(alignment: .leading) {
                            Capsule(style: .continuous)
                                .fill(.white.opacity(player.isScrubbing ? 0.28 : 0.20))
                                .frame(height: barHeight)

                            Capsule(style: .continuous)
                                .fill(player.isScrubbing ? theme.accentColor : .white)
                                .frame(width: min(geo.size.width, filledWidth), height: barHeight)
                                .shadow(
                                    color: player.isScrubbing ? theme.accentColor.opacity(0.55) : .white.opacity(0.25),
                                    radius: player.isScrubbing ? 8 : 2
                                )
                        }
                        .frame(maxHeight: .infinity)
                        .contentShape(Rectangle())
                        .gesture(
                            DragGesture(minimumDistance: 0)
                                .onChanged { value in
                                    if !player.isScrubbing {
                                        player.isScrubbing = true
                                        player.triggerHaptic(0)
                                    }
                                    let clamped = min(max(0, value.location.x / max(1, geo.size.width)), 1)
                                    player.scrubPositionMs = clamped * Double(max(1, player.durationMs))
                                }
                                .onEnded { value in
                                    let clamped = min(max(0, value.location.x / max(1, geo.size.width)), 1)
                                    let targetMs = Int(clamped * Double(max(1, player.durationMs)))
                                    player.scrubPositionMs = Double(targetMs)
                                    player.isScrubbing = false
                                    player.seek(toMs: targetMs)
                                    player.triggerHaptic(0)
                                }
                        )
                        .animation(.spring(response: 0.24, dampingFraction: 0.78), value: player.isScrubbing)
                    }
                    .frame(height: 24)

                    HStack {
                        Text(formatTime(ms: displayedPositionMs))
                            .contentTransition(.numericText())
                        Spacer()
                        Text("-\(formatTime(ms: remainingMs))")
                            .contentTransition(.numericText())
                    }
                    .font(.caption.monospacedDigit().weight(player.isScrubbing ? .semibold : .regular))
                    .foregroundStyle(.white.opacity(player.isScrubbing ? 0.92 : 0.65))
                    .animation(.easeOut(duration: 0.16), value: player.isScrubbing)
                }
                .padding(.horizontal, 28)

                // Transport Controls with tactile spring & symbol morphing
                HStack(spacing: 30) {
                    Button {
                        withAnimation(.spring(response: 0.25, dampingFraction: 0.75)) {
                            player.shuffleEnabled.toggle()
                        }
                        player.triggerHaptic(0)
                    } label: {
                        VStack(spacing: 4) {
                            Image(systemName: "shuffle")
                                .font(.headline)
                            Circle()
                                .fill(player.shuffleEnabled ? theme.accentColor : .clear)
                                .frame(width: 4, height: 4)
                        }
                        .foregroundStyle(player.shuffleEnabled ? theme.accentColor : .white.opacity(0.65))
                    }
                    .buttonStyle(SonaraPressableButtonStyle(pressedScale: 0.88))

                    Button {
                        player.triggerHaptic(0)
                        Task { await player.skipToPrevious() }
                    } label: {
                        Image(systemName: "backward.fill")
                            .font(.title2)
                            .padding(6)
                    }
                    .buttonStyle(SonaraPressableButtonStyle(pressedScale: 0.86))

                    Button {
                        player.triggerHaptic(1)
                        player.togglePlayPause()
                    } label: {
                        Image(systemName: player.isPlaying ? "pause.circle.fill" : "play.circle.fill")
                            .font(.system(size: 66))
                            .contentTransition(.symbolEffect(.replace))
                            .shadow(
                                color: player.isPlaying ? theme.accentColor.opacity(0.35) : .black.opacity(0.25),
                                radius: 14,
                                y: 4
                            )
                    }
                    .buttonStyle(SonaraPressableButtonStyle(pressedScale: 0.90))

                    Button {
                        player.triggerHaptic(0)
                        Task { await player.skipToNext() }
                    } label: {
                        Image(systemName: "forward.fill")
                            .font(.title2)
                            .padding(6)
                    }
                    .buttonStyle(SonaraPressableButtonStyle(pressedScale: 0.86))

                    Button {
                        withAnimation(.spring(response: 0.25, dampingFraction: 0.75)) {
                            let modes = RepeatMode.allCases
                            let nextIdx = ((modes.firstIndex(of: player.repeatMode) ?? 0) + 1) % modes.count
                            player.repeatMode = modes[nextIdx]
                        }
                        player.triggerHaptic(0)
                    } label: {
                        VStack(spacing: 4) {
                            Image(systemName: player.repeatMode == .one ? "repeat.1" : "repeat")
                                .font(.headline)
                                .contentTransition(.symbolEffect(.replace))
                            Circle()
                                .fill(player.repeatMode != .off ? theme.accentColor : .clear)
                                .frame(width: 4, height: 4)
                        }
                        .foregroundStyle(player.repeatMode != .off ? theme.accentColor : .white.opacity(0.65))
                    }
                    .buttonStyle(SonaraPressableButtonStyle(pressedScale: 0.88))
                }
                .foregroundStyle(.white)

                // Bottom Utility Bar: Lyrics, AirPlay, Sleep Timer, Up Next & Dismiss
                HStack(spacing: 22) {
                    Button {
                        player.triggerHaptic(0)
                        withAnimation(.spring(response: 0.4, dampingFraction: 0.82)) {
                            player.isShowingLyrics.toggle()
                            if player.isShowingLyrics { player.isShowingQueue = false }
                        }
                    } label: {
                        VStack(spacing: 4) {
                            Image(systemName: player.isShowingLyrics ? "quote.bubble.fill" : "quote.bubble")
                                .font(.body)
                                .contentTransition(.symbolEffect(.replace))
                            Text("Lời")
                                .font(.caption2.weight(.semibold))
                        }
                        .foregroundStyle(player.isShowingLyrics ? theme.accentColor : .white.opacity(0.85))
                    }
                    .buttonStyle(SonaraPressableButtonStyle(pressedScale: 0.9))

                    #if canImport(UIKit)
                    VStack(spacing: 2) {
                        AirPlayRoutePickerButton()
                            .frame(width: 28, height: 22)
                        Text("AirPlay")
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(.white.opacity(0.85))
                    }
                    #endif

                    Menu {
                        ForEach(SleepTimerPreset.allCases) { preset in
                            Button {
                                player.setSleepTimer(preset)
                                player.triggerHaptic(0)
                            } label: {
                                if player.sleepTimerPreset == preset {
                                    Label(preset.displayTitle, systemImage: "checkmark")
                                } else {
                                    Text(preset.displayTitle)
                                }
                            }
                        }
                    } label: {
                        VStack(spacing: 4) {
                            Image(systemName: player.sleepTimerPreset == .off ? "moon" : "moon.fill")
                                .font(.body)
                                .contentTransition(.symbolEffect(.replace))
                            Text(sleepTimerBadgeLabel)
                                .font(.caption2.weight(.semibold))
                                .monospacedDigit()
                        }
                        .foregroundStyle(player.sleepTimerPreset != .off ? theme.accentColor : .white.opacity(0.85))
                    }

                    Button {
                        player.triggerHaptic(0)
                        withAnimation(.spring(response: 0.4, dampingFraction: 0.82)) {
                            player.isShowingQueue.toggle()
                            if player.isShowingQueue { player.isShowingLyrics = false }
                        }
                    } label: {
                        VStack(spacing: 4) {
                            Image(systemName: "list.bullet")
                                .font(.body)
                            Text("Tiếp theo")
                                .font(.caption2.weight(.semibold))
                        }
                        .foregroundStyle(player.isShowingQueue ? theme.accentColor : .white.opacity(0.85))
                    }
                    .buttonStyle(SonaraPressableButtonStyle(pressedScale: 0.9))

                    Button {
                        player.triggerHaptic(0)
                        dismiss()
                    } label: {
                        VStack(spacing: 4) {
                            Image(systemName: "chevron.down")
                                .font(.body)
                            Text("Thu gọn")
                                .font(.caption2.weight(.semibold))
                        }
                        .foregroundStyle(.white.opacity(0.8))
                    }
                    .buttonStyle(SonaraPressableButtonStyle(pressedScale: 0.9))
                }
                .padding(.bottom, 18)
            }
        }
        #if os(iOS)
        .presentationCornerRadius(34)
        .presentationDragIndicator(.hidden)
        #endif
    }

    // MARK: - Stage Subviews

    private var artworkStage: some View {
        VStack(spacing: 14) {
            Spacer(minLength: 4)
            TrackArtworkThumb(
                seed: player.currentTrack?.id ?? 1,
                artworkURL: player.currentTrack?.artworkUrl,
                size: 288,
                cornerRadius: 28,
                iconName: "music.note"
            )
            .id("art-\(player.currentTrack?.id ?? 0)")
            .transition(.opacity.combined(with: .scale(scale: 0.93)))
            .shadow(
                color: player.isPlaying ? theme.accentColor.opacity(0.32) : .black.opacity(0.45),
                radius: player.isPlaying ? 34 : 22,
                y: player.isPlaying ? 18 : 10
            )
            .scaleEffect(player.isPlaying ? 1.0 : 0.89)
            .animation(.spring(response: 0.48, dampingFraction: 0.72), value: player.isPlaying)
            .animation(.spring(response: 0.42, dampingFraction: 0.82), value: player.currentTrack?.id)

            LiveAudioWaveView(
                isPlaying: player.isPlaying,
                color: .white.opacity(0.88),
                barCount: 15,
                height: 22,
                barWidth: 3.0,
                spacing: 4.0
            )
            .padding(.top, 8)
            Spacer(minLength: 4)
        }
    }

    private var lyricsStage: some View {
        Group {
            if player.activeLyricLines.isEmpty {
                VStack(spacing: 10) {
                    Spacer()
                    Image(systemName: "quote.bubble")
                        .font(.system(size: 38))
                        .foregroundStyle(.white.opacity(0.5))
                    Text("Chưa có lời bài hát")
                        .font(.headline)
                        .foregroundStyle(.white.opacity(0.85))
                    Text("Bạn có thể thêm lời đồng bộ từ giao diện Web.")
                        .font(.caption)
                        .foregroundStyle(.white.opacity(0.55))
                    Spacer()
                }
            } else {
                SyncedLyricsSingView(
                    lines: player.activeLyricLines,
                    activeIndex: player.activeLyricIndex
                ) { targetMs in
                    player.triggerHaptic(0)
                    player.seek(toMs: targetMs)
                }
            }
        }
    }

    private var queueStage: some View {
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
                            player.triggerHaptic(0)
                            Task { await player.play(track: item, in: player.queue) }
                        } label: {
                            HStack(spacing: 12) {
                                TrackArtworkThumb(
                                    seed: item.id,
                                    artworkURL: item.artworkUrl,
                                    size: 42,
                                    cornerRadius: 8
                                )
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
                        .buttonStyle(SonaraPressableButtonStyle(pressedScale: 0.98))
                    }
                }
                .padding(.horizontal, 24)
            }
        }
    }

    private var sleepTimerBadgeLabel: String {
        switch player.sleepTimerPreset {
        case .off:
            return "Hẹn giờ"
        case .endOfTrack:
            return "Hết bài"
        default:
            let sec = player.sleepTimerRemainingSec
            return String(format: "%d:%02d", sec / 60, sec % 60)
        }
    }

    private func formatTime(ms: Int) -> String {
        let totalSec = max(0, ms / 1000)
        return String(format: "%d:%02d", totalSec / 60, totalSec % 60)
    }
}
