// A static host behind a phone connection, for the speed tests: node trainer/test/speed/host.mjs 8197
//
// All answers share one line of `mbps`, and every request first waits one round trip (`rtt` ms). HTTP/2 over TLS, as at a real host
// (HTTP/1 would let a browser ask for six files at a time only). PLAIN=1 speaks http instead: Chromium stores nothing of a page whose
// certificate it was only told to put up with, unless it is named by its key (GET /__key). It serves web/ as it lies there, texts and wasm compressed.
//
//   POST /__set {rtt, mbps, cache, zipBin, cut, stall, swap}   changes the rules and empties the list of requests
//     cache   the Cache-Control to send ("no-store", "no-cache", "max-age=600")
//     zipBin  whether .bin files go out compressed too; many hosts do not do that
//     asIs    a pattern: these go out uncompressed
//     cut     a pattern: these files break off half way; `miss`: these are answered with 404; `stall`: these never answer
//     halt    a piece of text: the page stops right before it for half a second, so the browser acts on what it has until then
//     swap    {path: file on disk}, other files in place of those in web/
//     root    another copy of the app to serve
//   GET /__log  every request so far: [{path, at, end, bytes, status}], times in ms since the last /__set
import http from "node:http";
import http2 from "node:http2";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { X509Certificate, createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const since = new WeakMap(); // connection -> when it was first heard of
const types = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml",
};
const EVERYTHING = { rtt: 0, mbps: 0, cache: "no-store", zipBin: false, asIs: "", cut: "", miss: "", stall: "", halt: "", swap: {}, root: fileURLToPath(new URL("../../web/", import.meta.url)) };
let rules = { ...EVERYTHING };
let log = [];
let zero = performance.now();
const now = () => Math.round(performance.now() - zero);

/* One line for everybody: open answers take turns, 16 KB at a time. */
const PIECE = 16384;
const line = [];
let free = 0; // when the line is free again
let busy = false;
function turn() {
  if (busy) return;
  const x = line.shift();
  if (!x) return;
  busy = true;
  const piece = x.body.subarray(x.sent, x.sent + PIECE);
  const t = performance.now();
  free = Math.max(free, t) + (rules.mbps ? (piece.length * 8) / (rules.mbps * 1000) : 0);
  const go = () => {
    busy = false;
    x.sent += piece.length;
    if (x.r.destroyed || x.r.writableEnded) return turn();
    x.r.write(piece);
    x.note.bytes += piece.length;
    x.note.end = now();
    if (x.sent >= x.stop) x.stop < x.body.length ? (x.r.stream ? x.r.stream.close(http2.constants.NGHTTP2_INTERNAL_ERROR) : x.r.destroy()) : x.r.end();
    else line.push(x);
    turn();
  };
  const wait = free - t;
  wait > 1 ? setTimeout(go, wait) : setImmediate(go);
}

const packed = new Map();
function pack(b, key) {
  if (!packed.has(key)) packed.set(key, zlib.gzipSync(b, { level: 6 }));
  return packed.get(key);
}
const hit = (re, p) => !!re && new RegExp(re).test(p);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-host-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", dir + "/k", "-out", dir + "/c", "-days", "2", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1"], { stdio: "ignore" });
const [key, cert] = [fs.readFileSync(dir + "/k"), fs.readFileSync(dir + "/c")];
fs.rmSync(dir, { recursive: true });

const print = createHash("sha256").update(new X509Certificate(cert).publicKey.export({ type: "spki", format: "der" })).digest("base64");
const serve = (f) => (process.env.PLAIN ? http.createServer(f) : http2.createSecureServer({ key, cert, allowHTTP1: true }, f));

serve(async (q, r) => {
  r.on("error", () => {});
  const p = decodeURIComponent(q.url.split("?")[0]).slice(1) || "index.html";
  if (p === "__set") {
    let s = "";
    for await (const c of q) s += c;
    rules = { ...rules, ...JSON.parse(s || "{}") };
    log = [];
    zero = performance.now();
    return r.end("{}");
  }
  if (p === "__key") return r.end(JSON.stringify(print));
  if (p === "__log") return r.end(JSON.stringify(log));
  const note = { path: q.url.slice(1) || "index.html", at: now(), end: now(), bytes: 0, status: 200 };
  log.push(note);
  if (hit(rules.stall, p)) return;
  // A new connection costs two more round trips (TCP and TLS) before its first question goes out.
  const s = q.stream?.session || q.socket;
  if (!since.has(s)) since.set(s, performance.now());
  if (rules.rtt) await new Promise((k) => setTimeout(k, rules.rtt + Math.max(0, since.get(s) + 2 * rules.rtt - performance.now())));
  if (/^fonts\./.test(q.headers[":authority"] || q.headers.host || "")) {
    // The browser is told to look for the font host here; an empty sheet costs the same trips.
    r.writeHead(200, { "content-type": "text/css", "access-control-allow-origin": "*" });
    return r.end("/* fonts */");
  }
  const root = rules.root;
  const file = rules.swap[p] || path.join(root, p);
  const head = (status, more = {}) => {
    note.status = status;
    note.end = now();
    if (!r.destroyed) r.writeHead(status, { "cache-control": rules.cache, ...more });
  };
  let b;
  try {
    if (hit(rules.miss, p) || (!rules.swap[p] && !file.startsWith(root))) throw 0;
    b = fs.readFileSync(file);
  } catch {
    head(404, { "content-type": "application/json" });
    return r.end("{}");
  }
  const ext = path.extname(p);
  const halt = rules.halt && ext === ".html" ? b.indexOf(rules.halt) : -1;
  if (halt > 0) {
    head(200, { "content-type": "text/html" });
    r.write(b.subarray(0, halt));
    await new Promise((k) => setTimeout(k, 500));
    note.bytes = b.length;
    note.end = now();
    return r.end(b.subarray(halt));
  }
  const etag = `"${createHash("sha256").update(b).digest("base64url").slice(0, 22)}"`;
  if (q.headers["if-none-match"] === etag && rules.cache !== "no-store") {
    head(304, { etag });
    return r.end();
  }
  const zip = /gzip/.test(q.headers["accept-encoding"] || "") && !hit(rules.asIs, p) && (ext in types ? ext !== ".png" : rules.zipBin);
  const body = zip ? pack(b, etag) : b;
  head(200, { "content-type": types[ext] || "application/octet-stream", ...(rules.cache !== "no-store" && { etag }), ...(zip && { "content-encoding": "gzip" }) });
  const cut = hit(rules.cut, p);
  line.push({ r, body, sent: 0, stop: cut ? Math.min(body.length - 1, Math.max(1, body.length >> 1)) : body.length, note });
  turn();
}).listen(+process.argv[2] || 8197, "127.0.0.1", () => console.log("ready"));
