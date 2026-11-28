import Foundation
import Security

public protocol TokenVault: Sendable {
    func loadTokens() async -> (accessToken: String, refreshToken: String)?
    func saveTokens(accessToken: String, refreshToken: String) async
    func clearTokens() async
}

/// Shared App Group Keychain Vault so main iPhone app, CarPlay, Widgets, and iOS Share Extension
/// seamlessly share rotated JWT credentials.
public actor KeychainTokenVault: TokenVault {
    private let service: String
    private let accessGroup: String?

    public init(service: String = "site.thaonv.music.auth.v2", accessGroup: String? = nil) {
        self.service = service
        self.accessGroup = accessGroup
    }

    /// Ultra-fast synchronous Keychain presence check (< 0.2ms) used during app launch
    /// so SwiftUI renders the main library shell on frame 0 without flashing the login screen.
    public static func hasStoredSessionSync(
        service: String = "site.thaonv.music.auth.v2",
        accessGroup: String? = nil
    ) -> Bool {
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: "session_tokens",
            kSecReturnData as String: false,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        if let accessGroup {
            query[kSecAttrAccessGroup as String] = accessGroup
        }
        return SecItemCopyMatching(query as CFDictionary, nil) == errSecSuccess
    }

    public func loadTokens() -> (accessToken: String, refreshToken: String)? {
        guard let data = readData(account: "session_tokens"),
              let decoded = try? JSONDecoder().decode(StoredPair.self, from: data)
        else {
            return nil
        }
        return (decoded.accessToken, decoded.refreshToken)
    }

    public func saveTokens(accessToken: String, refreshToken: String) {
        let pair = StoredPair(accessToken: accessToken, refreshToken: refreshToken)
        guard let encoded = try? JSONEncoder().encode(pair) else { return }
        writeData(encoded, account: "session_tokens")
    }

    public func clearTokens() {
        let query = baseQuery(account: "session_tokens")
        SecItemDelete(query as CFDictionary)
    }

    private struct StoredPair: Codable {
        let accessToken: String
        let refreshToken: String
    }

    private func baseQuery(account: String) -> [String: Any] {
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        if let accessGroup {
            query[kSecAttrAccessGroup as String] = accessGroup
        }
        return query
    }

    private func readData(account: String) -> Data? {
        var query = baseQuery(account: account)
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        guard status == errSecSuccess else { return nil }
        return result as? Data
    }

    private func writeData(_ data: Data, account: String) {
        let query = baseQuery(account: account)
        SecItemDelete(query as CFDictionary)
        var attributes = query
        attributes[kSecValueData as String] = data
        attributes[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(attributes as CFDictionary, nil)
    }
}

public actor InMemoryTokenVault: TokenVault {
    private var pair: (String, String)?

    public init() {}

    public func loadTokens() -> (accessToken: String, refreshToken: String)? { pair }
    public func saveTokens(accessToken: String, refreshToken: String) {
        pair = (accessToken, refreshToken)
    }
    public func clearTokens() { pair = nil }
}
