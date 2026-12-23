import Foundation
import WebKit

/// The web view's set-up and what the page may ask of the app. Shared by the iPhone app and the test program for the Mac.
final class Page: NSObject, WKScriptMessageHandler {
    let history: History
    let tutor: Tutor
    let api: Api
    private let notes: UserDefaults
    private let root: URL
    private(set) lazy var site = Site(root: root, api: api) { [unowned self] in start() }

    var onOpen: (() -> Void)?
    var onTap: (() -> Void)?
    var onFeel: ((String) -> Void)?
    var onProblem: ((String) -> Void)?

    init(files: URL, data: URL, keys: KeyStore, notes: UserDefaults, endpoint: URL? = nil) throws {
        root = files
        self.notes = notes
        history = try History(folder: data, rules: files.appendingPathComponent("js/join.js"))
        let spending = Spending(notes)
        tutor = endpoint.map { Tutor(keys: keys, spending: spending, endpoint: $0) } ?? Tutor(keys: keys, spending: spending)
        api = Api(tutor: tutor) { notes.string(forKey: "server").flatMap(URL.init) }
    }

    var server: URL? {
        get { notes.string(forKey: "server").flatMap(URL.init) }
        set {
            if newValue != server { api.signOut(of: server) }
            notes.set(newValue?.absoluteString, forKey: "server")
        }
    }

    func configuration() -> WKWebViewConfiguration {
        let c = WKWebViewConfiguration()
        c.setURLSchemeHandler(site, forURLScheme: Site.scheme)
        c.userContentController.add(self, name: "pokey")
        c.userContentController.addUserScript(WKUserScript(source: Self.bridge, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        c.websiteDataStore = .default() // the solver's own cache of flops; nothing in there is missed if iOS clears it
        return c
    }
    private static let bridge: String = {
        guard let u = Bundle.main.url(forResource: "bridge", withExtension: "js"), let s = try? String(contentsOf: u, encoding: .utf8) else { fatalError("bridge.js is not in the app") }
        return s
    }()

    /// What the page needs before its first line runs. It learns that there is a key, never the key.
    private func start() -> Data {
        let items: [String: String]
        do { items = try history.all() } catch {
            onProblem?(error.localizedDescription)
            return Data() // the page stops here instead of starting over with an empty history
        }
        let v: [String: Any] = ["items": items, "tutor": tutor.ready, "server": server != nil]
        return (try? JSONSerialization.data(withJSONObject: v)) ?? Data()
    }

    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == Site.scheme, let m = message.body as? [String: Any] else { return }
        do {
            if let name = m["set"] as? String, let value = m["value"] as? String { try history.set(name, value) }
            else if let name = m["drop"] as? String { try history.drop(name) }
            else if m["open"] != nil { onOpen?() }
            else if m["tap"] != nil { onTap?() }
            else if let how = m["feel"] as? String { onFeel?(how) }
        } catch { onProblem?("Your last hands could not be saved on the phone. \(error.localizedDescription)") }
    }
}
