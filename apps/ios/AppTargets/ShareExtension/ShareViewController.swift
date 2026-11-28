#if canImport(UIKit)
import Foundation
import MusicAPI
import UIKit
import UniformTypeIdentifiers

/// iOS Share Extension ("Lưu vào Sonara")
/// Supports both `UTType.url` (Safari, SoundCloud) and `UTType.plainText` (YouTube iOS app shares URLs inside text),
/// displays a concise visual confirmation banner, and reads the shared server endpoint via `SonaraSharedDefaults`.
@MainActor
public final class ShareViewController: UIViewController {
    private let statusLabel = UILabel()
    private let spinner = UIActivityIndicatorView(style: .medium)
    private var didStartHandling = false

    override public func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor.black.withAlphaComponent(0.45)

        let card = UIView()
        card.backgroundColor = UIColor.secondarySystemBackground
        card.layer.cornerRadius = 18
        card.translatesAutoresizingMaskIntoConstraints = false

        spinner.startAnimating()
        spinner.translatesAutoresizingMaskIntoConstraints = false

        statusLabel.text = "Đang lưu vào Sonara..."
        statusLabel.font = .systemFont(ofSize: 15, weight: .semibold)
        statusLabel.textAlignment = .center
        statusLabel.numberOfLines = 2
        statusLabel.translatesAutoresizingMaskIntoConstraints = false

        let stack = UIStackView(arrangedSubviews: [spinner, statusLabel])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 12
        stack.translatesAutoresizingMaskIntoConstraints = false

        card.addSubview(stack)
        view.addSubview(card)

        NSLayoutConstraint.activate([
            card.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            card.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            card.widthAnchor.constraint(lessThanOrEqualToConstant: 280),
            card.widthAnchor.constraint(greaterThanOrEqualToConstant: 210),
            stack.topAnchor.constraint(equalTo: card.topAnchor, constant: 20),
            stack.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -20),
            stack.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 18),
            stack.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -18),
        ])
    }

    override public func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !didStartHandling else { return }
        didStartHandling = true
        Task { await handleSharedContent() }
    }

    private func handleSharedContent() async {
        guard let urlString = await extractFirstURL() else {
            finish(message: "Không tìm thấy liên kết nhạc hợp lệ.")
            return
        }

        #if DEBUG
        let defaultEndpoint = "http://192.168.1.161:22795"
        #else
        let defaultEndpoint = "https://api-be-music.thaonv.site"
        #endif
        let endpoint = SonaraSharedDefaults.savedServerURL() ?? defaultEndpoint
        let api = MusicAPIClient(baseURL: URL(string: endpoint) ?? URL(string: defaultEndpoint)!)

        do {
            _ = try await api.ingestExternalLink(url: urlString)
            finish(message: "Đã lưu vào Sonara ✓")
        } catch MusicAPIError.unauthorized {
            finish(message: "Mở ứng dụng Sonara để đăng nhập trước.")
        } catch {
            finish(message: "Chưa thể lưu liên kết lúc này.")
        }
    }

    private func extractFirstURL() async -> String? {
        guard let items = extensionContext?.inputItems as? [NSExtensionItem] else { return nil }
        for item in items {
            for provider in item.attachments ?? [] {
                if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
                    if let url = await loadURL(from: provider) {
                        return url.absoluteString
                    }
                }
                if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
                    if let text = await loadText(from: provider),
                       let detected = firstHTTPURL(in: text)
                    {
                        return detected
                    }
                }
            }
        }
        return nil
    }

    private func loadURL(from provider: NSItemProvider) async -> URL? {
        await withCheckedContinuation { continuation in
            _ = provider.loadObject(ofClass: URL.self) { url, _ in
                continuation.resume(returning: url)
            }
        }
    }

    private func loadText(from provider: NSItemProvider) async -> String? {
        await withCheckedContinuation { continuation in
            _ = provider.loadObject(ofClass: NSString.self) { str, _ in
                continuation.resume(returning: str as? String)
            }
        }
    }

    private func firstHTTPURL(in text: String) -> String? {
        guard let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue) else {
            return nil
        }
        let range = NSRange(text.startIndex ..< text.endIndex, in: text)
        return detector.firstMatch(in: text, options: [], range: range)?.url?.absoluteString
    }

    private func finish(message: String) {
        spinner.stopAnimating()
        spinner.isHidden = true
        statusLabel.text = message
        Task { @MainActor [weak self] in
            try? await Task.sleep(for: .milliseconds(900))
            self?.extensionContext?.completeRequest(returningItems: nil)
        }
    }
}
#endif
