import AudioEngineKit
import MusicAPI
import OfflineStoreKit
import PersonalMusicUI
import SwiftUI

@main
struct PersonalMusicApp: App {
    private let api: MusicAPIClient
    private let offlineStore: OfflineLibraryStore
    @State private var player: PlaybackController

    init() {
        #if DEBUG
        let defaultEndpoint = "http://localhost:8088"
        #else
        let defaultEndpoint = "https://api-be-music.thaonv.site"
        #endif
        let endpoint = ProcessInfo.processInfo.environment["PERSONAL_MUSIC_API_URL"]
            ?? defaultEndpoint
        let client = MusicAPIClient(baseURL: URL(string: endpoint)!)
        let store = OfflineLibraryStore()
        self.api = client
        self.offlineStore = store
        _player = State(initialValue: PlaybackController(apiClient: client, offlineStore: store))
    }

    var body: some Scene {
        WindowGroup {
            PersonalMusicRootView(player: player, api: api, offlineStore: offlineStore)
        }
    }
}
