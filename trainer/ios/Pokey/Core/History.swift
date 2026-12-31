import Foundation
import JavaScriptCore
import SQLite3

/// Everything the page stores, as names and texts, in one file.
/// It lies in Application Support, which iOS never clears by itself and includes in the phone's backup.
final class History {
    struct Failure: LocalizedError {
        let words: String
        var errorDescription: String? { words }
    }

    private var db: OpaquePointer?
    private static let copyText = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
    static let kinds = ["sessions", "cards", "chats", "meta"]
    private let rules: URL

    /// `rules` is the trainer's js/join.js: how two versions of one document become one.
    init(folder: URL, rules: URL) throws {
        self.rules = rules
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appendingPathComponent("history.sqlite")
        guard sqlite3_open(file.path, &db) == SQLITE_OK else { throw problem() }
        // One file and no side files between writes, so that a backup never catches half of it.
        try run("PRAGMA journal_mode = DELETE")
        try run("PRAGMA synchronous = FULL")
        try run("CREATE TABLE IF NOT EXISTS items (name TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID")
    }
    deinit { sqlite3_close(db) }

    private func problem() -> Failure { Failure(words: db.map { String(cString: sqlite3_errmsg($0)) } ?? "The history file could not be opened.") }

    @discardableResult
    private func run(_ sql: String, _ texts: [String] = [], row: ((OpaquePointer) -> Void)? = nil) throws -> Int {
        var st: OpaquePointer?
        guard sqlite3_prepare_v2(db, sql, -1, &st, nil) == SQLITE_OK, let st else { throw problem() }
        defer { sqlite3_finalize(st) }
        for (i, t) in texts.enumerated() {
            // Bytes and a length: a text may hold a zero character.
            let bytes = Array(t.utf8)
            guard sqlite3_bind_text(st, Int32(i + 1), bytes.map { CChar(bitPattern: $0) }, Int32(bytes.count), Self.copyText) == SQLITE_OK else { throw problem() }
        }
        while true {
            switch sqlite3_step(st) {
            case SQLITE_ROW: row?(st)
            case SQLITE_DONE: return Int(sqlite3_changes(db))
            default: throw problem()
            }
        }
    }
    private static func text(_ st: OpaquePointer, _ i: Int32) -> String {
        guard let p = sqlite3_column_blob(st, i) else { return "" }
        return String(decoding: UnsafeRawBufferPointer(start: p, count: Int(sqlite3_column_bytes(st, i))), as: UTF8.self)
    }

    func all() throws -> [String: String] {
        var out: [String: String] = [:]
        try run("SELECT name, value FROM items") { out[Self.text($0, 0)] = Self.text($0, 1) }
        return out
    }
    func get(_ name: String) -> String? {
        var out: String?
        _ = try? run("SELECT value FROM items WHERE name = ?", [name]) { out = Self.text($0, 0) }
        return out
    }
    func set(_ name: String, _ value: String) throws {
        try run("INSERT INTO items (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value", [name, value])
    }
    func drop(_ name: String) throws { try run("DELETE FROM items WHERE name = ?", [name]) }

    /// Is today's session done? The page keeps it as meta/daily: {day, todo: what is left}.
    func doneToday(_ day: String) -> Bool {
        guard let d = get("pokey\(side):meta:daily").flatMap(Self.object), d["day"] as? String == day else { return false }
        return (d["todo"] as? [Any])?.isEmpty ?? false
    }

    // MARK: a copy to keep, and back again

    /// How js/store.js names things: `pokey:kind:id`, or `pokey@account:kind:id` once signed in to a server.
    private var side: String {
        guard let t = get("pokey-owner"), let o = Self.object(t), let id = o["id"] as? String else { return "" }
        return "@" + id
    }
    private static func object(_ t: String) -> [String: Any]? { (try? JSONSerialization.jsonObject(with: Data(t.utf8))) as? [String: Any] }
    private static func quoted(_ s: String) -> String {
        String(decoding: (try? JSONSerialization.data(withJSONObject: s, options: [.fragmentsAllowed, .withoutEscapingSlashes])) ?? Data("\"\"".utf8), as: UTF8.self)
    }

    /// The same text that "Copy my data" on the More screen gives, on every version of the trainer.
    func copyOut(now: Date = Date()) throws -> Data {
        let front = "pokey\(side):"
        var lists = Dictionary(uniqueKeysWithValues: Self.kinds.map { ($0, [String]()) })
        for (name, value) in try all().sorted(by: { $0.key < $1.key }) where name.hasPrefix(front) {
            let rest = name.dropFirst(front.count)
            guard let cut = rest.firstIndex(of: ":"), Self.object(value) != nil else { continue }
            let id = "{\"id\":" + Self.quoted(String(rest[rest.index(after: cut)...]))
            let body = value.trimmingCharacters(in: .whitespacesAndNewlines).dropFirst()
            lists[String(rest[..<cut])]?.append(id + (body.trimmingCharacters(in: .whitespaces) == "}" ? "" : ",") + body)
        }
        let saved = ISO8601DateFormatter().string(from: now)
        return Data(("{\"app\":\"pokey\",\"saved\":\"\(saved)\"" + Self.kinds.map { ",\"\($0)\":[" + lists[$0]!.joined(separator: ",") + "]" }.joined() + "}").utf8)
    }

    /// The page's own rules, so that a copy is added exactly as a second device would be. The file imports nothing, so it runs
    /// by itself once its exports are plain names. Takes the name, the text here ("" for none) and the text that arrives, and
    /// gives the text to keep, or null when the one here stays.
    private func joiner() throws -> (String, String, String) throws -> String? {
        let broken = Failure(words: "The rules for adding a copy could not be read. Nothing was changed.")
        guard let js = JSContext(), let text = try? String(contentsOf: rules, encoding: .utf8) else { throw broken }
        js.evaluateScript("(() => {\n" + text.replacingOccurrences(of: "\nexport ", with: "\n") + """
        \nglobalThis.arrives = (k, here, there) => {
            const mine = here ? mend(k, JSON.parse(here)) : null, doc = mend(k, JSON.parse(there));
            const out = join(k, mine, doc) || (!mine || (doc.at || 0) > (mine.at || 0) ? doc : null);
            return out && JSON.stringify(out);
        };
        })()
        """)
        guard js.exception == nil, let f = js.objectForKeyedSubscript("arrives"), !f.isUndefined else { throw broken }
        return { name, here, there in
            guard let v = f.call(withArguments: [name, here, there]), js.exception == nil else { throw broken }
            return v.isNull ? nil : v.toString()
        }
    }

    /// Adds what a copy holds. What both sides added to one document counts (join.js); else whatever is newer here stays, and
    /// nothing is deleted. All or nothing.
    func copyIn(_ data: Data) throws -> (taken: Int, kept: Int) {
        guard let all = try? JSONSerialization.jsonObject(with: data) as? [String: Any], all["app"] as? String == "pokey", all["docs"] is [Any] || Self.kinds.contains(where: { all[$0] is [Any] }) else {
            throw Failure(words: "This is not a copy of Pokey data. It should start with {\"app\":\"pokey\".")
        }
        // Two shapes: lists by kind ("Copy my data"), or what a Pokey site gives as "Download my data".
        var docs: [(kind: String, id: String, doc: [String: Any])] = []
        if let list = all["docs"] as? [Any] {
            for case let d as [String: Any] in list {
                if let kind = d["kind"] as? String, Self.kinds.contains(kind), let id = d["id"] as? String, let doc = d["doc"] as? [String: Any] { docs.append((kind, id, doc)) }
            }
        } else {
            for kind in Self.kinds {
                for case var doc as [String: Any] in all[kind] as? [Any] ?? [] {
                    if let id = doc.removeValue(forKey: "id") as? String { docs.append((kind, id, doc)) }
                }
            }
        }
        let side = side
        // As in store.js: where less was played here than in the copy, this is the new place, and the settings it began with give way.
        func answers(_ d: [String: Any]?) -> Int { (d?["hands"] as? [Any])?.count ?? 0 }
        let here = try self.all().filter { $0.key.hasPrefix("pokey\(side):sessions:") }.reduce(0) { $0 + answers(Self.object($1.value)) }
        let moving = docs.filter { $0.kind == "sessions" }.reduce(0) { $0 + answers($1.doc) } > here
        let clock = Date().timeIntervalSince1970 * 1000
        let arrives = try joiner()
        var taken = 0, kept = 0
        try run("BEGIN IMMEDIATE")
        do {
            for (kind, id, read) in docs {
                var doc = read
                guard id.range(of: "^[A-Za-z0-9_-]{1,128}$", options: .regularExpression) != nil else { kept += 1; continue }
                let name = "pokey\(side):\(kind):\(id)", mark = "pokey-dirty\(side):\(kind)/\(id)"
                let here = get(name).flatMap { Self.object($0) == nil ? nil : $0 }
                if moving, kind == "meta", ["settings", "profile", "plan"].contains(id) {
                    doc["at"] = Int(max(clock, 1 + ((here.flatMap(Self.object)?["at"] as? NSNumber)?.doubleValue ?? 0)))
                }
                let at = (doc["at"] as? NSNumber)?.doubleValue ?? 0
                let deleted = here == nil ? Double(get(mark) ?? "") ?? 0 : 0
                let there = String(decoding: try JSONSerialization.data(withJSONObject: doc, options: [.sortedKeys, .withoutEscapingSlashes]), as: UTF8.self)
                guard doc["gone"] as? Bool != true, deleted <= max(at, 1), let new = try arrives("\(kind)/\(id)", here ?? "", there) else { kept += 1; continue }
                try set(name, new)
                try set(mark, "1") // so that a server hears about it too
                taken += 1
            }
            try run("COMMIT")
        } catch {
            _ = try? run("ROLLBACK")
            throw error
        }
        return (taken, kept)
    }
}
