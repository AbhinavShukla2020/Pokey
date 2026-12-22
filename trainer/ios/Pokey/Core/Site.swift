import Foundation
import WebKit

/// Gives the page its files, all from inside the app, under the made-up address pokey://app.
/// Requests to api/ go to `Api`; the page has no other way out, which the content policy below makes sure of.
final class Site: NSObject, WKURLSchemeHandler {
    static let scheme = "pokey"
    static let home = URL(string: "pokey://app/index.html")!

    private let root: URL
    private let api: Api
    private let start: () -> Data
    private var open: [ObjectIdentifier: Reply] = [:]

    init(root: URL, api: Api, start: @escaping () -> Data) {
        self.root = root.resolvingSymlinksInPath()
        self.api = api
        self.start = start
    }

    static let types = [
        "html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "mjs": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8",
        "json": "application/json; charset=utf-8", "webmanifest": "application/manifest+json; charset=utf-8", "svg": "image/svg+xml; charset=utf-8", "txt": "text/plain; charset=utf-8",
        "wasm": "application/wasm", "bin": "application/octet-stream", "png": "image/png", "jpg": "image/jpeg", "webp": "image/webp", "ico": "image/x-icon", "woff2": "font/woff2",
    ]
    private static let policy = [
        "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self'",
        "img-src 'self' data: blob:", "manifest-src 'self'", "connect-src 'self'", "base-uri 'none'", "form-action 'self'",
    ].joined(separator: "; ")

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let reply = Reply(task) { [weak self] in self?.open[ObjectIdentifier(task)] = nil }
        open[ObjectIdentifier(task)] = reply
        guard let url = task.request.url, url.host == "app" else { return reply.fail(404, "not_found", "There is nothing here.") }
        let path = url.path.isEmpty || url.path == "/" ? "/index.html" : url.path
        if path.hasPrefix("/api/") { return api.answer(task.request, name: String(path.dropFirst(5)), query: url.query, reply) }
        if path == "/native/start" { return reply.whole(200, "application/json", start()) }
        let file = root.appendingPathComponent(path).standardizedFileURL.resolvingSymlinksInPath()
        guard file.path.hasPrefix(root.path + "/"), let type = Self.types[file.pathExtension] else { return reply.fail(404, "not_found", "There is nothing here.") }
        DispatchQueue.global(qos: .userInitiated).async {
            let data = try? Data(contentsOf: file, options: .mappedIfSafe)
            DispatchQueue.main.async {
                guard let data else { return reply.fail(404, "not_found", "There is nothing here.") }
                reply.whole(200, type, data, ["Content-Security-Policy": Self.policy])
            }
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) { open.removeValue(forKey: ObjectIdentifier(task))?.stop() }
}

/// One answer on its way to the page. WebKit ends the app if a stopped request is answered, so every answer goes through here.
final class Reply {
    private var task: WKURLSchemeTask?
    private let done: () -> Void
    private(set) var began = false
    /// Called when the page gives up before the end.
    var onStop: (() -> Void)?

    init(_ task: WKURLSchemeTask, done: @escaping () -> Void) {
        self.task = task
        self.done = done
    }
    func begin(_ status: Int, _ type: String, _ headers: [String: String] = [:]) {
        guard let task, !began else { return }
        began = true
        var h = headers
        h["Content-Type"] = type
        h["Cache-Control"] = "no-store"
        h["X-Content-Type-Options"] = "nosniff"
        task.didReceive(HTTPURLResponse(url: task.request.url!, statusCode: status, httpVersion: "HTTP/1.1", headerFields: h)!)
    }
    func send(_ data: Data) { task?.didReceive(data) }
    func end() {
        guard let t = task else { return }
        task = nil
        t.didFinish()
        done()
    }
    func broken() {
        guard let t = task else { return }
        task = nil
        t.didFailWithError(URLError(.networkConnectionLost))
        done()
    }
    func stop() {
        task = nil
        onStop?()
    }
    func whole(_ status: Int, _ type: String, _ data: Data, _ headers: [String: String] = [:]) {
        begin(status, type, headers.merging(["Content-Length": String(data.count)]) { $1 })
        send(data)
        end()
    }
    /// The same shape the trainer's own server uses for errors.
    func fail(_ status: Int, _ code: String, _ words: String) {
        whole(status, "application/json", (try? JSONSerialization.data(withJSONObject: ["error": words, "code": code])) ?? Data())
    }
}
