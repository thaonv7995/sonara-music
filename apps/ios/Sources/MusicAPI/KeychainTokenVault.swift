import Foundation
import Security

/// Shared defaults helper supporting an optional App Group suite (when enabled on paid Apple
/// Developer teams) while transparently falling back to `UserDefaults.standard`.
public enum SonaraSharedDefaults {
    public static let appGroupId = "group.site.thaonv.music.sonara"

    public static var suite: UserDefaults {
        UserDefaults(suiteName: appGroupId) ?? .standard
    }

    public static func savedServerURL() -> String? {
        if let grouped = UserDefaults(suiteName: appGroupId)?.string(forKey: "pm_server_url"),
           !grouped.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        {
            return grouped
        }
        return UserDefaults.standard.string(forKey: "pm_server_url")
    }

    public static func saveServerURL(_ url: String) {
        UserDefaults.standard.set(url, forKey: "pm_server_url")
        UserDefaults(suiteName: appGroupId)?.set(url, forKey: "pm_server_url")
    }
}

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

    /// Saves login credentials securely inside Apple Keychain when the user enables "Lưu thông tin đăng nhập".
    public static func saveRememberedCredentials(
        emailOrUsername: String,
        password: String,
        service: String = "site.thaonv.music.auth.v2",
        accessGroup: String? = nil
    ) {
        struct RememberedPair: Codable {
            let emailOrUsername: String
            let password: String
        }
        guard let encoded = try? JSONEncoder().encode(
            RememberedPair(emailOrUsername: emailOrUsername, password: password)
        ) else { return }

        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: "remembered_credentials",
        ]
        if let accessGroup {
            query[kSecAttrAccessGroup as String] = accessGroup
        }
        SecItemDelete(query as CFDictionary)
        query[kSecValueData as String] = encoded
        query[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(query as CFDictionary, nil)
    }

    public static func loadRememberedCredentials(
        service: String = "site.thaonv.music.auth.v2",
        accessGroup: String? = nil
    ) -> (emailOrUsername: String, password: String)? {
        struct RememberedPair: Codable {
            let emailOrUsername: String
            let password: String
        }
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: "remembered_credentials",
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        if let accessGroup {
            query[kSecAttrAccessGroup as String] = accessGroup
        }
        var result: AnyObject?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data,
              let decoded = try? JSONDecoder().decode(RememberedPair.self, from: data)
        else {
            return nil
        }
        return (decoded.emailOrUsername, decoded.password)
    }

    public static func clearRememberedCredentials(
        service: String = "site.thaonv.music.auth.v2",
        accessGroup: String? = nil
    ) {
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: "remembered_credentials",
        ]
        if let accessGroup {
            query[kSecAttrAccessGroup as String] = accessGroup
        }
        SecItemDelete(query as CFDictionary)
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
