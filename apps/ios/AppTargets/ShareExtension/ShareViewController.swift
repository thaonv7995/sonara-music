#if canImport(UIKit)
import Foundation
import MusicAPI
import Social
import UIKit
import UniformTypeIdentifiers

/// iOS Share Extension ("Send YouTube / SoundCloud / Bandcamp link to Personal Music Server")
public final class ShareViewController: UIViewController {
    override public func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        Task { await handleSharedURL() }
    }

    private func handleSharedURL() async {
        guard let item = extensionContext?.inputItems.first as? NSExtensionItem,
              let provider = item.attachments?.first(where: {
                  $0.hasItemConformingToTypeIdentifier(UTType.url.identifier)
              })
        else {
            extensionContext?.completeRequest(returningItems: nil)
            return
        }

        do {
            let itemData = try await provider.loadItem(forTypeIdentifier: UTType.url.identifier)
            if let sharedURL = itemData as? URL {
                let api = MusicAPIClient(
                    baseURL: URL(string: "https://api-be-music.thaonv.site")!,
                    tokenVault: KeychainTokenVault(accessGroup: "group.site.thaonv.music")
                )
                _ = try await api.ingestExternalLink(url: sharedURL.absoluteString)
            }
        } catch {
            // Gracefully finish extension lifecycle
        }
        extensionContext?.completeRequest(returningItems: nil)
    }
}
#endif
