import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { start } from "./help.js";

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
