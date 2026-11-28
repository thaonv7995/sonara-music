import SwiftUI

/// iOS 18 Native 3x3 Animated `MeshGradient` Ambient Backdrop synced with the active `AppTheme`.
/// Automatically pauses GPU animation when the app enters background or Low Power Mode.
public struct ThemeMeshBackground: View {
    public var theme: AppTheme
    public var accentSeed: Int
    @Environment(\.scenePhase) private var scenePhase

    public init(theme: AppTheme = .obsidian, accentSeed: Int = 1) {
        self.theme = theme
        self.accentSeed = accentSeed
    }

    private var shouldPauseAnimation: Bool {
        scenePhase != .active || ProcessInfo.processInfo.isLowPowerModeEnabled
    }

    public var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 20.0, paused: shouldPauseAnimation)) { timeline in
            let t = timeline.date.timeIntervalSinceReferenceDate
            let drift: Float = shouldPauseAnimation ? 0 : Float(sin(t * 0.4) * 0.07)

            MeshGradient(
                width: 3,
                height: 3,
                points: [
                    [0.0, 0.0], [0.5, 0.0], [1.0, 0.0],
                    [0.0, 0.5], [0.5 + drift, 0.5 - drift], [1.0, 0.5],
                    [0.0, 1.0], [0.5, 1.0], [1.0, 1.0],
                ],
                colors: palette()
            )
            .ignoresSafeArea()
        }
    }

    private func palette() -> [Color] {
        let seedOffset = Double((abs(accentSeed) % 5)) * 0.025
        let baseHue = fmod(theme.meshBaseHue + seedOffset, 1.0)
        let secondaryHue = fmod(baseHue + 0.09, 1.0)

        return [
            Color(hue: baseHue, saturation: 0.70, brightness: 0.22),
            Color(hue: secondaryHue, saturation: 0.62, brightness: 0.28),
            Color(hue: baseHue, saturation: 0.78, brightness: 0.16),
            Color(hue: secondaryHue, saturation: 0.72, brightness: 0.25),
            Color(hue: baseHue, saturation: 0.80, brightness: 0.36),
            Color(hue: secondaryHue, saturation: 0.68, brightness: 0.20),
            Color.black.opacity(0.95),
            Color(hue: baseHue, saturation: 0.55, brightness: 0.14),
            Color.black,
        ]
    }
}
