// Runs the trainer's page on this Mac in the same kind of web view, with the same Swift code as the iPhone app
// (Pokey/Core), and lets a test drive it. See run.mjs. Not part of the app.
//
//   PageTest WEB_FILES DATA_FOLDER WIDTH HEIGHT
//
// Reads one JSON command a line, answers with one JSON line. The key is a pretend one held in memory: no Keychain here.
import AppKit
import WebKit

final class PretendKey: KeyStore {
    var key: String?
    func read() -> String? { key }
    func write(_ k: String?) throws { key = k }
}

/// Settings in memory, so that a test leaves nothing in this Mac's preferences.
final class PretendNotes: UserDefaults {
    private var held: [String: Any] = [:]
    override func object(forKey k: String) -> Any? { held[k] }
    override func string(forKey k: String) -> String? { held[k] as? String }
    override func double(forKey k: String) -> Double { held[k] as? Double ?? 0 }
    override func set(_ v: Any?, forKey k: String) { held[k] = v }
    override func set(_ v: Double, forKey k: String) { held[k] = v }
}

func answer(_ v: [String: Any]) {
    FileHandle.standardOutput.write((try? JSONSerialization.data(withJSONObject: v, options: .fragmentsAllowed)) ?? Data("{\"error\":\"unreadable answer\"}".utf8))
    FileHandle.standardOutput.write(Data("\n".utf8))
}

final class Sheet: NSObject, URLSessionTaskDelegate {
    let scheme: String
    var back: ((URL?) -> Void)?
    var cookies: [String: String] = [:]
    init(_ s: String, _ b: @escaping (URL?) -> Void) { (scheme, back) = (s, b) }
    func end(_ u: URL?) { DispatchQueue.main.async { self.back?(u); self.back = nil } }
    func urlSession(_ s: URLSession, task: URLSessionTask, willPerformHTTPRedirection r: HTTPURLResponse, newRequest n: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        if n.url?.scheme == scheme { end(n.url); return completionHandler(nil) }
        // A browser sends a Lax cookie along when Google leads back to the site; URLSession by itself does not, so it is done by hand.
        if let c = r.value(forHTTPHeaderField: "Set-Cookie")?.split(separator: ";").first { cookies[r.url!.host!] = String(c) }
        var n = n
        n.httpShouldHandleCookies = false
        n.setValue(cookies[n.url!.host!], forHTTPHeaderField: "Cookie")
        completionHandler(n)
    }
}

final class Driver: NSObject, WKNavigationDelegate, WKUIDelegate {
    let page: Page, keys = PretendKey(), notes: UserDefaults
    let web: WKWebView, window: NSWindow
    var loaded: (() -> Void)?
    var log: [String] = [], outside: [String] = [], opened = 0, taps = 0, felt: [String] = [], ended = 0, sheets = 0, closes = false
    var most: [Int32: UInt64] = [:]

    init(_ a: [String]) throws {
        notes = PretendNotes()
        let end = ProcessInfo.processInfo.environment["PRETEND_CLAUDE"].flatMap(URL.init)
        // Without a pretend Claude, questions go nowhere: a test never reaches the real one.
        page = try Page(files: URL(fileURLWithPath: a[1]), data: URL(fileURLWithPath: a[2]), keys: keys, notes: notes, endpoint: end ?? URL(string: "http://127.0.0.1:9")!)
        let size = NSRect(x: 0, y: 0, width: Double(a[3])!, height: Double(a[4])!)
        web = WKWebView(frame: size, configuration: page.configuration())
        window = NSWindow(contentRect: size, styleMask: .borderless, backing: .buffered, defer: false)
        super.init()
        web.navigationDelegate = self
        web.uiDelegate = self
        window.contentView = web
        window.orderBack(nil)
        page.onOpen = { self.opened += 1 }
        page.onTap = { self.taps += 1 }
        page.onFeel = { self.felt.append($0) }
        page.onProblem = { self.log.append($0) }
        // Stands in for the phone's sign-in sheet: a browser with cookies of its own that stops at the app's scheme.
        page.api.browse = { url, scheme, back in
            self.sheets += 1
            if self.closes { return back(nil) }
            let s = Sheet(scheme, back)
            URLSession(configuration: .ephemeral, delegate: s, delegateQueue: .main).dataTask(with: url) { _, _, _ in s.end(nil) }.resume()
        }
        Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { _ in self.weigh() }
    }

    /// The memory iOS would count: the footprint of the page's own process.
    func weigh() {
        guard let pid = web.value(forKey: "_webProcessIdentifier") as? Int32, pid > 0 else { return }
        var r = rusage_info_v4()
        let ok = withUnsafeMutablePointer(to: &r) { p in p.withMemoryRebound(to: rusage_info_t?.self, capacity: 1) { proc_pid_rusage(pid, RUSAGE_INFO_V4, $0) } }
        if ok == 0 { most[pid] = max(most[pid] ?? 0, r.ri_phys_footprint); now = r.ri_phys_footprint }
    }
    var now: UInt64 = 0

    func webView(_ w: WKWebView, didFinish n: WKNavigation!) { loaded?(); loaded = nil }
    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { log.append(e.localizedDescription) }
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if a.request.url?.scheme == Site.scheme { return decisionHandler(.allow) }
        outside.append(a.request.url?.absoluteString ?? "")
        decisionHandler(.cancel)
    }
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        outside.append(a.request.url?.absoluteString ?? "")
        return nil
    }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) {
        ended += 1
        w.reload()
    }

    func run(_ c: [String: Any]) {
        switch c["do"] as? String {
        case "open", "reload":
            loaded = { answer(["ok": true]) }
            if c["do"] as? String == "open" { web.load(URLRequest(url: Site.home)) } else { web.reload() }
        case "back": // what a swipe from the edge does
            web.goBack()
            answer(["ok": true])
        case "js":
            web.callAsyncJavaScript(c["code"] as! String, in: nil, in: .page) { r in
                switch r {
                case .success(let v): answer(["ok": (v is NSNull) ? NSNull() : v])
                case .failure(let e): answer(["error": (e as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String ?? e.localizedDescription])
                }
            }
        case "picture":
            web.takeSnapshot(with: nil) { img, e in
                guard let t = img?.tiffRepresentation, let p = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]) else { return answer(["error": "\(String(describing: e))"]) }
                try? p.write(to: URL(fileURLWithPath: c["to"] as! String))
                answer(["ok": true])
            }
        case "size":
            window.setContentSize(NSSize(width: c["width"] as! Double, height: c["height"] as! Double))
            answer(["ok": true])
        case "dark":
            NSApp.appearance = NSAppearance(named: c["on"] as! Bool ? .darkAqua : .aqua)
            answer(["ok": true])
        case "key":
            keys.key = c["key"] as? String
            answer(["ok": true])
        case "closes": // the player closes the sign-in sheet
            closes = c["on"] as! Bool
            answer(["ok": sheets])
        case "limit":
            page.tutor.spending.limit = c["dollars"] as! Double
            answer(["ok": page.tutor.spending.dollars])
        case "server":
            guard let t = c["address"] as? String else { page.server = nil; return answer(["ok": NSNull()]) }
            switch Api.server(from: t) {
            case .success(let u): page.server = u; answer(["ok": u.absoluteString])
            case .failure(let e): answer(["error": e.words])
            }
        case "check": // is this address one the app would take?
            if case .success(let u) = Api.server(from: c["address"] as! String) { answer(["ok": u.absoluteString]) } else { answer(["ok": NSNull()]) }
        case "copyOut": answer(["ok": (try? page.history.copyOut()).map { String(decoding: $0, as: UTF8.self) } ?? NSNull()])
        case "copyIn":
            do { let r = try page.history.copyIn(Data((c["text"] as! String).utf8)); answer(["ok": [r.taken, r.kept]]) } catch { answer(["error": error.localizedDescription]) }
        case "crash": // what iOS does to a page that uses too much memory
            let pid = web.value(forKey: "_webProcessIdentifier") as! Int32
            loaded = { answer(["ok": true]) }
            kill(pid, SIGKILL)
        case "state":
            weigh()
            let c = web.themeColor?.usingColorSpace(.sRGB)
            answer(["ok": ["log": log, "outside": outside, "opened": opened, "taps": taps, "felt": felt, "canGoBack": web.canGoBack, "ended": ended, "mb": Double(now) / 1e6, "mostMb": Double(most.values.max() ?? 0) / 1e6,
                           "theme": c.map { [$0.redComponent, $0.greenComponent, $0.blueComponent].map { Int(($0 * 255).rounded()) } } ?? []] as [String: Any]])
            most = [:]
        default: answer(["error": "unknown command"])
        }
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let driver = try Driver(CommandLine.arguments)
Thread {
    while let line = readLine() {
        guard let c = (try? JSONSerialization.jsonObject(with: Data(line.utf8))) as? [String: Any] else { continue }
        DispatchQueue.main.async { driver.run(c) }
    }
    DispatchQueue.main.async { exit(0) }
}.start()
app.run()
