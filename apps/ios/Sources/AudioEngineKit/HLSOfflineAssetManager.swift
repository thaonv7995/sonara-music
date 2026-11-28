import AVFoundation
import Foundation

/// Native OS-level HLS CMAF Offline Downloader (`AVAssetDownloadURLSession`).
/// Downloads `.movpkg` HLS bundles (256k AAC or ALAC Lossless) directly via iOS background daemon
/// with real-time progress reporting and verified completion callbacks.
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
    private var activeTaskByTrackId: [Int: AVAssetDownloadTask] = [:]

    public var onDownloadProgress: (@MainActor @Sendable (Int, Double) -> Void)?
    public var onDownloadFinished: (@MainActor @Sendable (Int) -> Void)?
    public var onDownloadFailed: (@MainActor @Sendable (Int, String) -> Void)?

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

    public func isDownloading(trackId: Int) -> Bool {
        activeTaskByTrackId[trackId] != nil
    }

    public func downloadHLSStream(
        trackId: Int,
        title: String,
        hlsMasterURL: URL,
        preferLosslessALAC: Bool = false
    ) {
        if activeTaskByTrackId[trackId] != nil { return }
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
        activeTaskByTrackId[trackId] = task
        task.resume()
    }

    public func cancelDownload(trackId: Int) {
        if let task = activeTaskByTrackId.removeValue(forKey: trackId) {
            trackIdByTaskIdentifier.removeValue(forKey: task.taskIdentifier)
            task.cancel()
        }
    }

    public func removeOfflineDownload(trackId: Int) {
        cancelDownload(trackId: trackId)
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
        didLoad timeRange: CMTimeRange,
        totalTimeRangesLoaded loadedTimeRanges: [NSValue],
        timeRangeExpectedToLoad: CMTimeRange
    ) {
        guard let trackId = trackIdByTaskIdentifier[assetDownloadTask.taskIdentifier] else { return }
        let expected = CMTimeGetSeconds(timeRangeExpectedToLoad.duration)
        guard expected.isFinite && expected > 0 else { return }
        var loaded: Double = 0
        for value in loadedTimeRanges {
            let sec = CMTimeGetSeconds(value.timeRangeValue.duration)
            if sec.isFinite && sec > 0 { loaded += sec }
        }
        let ratio = min(0.99, max(0.02, loaded / expected))
        let cb = onDownloadProgress
        Task { @MainActor in
            cb?(trackId, ratio)
        }
    }

    public func urlSession(
        _ session: URLSession,
        assetDownloadTask: AVAssetDownloadTask,
        didFinishDownloadingTo location: URL
    ) {
        guard let trackId = trackIdByTaskIdentifier.removeValue(forKey: assetDownloadTask.taskIdentifier) else {
            return
        }
        activeTaskByTrackId.removeValue(forKey: trackId)
        guard let bookmark = try? location.bookmarkData() else { return }
        UserDefaults.standard.set(bookmark, forKey: bookmarkKeyPrefix + "\(trackId)")
        let cb = onDownloadFinished
        Task { @MainActor in
            cb?(trackId)
        }
    }

    public func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        didCompleteWithError error: (any Error)?
    ) {
        guard let error,
              let trackId = trackIdByTaskIdentifier.removeValue(forKey: task.taskIdentifier)
        else {
            return
        }
        activeTaskByTrackId.removeValue(forKey: trackId)
        let message = error.localizedDescription
        let cb = onDownloadFailed
        Task { @MainActor in
            cb?(trackId, message)
        }
    }
}
