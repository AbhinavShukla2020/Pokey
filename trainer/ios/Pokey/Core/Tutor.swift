import Foundation

/// Where the player's own Claude key is kept. On the phone that is the Keychain; tests use one in memory.
protocol KeyStore: AnyObject {
    func read() -> String?
    func write(_ key: String?) throws
}

/// Asks Claude with the player's own key. The page sends the conversation and gets the answer; the key never leaves this
/// file except to `api.anthropic.com`. Speaks the same way to the page as trainer/server/src/tutor.js, whose rules it follows.
final class Tutor: NSObject, URLSessionDataDelegate {
    static let model = "claude-opus-5-6"
    private static let maxTokens = 16000
    /// The same words as in trainer/server/src/tutor.js. They never change between requests, so they stay cached.
    private static let system = """
    You are the tutor inside Pokey, a no-limit hold'em trainer for one player who is learning to play closer to a solver.
    The first message of each conversation comes from the app: it says how to answer and gives the solver's facts about the hand. Later messages come from the player.
    Keep to poker, this app and learning. If asked for something unrelated, say in one sentence that you can only help with poker here.
    """

    private let keys: KeyStore
    let spending: Spending
    private let endpoint: URL
    private var under: [Int: Answer] = [:]
    private lazy var session: URLSession = {
        let c = URLSessionConfiguration.ephemeral // nothing about these requests is written down
        c.timeoutIntervalForRequest = 120
        c.timeoutIntervalForResource = 300
        c.httpCookieStorage = nil
        c.urlCache = nil
        return URLSession(configuration: c, delegate: self, delegateQueue: .main)
    }()

    /// `endpoint` is only ever another one in the tests.
    init(keys: KeyStore, spending: Spending, endpoint: URL = URL(string: "https://api.anthropic.com/v1/messages")!) {
        self.keys = keys
        self.spending = spending
        self.endpoint = endpoint
    }
    var ready: Bool { keys.read() != nil }
    func keep(_ key: String?) throws { try keys.write(key) }

    func answer(_ body: Data, _ reply: Reply) {
        guard let key = keys.read() else { return reply.fail(503, "no_key", "There is no Claude key on this phone.") }
        guard spending.left else { return reply.fail(429, "own_limit", "You have reached the monthly limit you set.") }
        guard body.count <= 512 * 1024 else { return reply.fail(413, "prompt_too_large", "This chat has grown too long.") }
        guard under.count < 3 else { return reply.fail(429, "rate_limited", "Wait for the other answer to finish first.") }
        guard let ask = Self.request(body) else { return reply.fail(400, "bad_request", "The conversation could not be read.") }
        var r = URLRequest(url: endpoint)
        r.httpMethod = "POST"
        r.setValue("application/json", forHTTPHeaderField: "content-type")
        r.setValue("2026-10-21", forHTTPHeaderField: "anthropic-version")
        // If a safety check declines a harmless question, another Claude model answers in the same call.
        r.setValue("server-side-fallback-2026-07-01", forHTTPHeaderField: "anthropic-beta")
        r.setValue(key, forHTTPHeaderField: "x-api-key")
        r.httpBody = ask
        let t = session.dataTask(with: r)
        let a = Answer(reply, spending, asked: body.count)
        under[t.taskIdentifier] = a
        reply.onStop = { [weak self] in
            self?.under[t.taskIdentifier] = nil
            a.stopped()
            t.cancel()
        }
        t.resume()
    }

    // MARK: the question

    /// What goes to Claude, or nil if the page sent something the tutor does not take.
    static func request(_ body: Data) -> Data? {
        guard let parts = pieces(body), let messages = parts["messages"],
              let list = (try? JSONSerialization.jsonObject(with: messages)) as? [[String: Any]], fine(list) else { return nil }
        let effort = parts["effort"].flatMap { (try? JSONSerialization.jsonObject(with: $0, options: .fragmentsAllowed)) as? String } ?? "medium"
        guard ["low", "medium", "high"].contains(effort) else { return nil }
        let text = String(decoding: (try? JSONSerialization.data(withJSONObject: system, options: .fragmentsAllowed)) ?? Data(), as: UTF8.self)
        var out = Data("""
        {"model":"\(model)","max_tokens":\(maxTokens),"stream":true,"thinking":{"type":"adaptive"},"output_config":{"effort":"\(effort)"},\
        "cache_control":{"type":"ephemeral"},"fallbacks":"default","system":\(text)
        """.utf8)
        if let tools = parts["tools"] {
            guard let t = (try? JSONSerialization.jsonObject(with: tools)) as? [[String: Any]], t.count <= 16,
                  t.allSatisfy({ Set($0.keys) == ["name", "description", "input_schema"] }) else { return nil }
            if !t.isEmpty { out += Data(",\"tools\":".utf8) + tools }
        }
        // The page's own bytes go on unchanged: reading and writing them again could alter what Claude wrote earlier,
        // which it checks, and would lose what is cached.
        return out + Data(",\"messages\":".utf8) + messages + Data("}".utf8)
    }

    /// Only what the app itself puts in a conversation: no files, links or paid extras.
    private static func fine(_ messages: [[String: Any]]) -> Bool {
        guard !messages.isEmpty, messages.count <= 400, messages.first?["role"] as? String == "user", messages.last?["role"] as? String == "user" else { return false }
        return messages.allSatisfy { m in
            guard let role = m["role"] as? String, Set(m.keys) == ["role", "content"] else { return false }
            if let s = m["content"] as? String { return !s.isEmpty }
            guard let blocks = m["content"] as? [[String: Any]], !blocks.isEmpty else { return false }
            let kinds = role == "user" ? ["text", "tool_result"] : role == "assistant" ? ["text", "thinking", "redacted_thinking", "tool_use", "fallback"] : []
            return blocks.allSatisfy { b in kinds.contains(b["type"] as? String ?? "") && b["cache_control"] == nil && (b["type"] as? String != "tool_result" || b["content"] is String) }
        }
    }

    /// The members of a JSON object as the bytes they were written in.
    static func pieces(_ data: Data) -> [String: Data]? {
        let b = [UInt8](data)
        guard (try? JSONSerialization.jsonObject(with: data)) is [String: Any] else { return nil } // from here on it is well formed
        var out: [String: Data] = [:]
        var depth = 0, inText = false, from = 0, name: String?
        var i = 0
        func close(_ end: Int) {
            if let n = name { out[n] = Data(b[from..<end]) }
            name = nil
        }
        while i < b.count {
            let c = b[i]
            if inText {
                if c == 0x5C { i += 1 } else if c == 0x22 { inText = false }
            } else {
                switch c {
                case 0x22: inText = true
                case 0x7B, 0x5B:
                    depth += 1
                    if depth == 1 { from = i + 1 }
                case 0x7D, 0x5D:
                    depth -= 1
                    if depth == 0 { close(i) }
                case 0x2C where depth == 1:
                    close(i)
                    from = i + 1
                case 0x3A where depth == 1:
                    name = (try? JSONSerialization.jsonObject(with: Data(b[from..<i]), options: .fragmentsAllowed)) as? String
                    from = i + 1
                default: break
                }
            }
            i += 1
        }
        return out
    }

    // MARK: the answer

    func urlSession(_ s: URLSession, task: URLSessionTask, willPerformHTTPRedirection r: HTTPURLResponse, newRequest: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil) // the key goes to one address only
    }
    func urlSession(_ s: URLSession, dataTask t: URLSessionDataTask, didReceive r: URLResponse, completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        under[t.taskIdentifier]?.status = (r as? HTTPURLResponse)?.statusCode ?? 0
        completionHandler(.allow)
    }
    func urlSession(_ s: URLSession, dataTask t: URLSessionDataTask, didReceive data: Data) { under[t.taskIdentifier]?.take(data) }
    func urlSession(_ s: URLSession, task t: URLSessionTask, didCompleteWithError e: Error?) { under.removeValue(forKey: t.taskIdentifier)?.finish(e) }
}

/// Puts one streamed answer together, and passes its words on as they come.
private final class Answer {
    private let reply: Reply
    private let spending: Spending
    private let asked: Int
    var status = 0
    private var buffer = Data()
    private var blocks: [Int: [String: Any]] = [:]
    private var inputs: [Int: String] = [:]
    private var usage: [String: Any] = [:]
    private var model = "", stop: String?
    private var began: Date?, letters = 0, over = false

    init(_ reply: Reply, _ spending: Spending, asked: Int) {
        self.reply = reply
        self.spending = spending
        self.asked = asked
    }

    func take(_ data: Data) {
        buffer += data
        guard status == 200, !over else { return }
        // Events end with an empty line. A line break is one byte that is never part of another letter.
        while let cut = buffer.range(of: Data("\n\n".utf8)) {
            let event = buffer[..<cut.lowerBound]
            for line in event.split(separator: 0x0A) where line.starts(with: Data("data:".utf8)) {
                if let v = (try? JSONSerialization.jsonObject(with: Data(line.dropFirst(5)))) as? [String: Any] { hear(v) }
            }
            buffer = Data(buffer[cut.upperBound...])
        }
    }

    private func hear(_ v: [String: Any]) {
        let i = v["index"] as? Int ?? 0
        switch v["type"] as? String {
        case "message_start":
            began = Date()
            let m = v["message"] as? [String: Any] ?? [:]
            model = m["model"] as? String ?? ""
            usage = m["usage"] as? [String: Any] ?? [:]
            reply.begin(200, "text/event-stream; charset=utf-8")
        case "content_block_start":
            blocks[i] = v["content_block"] as? [String: Any] ?? [:]
            if let t = blocks[i]?["text"] as? String, !t.isEmpty { words(t) }
        case "content_block_delta":
            let d = v["delta"] as? [String: Any] ?? [:]
            for k in ["text", "thinking", "signature"] {
                guard let t = d[k] as? String else { continue }
                let sofar = blocks[i]?[k] as? String ?? ""
                blocks[i]?[k] = sofar + t
                if k == "text" { words(t) }
            }
            if let t = d["partial_json"] as? String { inputs[i, default: ""] += t }
        case "message_delta":
            let d = v["delta"] as? [String: Any] ?? [:]
            stop = d["stop_reason"] as? String ?? stop
            usage.merge(v["usage"] as? [String: Any] ?? [:]) { $1 }
        case "message_stop": whole()
        case "error":
            let type = (v["error"] as? [String: Any])?["type"] as? String
            fail(type == "rate_limit_error" ? "rate_limited" : "upstream_error")
        default: break // the API may add kinds of events
        }
    }

    private func words(_ t: String) {
        letters += t.count
        send("text", Self.json(["text": t]))
    }
    private func send(_ event: String, _ data: String) { reply.send(Data("event: \(event)\ndata: \(data)\n\n".utf8)) }
    private static func json(_ v: Any) -> String {
        String(decoding: (try? JSONSerialization.data(withJSONObject: v, options: [.fragmentsAllowed, .sortedKeys, .withoutEscapingSlashes])) ?? Data("null".utf8), as: UTF8.self)
    }

    private func whole() {
        over = true
        count(whole: true)
        if stop == "refusal" { blocks = [:] }
        if stop == "model_context_window_exceeded" { return fail("prompt_too_large") }
        var list = blocks.sorted { $0.key < $1.key }
        // After a refusal in mid-answer another model carries on in the same message. What the first one was thinking or
        // about to call does not count, and the API does not want it back.
        if let cut = list.last(where: { $0.value["type"] as? String == "fallback" })?.key { list = list.filter { $0.key >= cut || $0.value["type"] as? String == "text" } }
        // A call cut short by a limit can look complete; it must not be run.
        if stop != "tool_use" { list = list.filter { $0.value["type"] as? String != "tool_use" } }
        var content: [String] = []
        for (i, block) in list {
            guard block["type"] as? String == "tool_use" else { content.append(Self.json(block)); continue }
            let raw = inputs[i].flatMap { $0.isEmpty ? nil : $0 } ?? "{}"
            guard (try? JSONSerialization.jsonObject(with: Data(raw.utf8))) is [String: Any] else { return fail("upstream_error") }
            var rest = block
            rest["input"] = nil
            // Claude's own writing of the input is kept, down to how it writes its numbers.
            content.append(Self.json(rest).dropLast() + ",\"input\":" + raw + "}")
        }
        send("done", "{\"content\":[\(content.joined(separator: ","))],\"model\":\(Self.json(model)),\"stop_reason\":\(Self.json(stop ?? "end_turn"))}")
        reply.end()
    }

    private func fail(_ code: String) {
        over = true
        guard reply.began else { return reply.fail(502, code, "The answer was interrupted.") }
        send("error", Self.json(["code": code]))
        reply.end()
    }

    func finish(_ e: Error?) {
        guard !over else { return }
        over = true
        if status != 0, status != 200 {
            let v = (try? JSONSerialization.jsonObject(with: buffer)) as? [String: Any]
            let words = (v?["error"] as? [String: Any])?["message"] as? String ?? ""
            switch status {
            case 401, 403: return reply.fail(503, "bad_key", "Claude did not accept the key.")
            case 402: return reply.fail(503, "no_credit", "The account of this key has no credit.")
            case 400 where words.contains("credit balance"): return reply.fail(503, "no_credit", "The account of this key has no credit.")
            case 413: return reply.fail(413, "prompt_too_large", "This chat has grown too long.")
            case 429: return reply.fail(429, "rate_limited", "Claude is busy with this key right now. Try again in a minute.")
            default: return reply.fail(502, "upstream_error", "The answer was interrupted.")
            }
        }
        count(whole: false)
        if began != nil { fail("upstream_error") } else { reply.broken() }
    }
    /// The page gave up. What was asked and thought until then is still paid for.
    func stopped() {
        guard !over else { return }
        over = true
        count(whole: false)
    }

    /// An interrupted answer never says how long it was, so its text and its time are measured instead.
    private func count(whole: Bool) {
        guard !whole else { return spending.add(usage) }
        guard let began else { return spending.add(["input_tokens": asked / 4]) }
        var u = usage
        u["output_tokens"] = max(letters / 4, min(16000, Int(Date().timeIntervalSince(began) * 100)))
        spending.add(u)
    }
}

/// About how much the player's key has been used this month, and the limit they set. An estimate from the sizes Claude
/// reports and the listed prices; the bill in the Claude Console is what counts.
final class Spending {
    /// Dollars for a million tokens, Claude Opus 5.6, as listed in December 2026.
    static let read = 4.0, write = 20.0
    private let notes: UserDefaults
    init(_ notes: UserDefaults) { self.notes = notes }

    private var month: String {
        let c = Calendar(identifier: .gregorian).dateComponents([.year, .month], from: Date())
        return "\(c.year!)-\(c.month!)"
    }
    var dollars: Double { notes.string(forKey: "spent-month") == month ? notes.double(forKey: "spent") : 0 }
    /// 0 means none.
    var limit: Double {
        get { notes.object(forKey: "spend-limit") as? Double ?? 5 }
        set { notes.set(newValue, forKey: "spend-limit") }
    }
    var left: Bool { limit == 0 || dollars < limit }

    func add(_ usage: [String: Any]) {
        let sum = dollars + Self.price(usage)
        notes.set(month, forKey: "spent-month")
        notes.set(sum, forKey: "spent")
    }
    static func price(_ u: [String: Any]) -> Double {
        // With a fallback, each model's part is listed on its own and the total covers only the last.
        if let parts = u["iterations"] as? [[String: Any]], !parts.isEmpty { return parts.reduce(0) { $0 + price($1.filter { $0.key != "iterations" }) } }
        func n(_ k: String) -> Double { (u[k] as? NSNumber)?.doubleValue ?? 0 }
        return (read * (n("input_tokens") + 1.25 * n("cache_creation_input_tokens") + 0.05 * n("cache_read_input_tokens")) + write * n("output_tokens")) / 1e6
    }
}
