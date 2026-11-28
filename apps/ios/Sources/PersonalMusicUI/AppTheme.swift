import SwiftUI

/// Shared 5-Theme Design System mirrored 1:1 across Studio Web, Native iOS, and Browser Extension.
public enum AppTheme: String, CaseIterable, Identifiable, Sendable {
    case obsidian
    case emerald
    case midnight
    case vinyl
    case daylight

    public var id: String { rawValue }

    public var displayName: String {
        switch self {
        case .obsidian: return "Đêm sâu"
        case .emerald: return "Spotify Xanh"
        case .midnight: return "Xanh Đêm"
        case .vinyl: return "Đĩa Than Ấm"
        case .daylight: return "Ánh Sáng"
        }
    }

    public var subtitle: String {
        switch self {
        case .obsidian: return "Tối hiện đại · Đỏ Apple Music"
        case .emerald: return "Tối trầm · Xanh lá đặc trưng"
        case .midnight: return "Xanh thẫm · Tím chàm sâu lắng"
        case .vinyl: return "Nâu trầm · Vàng hổ phách ấm áp"
        case .daylight: return "Nền trắng tinh gọn · Ban ngày"
        }
    }

    public var colorScheme: ColorScheme {
        self == .daylight ? .light : .dark
    }

    public var accentColor: Color {
        switch self {
        case .obsidian: return Color(red: 0.98, green: 0.18, blue: 0.28)
        case .emerald: return Color(red: 0.12, green: 0.84, blue: 0.38)
        case .midnight: return Color(red: 0.39, green: 0.40, blue: 0.95)
        case .vinyl: return Color(red: 0.90, green: 0.66, blue: 0.24)
        case .daylight: return Color(red: 0.88, green: 0.11, blue: 0.28)
        }
    }

    public var canvasColor: Color {
        switch self {
        case .obsidian: return Color(red: 0.04, green: 0.04, blue: 0.05)
        case .emerald: return Color(red: 0.04, green: 0.05, blue: 0.04)
        case .midnight: return Color(red: 0.03, green: 0.04, blue: 0.08)
        case .vinyl: return Color(red: 0.07, green: 0.06, blue: 0.05)
        case .daylight: return Color(red: 0.96, green: 0.96, blue: 0.97)
        }
    }

    public var surfaceColor: Color {
        switch self {
        case .obsidian: return Color(red: 0.08, green: 0.08, blue: 0.10)
        case .emerald: return Color(red: 0.07, green: 0.10, blue: 0.08)
        case .midnight: return Color(red: 0.06, green: 0.09, blue: 0.16)
        case .vinyl: return Color(red: 0.12, green: 0.10, blue: 0.09)
        case .daylight: return Color.white
        }
    }

    public var meshBaseHue: Double {
        switch self {
        case .obsidian: return 0.97
        case .emerald: return 0.39
        case .midnight: return 0.66
        case .vinyl: return 0.10
        case .daylight: return 0.96
        }
    }

    public static func from(id: String) -> AppTheme {
        AppTheme(rawValue: id) ?? .obsidian
    }
}

/// Album artwork thumbnail showing real track cover art (when available) with a deterministic
/// colorful gradient fallback when no cover image is present.
public struct TrackArtworkThumb: View {
    public let seed: Int
    public let artworkURL: String?
    public let size: CGFloat
    public let cornerRadius: CGFloat
    public let iconName: String

    public init(
        seed: Int,
        artworkURL: String? = nil,
        size: CGFloat = 48,
        cornerRadius: CGFloat = 10,
        iconName: String = "music.note"
    ) {
        self.seed = seed
        self.artworkURL = artworkURL
        self.size = size
        self.cornerRadius = cornerRadius
        self.iconName = iconName
    }

    private static let pairs: [(Color, Color)] = [
        (Color(red: 0.98, green: 0.18, blue: 0.28), Color(red: 0.49, green: 0.23, blue: 0.93)),
        (Color(red: 0.05, green: 0.65, blue: 0.91), Color(red: 0.15, green: 0.39, blue: 0.92)),
        (Color(red: 0.06, green: 0.73, blue: 0.51), Color(red: 0.06, green: 0.46, blue: 0.43)),
        (Color(red: 0.96, green: 0.62, blue: 0.04), Color(red: 0.86, green: 0.15, blue: 0.15)),
        (Color(red: 0.93, green: 0.28, blue: 0.60), Color(red: 0.58, green: 0.20, blue: 0.92)),
        (Color(red: 0.39, green: 0.40, blue: 0.95), Color(red: 0.02, green: 0.71, blue: 0.83)),
    ]

    public var body: some View {
        let pair = Self.pairs[abs(seed) % Self.pairs.count]
        ZStack {
            LinearGradient(
                colors: [pair.0, pair.1],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )

            Image(systemName: iconName)
                .font(.system(size: size * 0.42, weight: .semibold))
                .foregroundStyle(.white.opacity(0.92))

            if let artworkURL, let url = URL(string: artworkURL) {
                AsyncImage(
                    url: url,
                    transaction: Transaction(animation: .easeInOut(duration: 0.28))
                ) { phase in
                    if case let .success(image) = phase {
                        image
                            .resizable()
                            .scaledToFill()
                            .transition(.opacity)
                    }
                }
            }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                .strokeBorder(
                    LinearGradient(
                        colors: [.white.opacity(0.22), .white.opacity(0.04)],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    ),
                    lineWidth: 0.75
                )
        )
        .shadow(color: pair.0.opacity(0.26), radius: size * 0.14, y: 4)
    }
}

/// Tactile Apple Music-style spring button feedback without needing `@State` macros.
public struct SonaraPressableButtonStyle: ButtonStyle {
    public var pressedScale: CGFloat

    public init(pressedScale: CGFloat = 0.95) {
        self.pressedScale = pressedScale
    }

    public func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? pressedScale : 1.0)
            .opacity(configuration.isPressed ? 0.88 : 1.0)
            .animation(.spring(response: 0.22, dampingFraction: 0.72), value: configuration.isPressed)
    }
}

/// Frosted floating status pill inspired by iOS 18 Dynamic Island / Apple Music feedback toasts.
public struct SonaraFloatingToast: View {
    public let message: String
    public let accentColor: Color
    public let onDismiss: () -> Void

    public init(message: String, accentColor: Color, onDismiss: @escaping () -> Void) {
        self.message = message
        self.accentColor = accentColor
        self.onDismiss = onDismiss
    }

    public var body: some View {
        HStack(spacing: 10) {
            Circle()
                .fill(accentColor)
                .frame(width: 8, height: 8)
            Text(message)
                .font(.caption.weight(.semibold))
                .foregroundStyle(.primary)
                .lineLimit(2)
            Spacer(minLength: 4)
            Button {
                onDismiss()
            } label: {
                Image(systemName: "xmark")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(.secondary)
                    .padding(5)
                    .background(Color.secondary.opacity(0.14), in: Circle())
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(.ultraThinMaterial, in: Capsule(style: .continuous))
        .overlay(
            Capsule(style: .continuous)
                .strokeBorder(accentColor.opacity(0.28), lineWidth: 0.8)
        )
        .shadow(color: .black.opacity(0.24), radius: 14, y: 6)
        .padding(.horizontal, 16)
    }
}

public func vietnameseTimeGreeting() -> String {
    let hour = Calendar.current.component(.hour, from: Date())
    if hour < 12 { return "Chào buổi sáng" }
    if hour < 18 { return "Chào buổi chiều" }
    return "Chào buổi tối"
}

/// Bespoke Sonara brand emblem: minimal soundwave bars + music note on a luminous gradient badge.
public struct SonaraBrandMark: View {
    public let theme: AppTheme
    public let size: CGFloat

    public init(theme: AppTheme = .obsidian, size: CGFloat = 72) {
        self.theme = theme
        self.size = size
    }

    public var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: size * 0.25, style: .continuous)
                .fill(
                    LinearGradient(
                        colors: [theme.accentColor, Color(red: 0.23, green: 0.06, blue: 0.22)],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                )
                .frame(width: size, height: size)
                .shadow(color: theme.accentColor.opacity(0.45), radius: size * 0.24, y: size * 0.1)

            HStack(alignment: .center, spacing: size * 0.04) {
                Image(systemName: "wave.3.left")
                    .font(.system(size: size * 0.24, weight: .bold))
                    .foregroundStyle(.white.opacity(0.9))
                Image(systemName: "music.note")
                    .font(.system(size: size * 0.42, weight: .bold))
                    .foregroundStyle(.white)
                Image(systemName: "wave.3.right")
                    .font(.system(size: size * 0.24, weight: .bold))
                    .foregroundStyle(.white.opacity(0.9))
            }
        }
    }
}

/// Smooth organic Apple Music / Dynamic Island-style live audio equalizer wave.
public struct LiveAudioWaveView: View {
    public let isPlaying: Bool
    public let color: Color
    public let barCount: Int
    public let height: CGFloat
    public let barWidth: CGFloat
    public let spacing: CGFloat

    public init(
        isPlaying: Bool,
        color: Color,
        barCount: Int = 5,
        height: CGFloat = 18,
        barWidth: CGFloat = 2.8,
        spacing: CGFloat = 2.4
    ) {
        self.isPlaying = isPlaying
        self.color = color
        self.barCount = barCount
        self.height = height
        self.barWidth = barWidth
        self.spacing = spacing
    }

    public var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 30.0, paused: !isPlaying)) { timeline in
            let t = timeline.date.timeIntervalSinceReferenceDate
            HStack(alignment: .center, spacing: spacing) {
                ForEach(0 ..< barCount, id: \.self) { index in
                    Capsule(style: .continuous)
                        .fill(
                            LinearGradient(
                                colors: [color, color.opacity(0.6)],
                                startPoint: .top,
                                endPoint: .bottom
                            )
                        )
                        .frame(width: barWidth, height: barHeight(for: index, at: t))
                }
            }
            .frame(height: height)
            .animation(.easeOut(duration: 0.22), value: isPlaying)
        }
    }

    private func barHeight(for index: Int, at time: TimeInterval) -> CGFloat {
        let minH = max(3.0, height * 0.22)
        guard isPlaying else { return minH }
        let idx = Double(index)
        let primary = sin(time * (5.2 + idx * 0.75) + idx * 1.35)
        let harmonic = cos(time * (3.1 + idx * 0.45) - idx * 0.9)
        let normalized = (primary * 0.62 + harmonic * 0.38 + 1.0) / 2.0
        // Slight bell envelope so middle bars peak taller than outer edges
        let centerDist = abs(idx - Double(barCount - 1) / 2.0) / max(1.0, Double(barCount) / 2.0)
        let envelope = 1.0 - centerDist * 0.28
        return minH + (height - minH) * CGFloat(max(0.08, min(1.0, normalized * envelope)))
    }
}
