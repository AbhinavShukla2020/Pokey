// What js/worker.js keeps in the browser's cache: only whole files, and it starts without a cache too.
//   node --test trainer/test/speed/keep.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { pack } from "../../pack.mjs";

const web = fileURLToPath(new URL("../../web/", import.meta.url));
const wasm = fs.readFileSync(web + "data/engine.wasm");
const raw = fs.readFileSync(web + "data/preflop.bin");
const named = (stem, ext, b) => `https://host/data/${stem}-${createHash("sha256").update(b).digest("hex").slice(0, 12)}${ext}`;
const ENGINE = named("engine", ".wasm", wasm);
const ask100 = { op: "preflop", line: ["f"], stack: 100 };

/** A cache like the browser's, whose content outlives a visit. */
function shelf() {
  const held = new Map();
  return { held, open: async () => ({ match: async (u) => held.has(u) ? new Response(held.get(u)) : undefined, put: async (u, r) => void held.set(u, Buffer.from(await r.arrayBuffer())), keys: async () => [...held.keys()].map((url) => ({ url })), delete: async (k) => held.delete(k.url) }) };
}
/** One visit: the worker by itself. `caches`: a cache, or a function that stands for looking at it. */
function visit(files, caches) {
  const asked = [];
  let hear;
  const back = new Map();
  const g = {
    WebAssembly, AbortController, performance, TextEncoder, TextDecoder, Response, crypto, setTimeout: (f, ms) => setTimeout(f, Math.min(ms, 20)), clearTimeout, navigator: {},
    fetch: async (u, how) => {
      asked.push(u);
      const f = files[u + " " + how?.cache] ?? files[u];
      return f === undefined ? new Response("{}", { status: 404 }) : new Response(f);
    },
    postMessage: (m) => (m.id ? back.get(m.id)(m) : hear?.(m)),
  };
  g.self = g;
  vm.createContext(g);
  if (typeof caches === "function") Object.defineProperty(g, "caches", { get: caches });
  else if (caches) g.caches = caches;
  vm.runInContext(fs.readFileSync(web + "js/worker.js", "utf8"), g);
  let id = 0;
  return {
    asked,
    start: (kit, more) => new Promise((res) => {
      hear = (m) => m.coming === undefined && res(m);
      g.onmessage({ data: { boot: true, wasm: "wasm", preflop: "plain", kit, saving: true, ...more } });
    }),
    ask: (req) => new Promise((res) => { back.set(++id, res); g.onmessage({ data: { id, req } }); }),
  };
}
const kit = { engine: ENGINE };

for (const [what, bad] of [["cut short without an error", wasm.subarray(0, 200000)], ["another page in its place", "<!DOCTYPE html><title>Sign in</title>"]]) {
  test(`an engine that came as ${what} is fetched again, and never kept`, async () => {
    const caches = shelf();
    const files = { [ENGINE]: bad, plain: raw };
    assert.match((await visit(files, caches).start(kit)).error, /solver could not be fetched/);
    assert.equal(caches.held.size, 0);
    files[ENGINE] = wasm;
    const w = visit(files, caches);
    assert.equal((await w.start(kit)).res, true, "the next visit works");
    assert.ok((await w.ask(ask100)).res);
    // One that is kept damaged all the same makes way too.
    caches.held.set(ENGINE, Buffer.from(bad));
    assert.equal((await visit(files, caches).start(kit)).res, true);
    assert.ok(caches.held.get(ENGINE).equals(wasm), "and the good one takes its place");
    const last = visit(files, caches);
    assert.equal((await last.start(kit)).res, true);
    assert.ok(!last.asked.includes(ENGINE), "which is then not fetched again");
  });
}
test("one bad answer is mended within the same visit", async () => {
  const w = visit({ [ENGINE]: wasm.subarray(0, 9000), [ENGINE + " reload"]: wasm, plain: raw });
  assert.equal((await w.start(kit)).res, true);
});
test("charts that never come whole are not kept, those that do are, and older ones go", async () => {
  const texts = pack(raw).map((x) => Buffer.from(x));
  const tables = texts.map((x, i) => named(i ? "charts-rest" : "charts-100", ".json", x));
  const caches = shelf();
  const files = { [ENGINE]: wasm, [tables[0]]: "half", [tables[1]]: "half", plain: raw };
  assert.match((await visit(files, caches).start({ ...kit, tables })).error, /charts could not be fetched/);
  assert.deepEqual([...caches.held.keys()], [ENGINE]);
  tables.forEach((u, i) => (files[u] = texts[i]));
  caches.held.set("https://host/data/charts-100-aaaaaaaaaaaa.bin", Buffer.from("old"));
  const w = visit(files, caches);
  assert.equal((await w.start({ ...kit, tables }, { saving: false })).res, true);
  assert.ok((await w.ask(ask100)).res && (await w.ask({ ...ask100, stack: 40 })).res);
  for (let i = 0; i < 100 && caches.held.size !== 3; i++) await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual([...caches.held.keys()].sort(), [ENGINE, ...tables].sort());
  const last = visit(files, caches);
  assert.equal((await last.start({ ...kit, tables })).res, true);
  assert.ok((await last.ask({ ...ask100, stack: 40 })).res);
  assert.deepEqual(last.asked, [], "the next visit asks for nothing");
});
for (const [what, caches] of [["may not be looked at", () => { throw new DOMException("denied", "SecurityError"); }], ["does not open", { open: async () => { throw new DOMException("denied", "SecurityError"); } }], ["never answers", { open: () => new Promise(() => {}) }], ["is not there", undefined]]) {
  test(`a cache that ${what} does not stop the solver`, { timeout: 60000 }, async () => {
    const w = visit({ [ENGINE]: wasm, plain: raw }, caches);
    assert.equal((await w.start(kit)).res, true);
    assert.ok((await w.ask(ask100)).res);
  });
}
