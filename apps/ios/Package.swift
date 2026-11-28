// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "PersonalMusicKit",
    platforms: [
        .iOS(.v18),
        .macOS(.v15),
    ],
    products: [
        .library(name: "MusicAPI", targets: ["MusicAPI"]),
        .library(name: "AudioEngineKit", targets: ["AudioEngineKit"]),
        .library(name: "OfflineStoreKit", targets: ["OfflineStoreKit"]),
        .library(name: "PersonalMusicUI", targets: ["PersonalMusicUI"]),
    ],
    targets: [
        .target(
            name: "MusicAPI",
            path: "Sources/MusicAPI"
        ),
        .target(
            name: "OfflineStoreKit",
            dependencies: ["MusicAPI"],
            path: "Sources/OfflineStoreKit"
        ),
        .target(
            name: "AudioEngineKit",
            dependencies: ["MusicAPI", "OfflineStoreKit"],
            path: "Sources/AudioEngineKit"
        ),
        .target(
            name: "PersonalMusicUI",
            dependencies: ["MusicAPI", "AudioEngineKit", "OfflineStoreKit"],
            path: "Sources/PersonalMusicUI"
        ),
        .executableTarget(
            name: "PersonalMusicKitSelfCheck",
            dependencies: ["MusicAPI", "AudioEngineKit", "OfflineStoreKit", "PersonalMusicUI"],
            path: "Sources/SelfCheck"
        ),
        .testTarget(
            name: "PersonalMusicKitTests",
            dependencies: ["MusicAPI", "AudioEngineKit", "OfflineStoreKit", "PersonalMusicUI"],
            path: "Tests/PersonalMusicKitTests"
        ),
    ]
)
