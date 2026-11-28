import MusicAPI
import SwiftUI

/// Apple Music-style Sing Synced Lyrics View:
/// - Spring-animated auto-centering on active line
/// - Distance-based Gaussian blur & opacity falloff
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
                LazyVStack(alignment: .leading, spacing: 22) {
                    ForEach(Array(lines.enumerated()), id: \.element.id) { index, line in
                        let isCurrent = index == activeIndex
                        let distance = abs(index - (activeIndex ?? 0))

                        Button {
                            onSeekToMs(line.timeMs)
                        } label: {
                            Text(line.text.isEmpty ? "•••" : line.text)
                                .font(.system(size: isCurrent ? 30 : 24, weight: .bold, design: .rounded))
                                .foregroundStyle(.white.opacity(isCurrent ? 1.0 : max(0.28, 0.72 - Double(distance) * 0.12)))
                                .blur(radius: isCurrent ? 0 : min(4.0, CGFloat(distance) * 0.85))
                                .scaleEffect(isCurrent ? 1.02 : 0.96, anchor: .leading)
                                .multilineTextAlignment(.leading)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .animation(.spring(response: 0.42, dampingFraction: 0.82), value: activeIndex)
                        }
                        .buttonStyle(.plain)
                        .id(line.id)
                    }
                }
                .padding(.horizontal, 28)
                .padding(.vertical, 64)
            }
            .onChange(of: activeIndex) { _, newIdx in
                guard let newIdx, lines.indices.contains(newIdx) else { return }
                withAnimation(.spring(response: 0.45, dampingFraction: 0.85)) {
                    proxy.scrollTo(lines[newIdx].id, anchor: .center)
                }
            }
        }
    }
}
