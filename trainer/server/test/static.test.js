import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { device, start } from "./help.js";
import { SPOTS, statics } from "../src/static.js";

function site(t) {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-web-"));
  const web = path.join(top, "web");
  fs.mkdirSync(path.join(web, "data/flops"), { recursive: true });
  fs.mkdirSync(path.join(top, "web-other"));
  fs.writeFileSync(path.join(top, "secret.json"), '"secret"');
  fs.writeFileSync(path.join(top, "web-other/secret.json"), '"secret"');
  fs.writeFileSync(path.join(web, "index.html"), "<!doctype html>" + "hello ".repeat(400));
  fs.writeFileSync(path.join(web, "sw.js"), "// worker");
  fs.writeFileSync(path.join(web, ".env"), "KEY=1");
  fs.writeFileSync(path.join(web, "notes.db"), "x");
  fs.writeFileSync(path.join(web, "data/engine.wasm"), Buffer.alloc(5000, 1));
  fs.writeFileSync(path.join(web, "data/flops/a.bin"), Buffer.alloc(5000, 2));
  fs.symlinkSync(path.join(top, "secret.json"), path.join(web, "link.json"));
  t.after(() => fs.rmSync(top, { recursive: true, force: true }));
  return web;
}
/** fetch() tidies paths, so this sends them exactly as written. */
const raw = (port, p, headers = {}, method = "GET") => new Promise((ok, no) => {
  http.request({ port, host: "127.0.0.1", path: p, headers, method }, (r) => {
    const b = [];
    r.on("data", (c) => b.push(c)).on("end", () => ok({ status: r.statusCode, headers: r.headers, body: Buffer.concat(b) }));
  }).on("error", no).end();
});

test("files outside the folder cannot be read", async (t) => {
  const s = await start(t, { web: site(t) });
  for (const p of ["/../secret.json", "/%2e%2e/secret.json", "/..%2fsecret.json", "/data/../../secret.json", "/%2e%2e%2fweb-other/secret.json", "/..%5csecret.json", "/link.json", "/.env", "/%2eenv", "/notes.db", "//etc/passwd", "/index.html%00.json", "/%", "/data", "/data/", "/../web-other/secret.json"]) {
    const r = await raw(s.port, p);
    assert.equal(r.status, 404, p);
    assert.equal(r.body.includes("secret"), false, p);
  }
});

test("types, compression, ETag and security headers", async (t) => {
  const s = await start(t, { web: site(t) });
  const r = await raw(s.port, "/", { "accept-encoding": "gzip, br" });
  assert.equal(r.status, 200);
  assert.equal(r.headers["content-encoding"], "br");
  assert.match(r.headers["content-type"], /^text\/html/);
  assert.match(r.headers["content-security-policy"], /'wasm-unsafe-eval'/);
  assert.doesNotMatch(r.headers["content-security-policy"], /script-src[^;]*unsafe-inline/);
  assert.equal(r.headers["x-content-type-options"], "nosniff");
  assert.equal((await raw(s.port, "/", { "if-none-match": r.headers.etag })).status, 304);
  const w = await raw(s.port, "/data/engine.wasm", { "accept-encoding": "gzip" });
  assert.equal(w.headers["content-type"], "application/wasm");
  assert.equal(w.headers["content-encoding"], "gzip");
  const plain = await raw(s.port, "/data/flops/a.bin", { "accept-encoding": "br;q=0, identity" });
  assert.equal(plain.headers["content-encoding"], undefined);
  assert.equal(plain.body.length, 5000);
  const head = await raw(s.port, "/", {}, "HEAD");
  assert.equal(head.body.length, 0);
  assert.equal((await raw(s.port, "/", {}, "PUT")).status, 405);
});

test("a changed file gets a new version", async (t) => {
  const web = site(t);
  const s = await start(t, { web });
  const one = JSON.parse((await raw(s.port, "/precache.json")).body);
  assert.deepEqual(one.shell.map((f) => f[0]), ["data/engine.wasm", "index.html"]);
  assert.deepEqual(one.flops.map((f) => f[0]), ["data/flops/a.bin"]);
  const tag = (await raw(s.port, "/index.html")).headers.etag;
  assert.equal(tag, `W/"${one.shell[1][1]}"`, "the list and the ETag agree");
  fs.writeFileSync(path.join(web, "index.html"), "changed");
  await new Promise((r) => setTimeout(r, 2100));
  const two = JSON.parse((await raw(s.port, "/precache.json")).body);
  assert.notEqual(two.version, one.version);
  assert.notEqual((await raw(s.port, "/index.html")).headers.etag, tag);
});

test("solved spots do not come along with the first visit, and the browser goes by the same rule", async () => {
  const web = new URL("../../web/", import.meta.url).pathname;
  const worker = fs.readFileSync(path.join(web, "sw.js"), "utf8");
  assert.ok(worker.includes(`const FLOPS = ${SPOTS};`), "sw.js and static.js have one rule");
  const { shell, flops } = JSON.parse(await statics(web).precache());
  const size = (l) => l.reduce((t, x) => t + x[2], 0) / 1e6;
  assert.ok(size(shell) < 25, `${size(shell).toFixed(1)} MB would be kept on every phone at the first visit: ${shell.sort((a, b) => b[2] - a[2]).slice(0, 5).map((x) => x[0])}`);
  // What says which spots there are belongs to the app: without it nothing could be found.
  const names = new Set(shell.map((x) => x[0]));
  for (const f of ["flops/index.json", "multi/index.json", "next/index.json", "late/index.json", "turns/index.json", "day/index.json", "rivers.json", "engine.wasm", "preflop.bin"]) assert.ok(names.has("data/" + f), f);
  assert.ok(flops.some((x) => x[0].startsWith("data/late/")) && flops.some((x) => x[0].startsWith("data/next/")));
});

test("every file of the app is served as what it is with an account, and nothing of the solver without one", async (t) => {
  const s = await start(t, { env: { REQUIRE_ACCOUNT: "1" } });
  const d = device(s.base);
  await d.join("ana@example.com");
  const { shell, flops } = JSON.parse((await raw(s.port, "/precache.json")).body);
  const kind = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", webmanifest: "application/manifest+json", wasm: "application/wasm", bin: "application/octet-stream", svg: "image/svg+xml", png: "image/png" };
  const wrong = [];
  const web = new URL("../../web/", import.meta.url).pathname;
  const all = fs.readdirSync(web, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && !e.name.startsWith(".")).map((e) => path.relative(web, path.join(e.parentPath, e.name)));
  const listed = new Set([...shell, ...flops].map((x) => x[0]));
  assert.deepEqual(all.filter((f) => !listed.has(f)).sort(), ["package.json", "sw.js"], "all of them are on the list for offline use");
  for (const [f, , size] of [...shell, ...flops]) {
    const inside = await raw(s.port, "/" + f, { cookie: d.cookie }, "HEAD");
    if (inside.status !== 200 || +inside.headers["content-length"] !== size || !inside.headers["content-type"].startsWith(kind[f.split(".").pop()] || "?")) wrong.push(`${f}: ${inside.status} ${inside.headers["content-type"]}`);
    const outside = (await raw(s.port, "/" + f, {}, "HEAD")).status;
    if (outside !== (f.startsWith("data/") ? 401 : 200)) wrong.push(`${f} without an account: ${outside}`);
  }
  assert.deepEqual(wrong, []);
});
