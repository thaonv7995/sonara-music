import AVFoundation
import Foundation

/// Native OS-level HLS CMAF Offline Downloader (`AVAssetDownloadURLSession`).
/// Downloads `.movpkg` HLS bundles (256k AAC or ALAC Lossless) directly via iOS background daemon
/// so offline playback works through standard `AVQueuePlayer` even without network.
public final class HLSOfflineAssetManager: NSObject, @unchecked Sendable {
    private let bookmarkKeyPrefix = "site.thaonv.music.hlsBookmark."
    private lazy var downloadSession: AVAssetDownloadURLSession = {
        let config = URLSessionConfiguration.background(
            withIdentifier: "site.thaonv.music.hls.offline.v2"
        )
        config.isDiscretionary = false
        config.sessionSendsLaunchEvents = true
        return AVAssetDownloadURLSession(
            configuration: config,
            assetDownloadDelegate: self,
            delegateQueue: .main
        )
    }()

    private var trackIdByTaskIdentifier: [Int: Int] = [:]

    public override init() {
        super.init()
    }

    public func localOfflineAsset(forTrackId trackId: Int) -> AVURLAsset? {
        guard let bookmarkData = UserDefaults.standard.data(forKey: bookmarkKeyPrefix + "\(trackId)") else {
            return nil
        }
        var isStale = false
        guard let localURL = try? URL(
            resolvingBookmarkData: bookmarkData,
            bookmarkDataIsStale: &isStale
        ), FileManager.default.fileExists(atPath: localURL.path) else {
            return nil
        }
        return AVURLAsset(url: localURL)
    }

    public func isDownloaded(trackId: Int) -> Bool {
        localOfflineAsset(forTrackId: trackId) != nil
    }

    public func downloadHLSStream(
        trackId: Int,
        title: String,
        hlsMasterURL: URL,
        preferLosslessALAC: Bool = false
    ) {
        let asset = AVURLAsset(url: hlsMasterURL)
        var options: [String: Any] = [:]
        if !preferLosslessALAC {
            options[AVAssetDownloadTaskMinimumRequiredMediaBitrateKey] = 256_000
        }
        guard let task = downloadSession.makeAssetDownloadTask(
            asset: asset,
            assetTitle: title,
            assetArtworkData: nil,
            options: options
        ) else {
            return
        }
        trackIdByTaskIdentifier[task.taskIdentifier] = trackId
        task.resume()
    }

    public func removeOfflineDownload(trackId: Int) {
        if let asset = localOfflineAsset(forTrackId: trackId) {
            try? FileManager.default.removeItem(at: asset.url)
        }
        UserDefaults.standard.removeObject(forKey: bookmarkKeyPrefix + "\(trackId)")
    }
}

extension HLSOfflineAssetManager: AVAssetDownloadDelegate {
    public func urlSession(
        _ session: URLSession,
        assetDownloadTask: AVAssetDownloadTask,
        didFinishDownloadingTo location: URL
    ) {
        guard let trackId = trackIdByTaskIdentifier.removeValue(forKey: assetDownloadTask.taskIdentifier),
              let bookmark = try? location.bookmarkData()
        else {
            return
        }
        UserDefaults.standard.set(bookmark, forKey: bookmarkKeyPrefix + "\(trackId)")
    }
}
