#if canImport(UIKit)
import Foundation
import MusicAPI
import UIKit
import UniformTypeIdentifiers

/// iOS Share Extension ("Send YouTube / SoundCloud / Bandcamp link to Personal Music Server")
@MainActor
public final class ShareViewController: UIViewController {
    override public func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        handleSharedURL()
    }

    private func handleSharedURL() {
        guard let item = extensionContext?.inputItems.first as? NSExtensionItem,
              let provider = item.attachments?.first(where: {
                  $0.hasItemConformingToTypeIdentifier(UTType.url.identifier)
              })
        else {
            extensionContext?.completeRequest(returningItems: nil)
            return
        }

        _ = provider.loadObject(ofClass: URL.self) { [weak self] sharedURL, _ in
            let urlString = sharedURL?.absoluteString
            Task { @MainActor [weak self] in
                if let urlString {
                    #if DEBUG
                    let defaultEndpoint = "http://192.168.1.161:22795"
                    #else
                    let defaultEndpoint = "https://api-be-music.thaonv.site"
                    #endif
                    let endpoint = UserDefaults.standard.string(forKey: "pm_server_url") ?? defaultEndpoint
                    let api = MusicAPIClient(baseURL: URL(string: endpoint) ?? URL(string: defaultEndpoint)!)
                    _ = try? await api.ingestExternalLink(url: urlString)
                }
                self?.extensionContext?.completeRequest(returningItems: nil)
            }
        }
    }
}
#endif
