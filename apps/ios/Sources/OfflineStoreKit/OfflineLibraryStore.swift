import Foundation
import MusicAPI
import Network

/// Actor-isolated Offline Metadata Cache & Listening History Outbox.
/// Persists tracks, lyrics, and offline listening events on disk; automatically replays
/// queued `RecordPlayEventRequest` items when iPhone regains Wi-Fi / 5G connectivity.
public actor OfflineLibraryStore {
    private let storageDirectory: URL
    private var cachedTracks: [Int: TrackSummary] = [:]
    private var cachedLyrics: [Int: LyricDocument] = [:]
    private var pendingOutbox: [RecordPlayEventRequest] = []
    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()

    public init(storageDirectory: URL? = nil) {
        if let storageDirectory {
            self.storageDirectory = storageDirectory
        } else {
            let appSupport = FileManager.default.urls(
                for: .applicationSupportDirectory,
                in: .userDomainMask
            ).first ?? FileManager.default.temporaryDirectory
            self.storageDirectory = appSupport.appendingPathComponent("PersonalMusicV2Store", isDirectory: true)
        }
        try? FileManager.default.createDirectory(
            at: self.storageDirectory,
            withIntermediateDirectories: true
        )
    }

    public func bootstrapFromDisk() {
        if let data = try? Data(contentsOf: fileURL("tracks.json")),
           let tracks = try? decoder.decode([TrackSummary].self, from: data)
        {
            cachedTracks = Dictionary(uniqueKeysWithValues: tracks.map { ($0.id, $0) })
        }
        if let data = try? Data(contentsOf: fileURL("outbox.json")),
           let events = try? decoder.decode([RecordPlayEventRequest].self, from: data)
        {
            pendingOutbox = events
        }
    }

    public func upsertTracks(_ tracks: [TrackSummary]) {
        for track in tracks {
            cachedTracks[track.id] = track
        }
        persistTracks()
    }

    public func replaceTracks(_ tracks: [TrackSummary]) {
        cachedTracks = Dictionary(uniqueKeysWithValues: tracks.map { ($0.id, $0) })
        persistTracks()
    }

    public func removeTrack(trackId: Int) {
        cachedTracks.removeValue(forKey: trackId)
        cachedLyrics.removeValue(forKey: trackId)
        try? FileManager.default.removeItem(at: fileURL("lyrics_\(trackId).json"))
        persistTracks()
    }

    public func searchCachedTracks(query: String = "") -> [TrackSummary] {
        let all = cachedTracks.values.sorted { $0.id > $1.id }
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return all }
        let needle = trimmed.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: .current)
        return all.filter { track in
            let titleFolded = track.title.folding(
                options: [.diacriticInsensitive, .caseInsensitive],
                locale: .current
            )
            let artistFolded = track.artistSubtitle.folding(
                options: [.diacriticInsensitive, .caseInsensitive],
                locale: .current
            )
            return titleFolded.contains(needle) || artistFolded.contains(needle)
        }
    }

    public func cacheLyrics(_ doc: LyricDocument) {
        cachedLyrics[doc.trackId] = doc
        if let data = try? encoder.encode(doc) {
            try? data.write(to: fileURL("lyrics_\(doc.trackId).json"), options: .atomic)
        }
    }

    public func loadCachedLyrics(trackId: Int) -> LyricDocument? {
        if let mem = cachedLyrics[trackId] { return mem }
        guard let data = try? Data(contentsOf: fileURL("lyrics_\(trackId).json")),
              let doc = try? decoder.decode(LyricDocument.self, from: data)
        else {
            return nil
        }
        cachedLyrics[trackId] = doc
        return doc
    }

    // MARK: - Offline Play History Outbox

    public func enqueuePlayEvent(_ event: RecordPlayEventRequest) {
        pendingOutbox.append(event)
        persistOutbox()
    }

    public func pendingOutboxCount() -> Int {
        pendingOutbox.count
    }

    @discardableResult
    public func flushOutbox(using api: MusicAPIClient) async -> Int {
        guard !pendingOutbox.isEmpty else { return 0 }
        var remaining: [RecordPlayEventRequest] = []
        var sent = 0

        for event in pendingOutbox {
            do {
                try await api.recordPlayEvent(event)
                sent += 1
            } catch {
                remaining.append(event)
            }
        }

        pendingOutbox = remaining
        persistOutbox()
        return sent
    }

    private func fileURL(_ name: String) -> URL {
        storageDirectory.appendingPathComponent(name)
    }

    private func persistTracks() {
        if let data = try? encoder.encode(Array(cachedTracks.values)) {
            try? data.write(to: fileURL("tracks.json"), options: .atomic)
        }
    }

    private func persistOutbox() {
        if let data = try? encoder.encode(pendingOutbox) {
            try? data.write(to: fileURL("outbox.json"), options: .atomic)
        }
    }
}
