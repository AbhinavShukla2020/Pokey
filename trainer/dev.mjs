// Serves the app for testing, on this machine only and with no caching: node trainer/dev.mjs 8123
// With TEST_FLOP=1 the library also has the sample flop that the browser tests open (test/flops).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { flopBytes, isFlop } from "./test/flops/sample.mjs";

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
  const own = process.env.TEST_FLOP && isFlop(f) && flopBytes(f);
  if (own) return r.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream", "cache-control": "no-store" }).end(own);
  // The browser tests cover every drill, so they are not kept to the spots the solver is sure of (web/js/trust.js).
  if (process.env.TEST_FLOP && f === root + "index.html") return r.writeHead(200, { "content-type": types[".html"], "cache-control": "no-store" }).end(fs.readFileSync(f, "utf8").replace("<head>", "<head><script>window.pokeyAllSpots ??= true</script>"));
  fs.readFile(f, (e, b) => (e ? miss() : r.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream", "cache-control": "no-store" }).end(b)));
}).listen(+process.argv[2] || 8123, "127.0.0.1");
