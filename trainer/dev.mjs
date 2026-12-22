// Serves the app for testing, on this machine only and with no caching: node trainer/dev.mjs 8123
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("./web/", import.meta.url));
const types = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml",
};
http.createServer((q, r) => {
  const miss = () => r.writeHead(404, { "content-type": "application/json" }).end("{}");
  let f;
  try {
    f = path.join(root, decodeURIComponent(q.url.split("?")[0]));
  } catch {
    return miss();
  }
  if (!f.startsWith(root)) return miss();
  if (f === root) f += "index.html";
  fs.readFile(f, (e, b) => (e ? miss() : r.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream", "cache-control": "no-store" }).end(b)));
}).listen(+process.argv[2] || 8123, "127.0.0.1");
