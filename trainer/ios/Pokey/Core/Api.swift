import Foundation

/// Answers what the page asks of `api/`: its questions to the tutor with the player's own key if there is one, and the rest
/// from the player's own copy of trainer/server if they have set one up. With neither, the page keeps to itself.
final class Api: NSObject, URLSessionDataDelegate {
    private let tutor: Tutor
    private let address: () -> URL?
    private var under: [Int: Reply] = [:]
    private lazy var session: URLSession = {
        // The sign-in cookie stays out here, where the page cannot read it.
        let c = URLSessionConfiguration.default
        c.urlCache = nil
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        c.timeoutIntervalForRequest = 90 // the server sends a sign of life every 15 seconds
        return URLSession(configuration: c, delegate: self, delegateQueue: .main)
    }()

    init(tutor: Tutor, server: @escaping () -> URL?) {
        self.tutor = tutor
        address = server
    }

    func answer(_ request: URLRequest, name: String, query: String?, _ reply: Reply) {
        if name == "tutor", tutor.ready { return tutor.answer(Self.body(of: request), reply) }
        guard let base = address() else { return reply.fail(404, "not_found", "No server is set.") }
        guard name.range(of: "^[a-z-]+$", options: .regularExpression) != nil,
              var to = URLComponents(url: base.appendingPathComponent("api/" + name), resolvingAgainstBaseURL: false) else { return reply.fail(404, "not_found", "There is nothing here.") }
        to.percentEncodedQuery = query
        var r = URLRequest(url: to.url!)
        r.httpMethod = request.httpMethod
        for h in ["Content-Type", "X-Pokey-User"] { r.setValue(request.value(forHTTPHeaderField: h), forHTTPHeaderField: h) }
        if request.httpMethod == "POST" {
            r.httpBody = Self.body(of: request)
            r.setValue(Self.origin(of: base), forHTTPHeaderField: "Origin")
        }
        let t = session.dataTask(with: r)
        under[t.taskIdentifier] = reply
        reply.onStop = { [weak self] in
            self?.under[t.taskIdentifier] = nil
            t.cancel()
        }
        t.resume()
    }

    static func body(of r: URLRequest) -> Data {
        if let b = r.httpBody { return b }
        guard let s = r.httpBodyStream else { return Data() }
        s.open()
        defer { s.close() }
        var out = Data(), buf = [UInt8](repeating: 0, count: 65536)
        while case let n = s.read(&buf, maxLength: buf.count), n > 0 { out.append(contentsOf: buf[..<n]) }
        return out
    }

    // MARK: the server's address

    static func origin(of u: URL) -> String { "\(u.scheme!)://\(u.host!.contains(":") ? "[\(u.host!)]" : u.host!)\(u.port.map { ":\($0)" } ?? "")" }

    /// An address as typed. Plain http only inside the home network, because the password would cross the internet in the open.
    static func server(from typed: String) -> Result<URL, History.Failure> {
        var t = typed.trimmingCharacters(in: .whitespacesAndNewlines)
        while t.hasSuffix("/") { t.removeLast() }
        if !t.contains("://") { t = (isNear(t.split(whereSeparator: { ":/".contains($0) }).first.map(String.init) ?? "") ? "http://" : "https://") + t }
        guard let u = URL(string: t), let host = u.host, !host.isEmpty, u.user == nil, u.query == nil, u.fragment == nil, ["http", "https"].contains(u.scheme) else {
            return .failure(.init(words: "That is not an address. It looks like https://pokey.example.com or 192.168.1.20:8080."))
        }
        if u.scheme == "http", !isNear(host) { return .failure(.init(words: "Use an https address. Plain http is only for a computer in your own home network.")) }
        return .success(u)
    }
    static func isNear(_ host: String) -> Bool {
        if host == "localhost" || host.hasSuffix(".local") { return true }
        let n = host.split(separator: ".", omittingEmptySubsequences: false).map { UInt8($0) }
        guard n.count == 4, !n.contains(nil) else { return false }
        return n[0] == 10 || n[0] == 127 || (n[0] == 192 && n[1] == 168) || (n[0] == 172 && (16...31).contains(n[1]!))
    }

    /// Forget the sign-in when the address changes or goes.
    func signOut(of server: URL?) {
        guard let server, let jar = session.configuration.httpCookieStorage else { return }
        jar.cookies(for: server.appendingPathComponent("api/"))?.forEach(jar.deleteCookie)
    }

    // MARK: passing answers on

    func urlSession(_ s: URLSession, task: URLSessionTask, willPerformHTTPRedirection r: HTTPURLResponse, newRequest: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil) // a password is never sent on to another address
    }
    func urlSession(_ s: URLSession, dataTask t: URLSessionDataTask, didReceive r: URLResponse, completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        let status = (r as? HTTPURLResponse)?.statusCode ?? 502
        // A redirect or a web page is some other site's answer, not the trainer's.
        if let reply = under[t.taskIdentifier], (300..<400).contains(status) {
            under[t.taskIdentifier] = nil
            reply.fail(502, "offline", "That address sends you somewhere else. Check it in Phone settings.")
            return completionHandler(.cancel)
        }
        under[t.taskIdentifier]?.begin(status, (r as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Type") ?? "application/json")
        completionHandler(.allow)
    }
    func urlSession(_ s: URLSession, dataTask t: URLSessionDataTask, didReceive data: Data) { under[t.taskIdentifier]?.send(data) }
    func urlSession(_ s: URLSession, task t: URLSessionTask, didCompleteWithError e: Error?) {
        guard let reply = under.removeValue(forKey: t.taskIdentifier) else { return }
        e == nil ? reply.end() : reply.broken()
    }
}
