import SwiftUI

/// iOS 18 Native 3x3 Animated `MeshGradient` Ambient Backdrop
/// mirroring Apple Music's fluid living album-artwork background at 120Hz ProMotion.
public struct ThemeMeshBackground: View {
    public var accentSeed: Int

    public init(accentSeed: Int = 1) {
        self.accentSeed = accentSeed
    }

    public var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 30.0)) { timeline in
            let t = timeline.date.timeIntervalSinceReferenceDate
            let drift = Float(sin(t * 0.45) * 0.08)

            MeshGradient(
                width: 3,
                height: 3,
                points: [
                    [0.0, 0.0], [0.5, 0.0], [1.0, 0.0],
                    [0.0, 0.5], [0.5 + drift, 0.5 - drift], [1.0, 0.5],
                    [0.0, 1.0], [0.5, 1.0], [1.0, 1.0],
                ],
                colors: palette(for: accentSeed)
            )
            .ignoresSafeArea()
        }
    }

    private func palette(for seed: Int) -> [Color] {
        let hueBase = Double((abs(seed) * 47) % 360) / 360.0
        let secondaryHue = fmod(hueBase + 0.14, 1.0)
        return [
            Color(hue: hueBase, saturation: 0.72, brightness: 0.24),
            Color(hue: secondaryHue, saturation: 0.65, brightness: 0.32),
            Color(hue: hueBase, saturation: 0.80, brightness: 0.18),
            Color(hue: secondaryHue, saturation: 0.75, brightness: 0.28),
            Color(hue: hueBase, saturation: 0.85, brightness: 0.42),
            Color(hue: secondaryHue, saturation: 0.70, brightness: 0.22),
            Color.black.opacity(0.92),
            Color(hue: hueBase, saturation: 0.60, brightness: 0.16),
            Color.black,
        ]
    }
}
