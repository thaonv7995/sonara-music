import AudioEngineKit
import Foundation
import MusicAPI
import OfflineStoreKit
import PersonalMusicUI

@main
struct PersonalMusicKitSelfCheck {
    static func main() async throws {
        // 1. Synced LRC Binary-Search Verification
        let rawLrc = """
        [00:05.25] Ánh nắng chiều buông xuống
        [00:11.80] Tiếng nhạc vang nhẹ nhàng
        [00:19.00] Điệp khúc bắt đầu
        """
        let lines = LRCParser.parse(rawLrc)
        precondition(lines.count == 3 && lines[0].timeMs == 5_250, "LRC parse mismatch")
        precondition(LRCParser.activeLineIndex(in: lines, atMs: 2_000) == nil, "Pre-lyric index mismatch")
        precondition(LRCParser.activeLineIndex(in: lines, atMs: 8_400) == 0, "Active line 0 mismatch")
        precondition(LRCParser.activeLineIndex(in: lines, atMs: 19_000) == 2, "Active line 2 mismatch")

        // 2. CryptoKit SHA-256 Deduplication Hash Verification
        let sample = Data("personal-music-v2-lossless".utf8)
        let digest = sha256Hex(of: sample)
        precondition(digest.count == 64 && digest == sha256Hex(of: sample), "SHA-256 mismatch")

        // 3. EBU R128 Loudness Normalization Math Verification
        let hotGain = PlaybackController.computeLinearGain(loudnessLufs: -8.0, targetLufs: -14.0)
        precondition(hotGain < 0.55 && hotGain > 0.48, "Hot LUFS attenuation mismatch")
        precondition(
            PlaybackController.computeLinearGain(loudnessLufs: -18.0, targetLufs: -14.0) == 1.0,
            "Quiet dynamic LUFS gain mismatch"
        )

        // 4. OpenAPI v2 JSON Contract Decoding + Actor Offline Store Vietnamese Search & Outbox
        let apiJson = """
        {
          "id": 42,
          "ownerId": 1,
          "visibility": "shared",
          "title": "Chúng Ta Của Hiện Tại (ALAC Master)",
          "artists": [{"id": 7, "name": "Sơn Tùng M-TP", "role": "primary"}],
          "album": null,
          "genres": ["V-Pop"],
          "releaseYear": 2024,
          "durationMs": 285000,
          "status": "ready",
          "analysisStatus": "done",
          "sourceType": "upload",
          "artworkUrl": null,
          "blurhash": null,
          "isFavorite": true,
          "hasSyncedLyrics": true,
          "audioFeatures": {
            "bpm": 96.0,
            "musicalKey": "C major",
            "camelotKey": "8B",
            "loudnessLufs": -13.5,
            "energy": 0.65,
            "introEndSec": 10.0,
            "outroStartSec": 265.0,
            "waveformUrl": null,
            "hasStems": true
          },
          "createdAt": "2026-11-28T15:00:00Z"
        }
        """
        let sampleTrack = try JSONDecoder().decode(TrackSummary.self, from: Data(apiJson.utf8))

        let tempDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("pm2-ios-check-\(UUID().uuidString)", isDirectory: true)
        defer { try? FileManager.default.removeItem(at: tempDir) }

        let store = OfflineLibraryStore(storageDirectory: tempDir)
        await store.upsertTracks([sampleTrack])
        await store.enqueuePlayEvent(
            RecordPlayEventRequest(trackId: 42, durationPlayedMs: 240_000, completed: true)
        )

        let reloaded = OfflineLibraryStore(storageDirectory: tempDir)
        await reloaded.bootstrapFromDisk()
        let found = await reloaded.searchCachedTracks(query: "chung ta cua hien tai")
        precondition(found.count == 1 && found.first?.id == 42, "Vietnamese offline search mismatch")
        let pending = await reloaded.pendingOutboxCount()
        precondition(pending == 1, "Offline outbox persistence mismatch")

        print("✅ Swift 6 PersonalMusicKit native verification passed (4/4 checks)")
    }
}
