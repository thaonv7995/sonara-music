import AudioEngineKit
import MusicAPI
import OfflineStoreKit
import PersonalMusicUI
import SwiftUI

/// Shared main-actor bridge so CarPlay and the primary iOS UI drive the exact same PlaybackController.
@MainActor
enum SonaraAppBridge {
    static var sharedPlayer: PlaybackController?
}

@main
struct PersonalMusicApp: App {
    private let api: MusicAPIClient
    private let offlineStore: OfflineLibraryStore
    @State private var player: PlaybackController

    init() {
        #if DEBUG
        let defaultEndpoint = "http://192.168.1.161:22795"
        #else
        let defaultEndpoint = "https://api-be-music.thaonv.site"
        #endif
        let saved = SonaraSharedDefaults.savedServerURL()?
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let endpoint = (saved?.isEmpty == false ? saved : nil)
            ?? ProcessInfo.processInfo.environment["PERSONAL_MUSIC_API_URL"]
            ?? defaultEndpoint
        let client = MusicAPIClient(baseURL: URL(string: endpoint) ?? URL(string: defaultEndpoint)!)
        let store = OfflineLibraryStore()
        let controller = PlaybackController(apiClient: client, offlineStore: store)
        self.api = client
        self.offlineStore = store
        SonaraAppBridge.sharedPlayer = controller
        _player = State(initialValue: controller)
    }

    var body: some Scene {
        WindowGroup {
            PersonalMusicRootView(player: player, api: api, offlineStore: offlineStore)
        }
    }
}
