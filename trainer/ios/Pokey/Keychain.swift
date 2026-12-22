import Foundation
import Security

/// The Claude key, in the iOS Keychain: readable only by this app, only while the phone is unlocked, and only on this phone.
/// It is in no backup that another phone could use, and it does not go to iCloud Keychain.
final class Keychain: KeyStore {
    private let item: [CFString: Any] = [
        kSecClass: kSecClassGenericPassword, kSecAttrService: "claude-api-key", kSecAttrAccount: "player", kSecAttrSynchronizable: false,
    ]

    func read() -> String? {
        var out: CFTypeRef?
        let ask = item.merging([kSecReturnData: true, kSecMatchLimit: kSecMatchLimitOne]) { $1 }
        guard SecItemCopyMatching(ask as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }

    func write(_ key: String?) throws {
        let gone = SecItemDelete(item as CFDictionary)
        guard gone == errSecSuccess || gone == errSecItemNotFound else { throw NSError(domain: NSOSStatusErrorDomain, code: Int(gone)) }
        guard let key else { return }
        let new = item.merging([kSecValueData: Data(key.utf8), kSecAttrAccessible: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]) { $1 }
        let done = SecItemAdd(new as CFDictionary, nil)
        guard done == errSecSuccess else { throw NSError(domain: NSOSStatusErrorDomain, code: Int(done)) }
    }
}
