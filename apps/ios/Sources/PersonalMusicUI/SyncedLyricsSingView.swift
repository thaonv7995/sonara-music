import MusicAPI
import SwiftUI

/// Apple Music-style Sing Synced Lyrics View:
/// - Spring-animated auto-centering on active line
/// - Distance-based Gaussian blur, subtle top/bottom edge fade mask & luminous active glow
/// - Tap any line to seek immediately to that millisecond
public struct SyncedLyricsSingView: View {
    public let lines: [LyricLine]
    public let activeIndex: Int?
    public let onSeekToMs: (Int) -> Void

    public init(
        lines: [LyricLine],
        activeIndex: Int?,
        onSeekToMs: @escaping (Int) -> Void
    ) {
        self.lines = lines
        self.activeIndex = activeIndex
        self.onSeekToMs = onSeekToMs
    }

    public var body: some View {
        ScrollViewReader { proxy in
            ScrollView(showsIndicators: false) {
                LazyVStack(alignment: .leading, spacing: 24) {
                    ForEach(Array(lines.enumerated()), id: \.element.id) { index, line in
                        let isCurrent = index == activeIndex
                        let distance = abs(index - (activeIndex ?? 0))

                        Button {
                            onSeekToMs(line.timeMs)
                        } label: {
                            Text(line.text.isEmpty ? "•••" : line.text)
                                .font(.system(size: isCurrent ? 30 : 23, weight: .bold, design: .rounded))
                                .foregroundStyle(
                                    .white.opacity(
                                        isCurrent ? 1.0 : max(0.26, 0.70 - Double(distance) * 0.13)
                                    )
                                )
                                .shadow(
                                    color: isCurrent ? .white.opacity(0.32) : .clear,
                                    radius: isCurrent ? 14 : 0
                                )
                                .blur(radius: isCurrent ? 0 : min(3.8, CGFloat(distance) * 0.85))
                                .scaleEffect(isCurrent ? 1.03 : 0.96, anchor: .leading)
                                .multilineTextAlignment(.leading)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .animation(.spring(response: 0.42, dampingFraction: 0.82), value: activeIndex)
                        }
                        .buttonStyle(SonaraPressableButtonStyle(pressedScale: 0.98))
                        .id(line.id)
                    }
                }
                .padding(.horizontal, 28)
                .padding(.vertical, 72)
            }
            .mask(
                LinearGradient(
                    stops: [
                        .init(color: .clear, location: 0.0),
                        .init(color: .black, location: 0.10),
                        .init(color: .black, location: 0.88),
                        .init(color: .clear, location: 1.0),
                    ],
                    startPoint: .top,
                    endPoint: .bottom
                )
            )
            .onChange(of: activeIndex) { _, newIdx in
                guard let newIdx, lines.indices.contains(newIdx) else { return }
                withAnimation(.spring(response: 0.45, dampingFraction: 0.84)) {
                    proxy.scrollTo(lines[newIdx].id, anchor: .center)
                }
            }
        }
    }
}
