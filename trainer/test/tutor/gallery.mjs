// The tutor's pictures in every state, for designing against:  node trainer/test/tutor/gallery.mjs 8135
//   http://localhost:8135/gallery.html           every marker with real solver data and made-up answers
//   http://localhost:8135/panel.html             the real app with a pretend Claude in the tutor. Type  draw: [[range]]
//                                                (or anything after "draw:") and it answers with exactly that.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { flopBytes, isFlop } from "../flops/sample.mjs";

const here = fileURLToPath(new URL("./", import.meta.url));
const root = fileURLToPath(new URL("../../web/", import.meta.url));
const { fakeClaude } = createRequire(import.meta.url)("./fakes.js");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml" };
http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split("?")[0]);
  const send = (b, type) => r.writeHead(200, { "content-type": type || "application/octet-stream", "cache-control": "no-store" }).end(b);
  if (p === "/panel.html") {
    const html = fs.readFileSync(root + "index.html", "utf8").replace(/<script type="module" src="js\/install\.js"><\/script>/, "");
    return send(html.replace("<body>", () => `<body><script>(${fakeClaude})({chars:true,pace:8})</script>`), "text/html");
  }
  const f = /^\/gallery\.(html|js)$/.test(p) ? here + p : path.join(root, p === "/" ? "index.html" : p);
  if (!f.startsWith(here) && !f.startsWith(root)) return r.writeHead(404).end();
  const own = isFlop(f) && flopBytes(f); // the sample flop, whose hands and boards the tests know
  if (own) return send(own, types[path.extname(f)]);
  fs.readFile(f, (e, b) => (e ? r.writeHead(404).end("{}") : send(b, types[path.extname(f)])));
}).listen(+process.argv[2] || 8135, "127.0.0.1", () => console.log(`http://localhost:${+process.argv[2] || 8135}/gallery.html`));
