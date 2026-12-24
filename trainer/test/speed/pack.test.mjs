// The packed charts: the same to the last byte, and the first part answers everything at 100 bb as the whole file does.
//   node --test trainer/test/speed/pack.test.mjs      CHARTS=<other preflop.bin> ENGINE=<its engine.wasm> checks charts that lie elsewhere
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { at100, pack, prepare, read, unpacker } from "../../pack.mjs";
import { lists, needs, texts } from "../../loads.mjs";

const { limited } = createRequire(import.meta.url)("../phone/limits.cjs");
const web = fileURLToPath(new URL("../../web/", import.meta.url));
const raw = fs.readFileSync(process.env.CHARTS || web + "data/preflop.bin");
const wasm = fs.readFileSync(process.env.ENGINE || web + "data/engine.wasm");
const app = unpacker();
const parts = await pack(raw, app);
const open = await Promise.all(parts.map((p) => app.inflate(p)));

test("the parts put together are preflop.bin to the last byte", () => {
  const back = Buffer.from(app.build(open));
  assert.equal(back.length, raw.length);
  assert.ok(back.equals(raw));
  assert.ok(Buffer.from(app.build([open[1], open[0]])).equals(raw), "in any order");
  assert.deepEqual([...app.ORDER].sort((a, b) => a - b), Array.from({ length: 169 }, (_, i) => i));
  const size = parts.reduce((a, p) => a + p.length, 0);
  assert.ok(size < 0.8 * zlib.gzipSync(raw, { level: 9 }).length, `smaller than a host would make it: ${size}`);
});
test("sums of any kind come back, and damage is noticed", async () => {
  // Rows that add up to 0, 255, 256 and 1020, in a file with one entry of each length.
  const entry = (key, na, f) => { const b = Buffer.alloc(10 + na * 169); b.writeBigUInt64LE(BigInt(key)); b[8] = na; b[9] = 169; for (let a = 0; a < na; a++) for (let i = 0; i < 169; i++) b[10 + a * 169 + i] = f(a, i); return b; };
  const own = Buffer.concat([Buffer.from("POKEYBP4"), Buffer.from([4, 0, 0, 0]), entry(5, 1, () => 255), entry(6, 2, (a, i) => (a ? i : 256 - i) % 256), entry(2 ** 44 + 3, 3, () => 0), entry(2 ** 44 + 6, 4, () => 255)]);
  assert.ok(await pack(own, app));
  assert.equal(await pack(Buffer.concat([own, Buffer.from("BYHAND01")]), app), null, "a file with more in it goes out as it is");
  assert.equal(read(Buffer.from("something else")), null);
  assert.throws(() => app.build([open[0].slice(0, -1)]), /damaged/);
});

function engine(charts) {
  const x = new WebAssembly.Instance(new WebAssembly.Module(wasm), { env: { now_ms: () => performance.now() } }).exports;
  const put = (b) => { const p = x.alloc(b.length); new Uint8Array(x.memory.buffer, p, b.length).set(b); return p; };
  assert.ok(x.load(put(charts), charts.length));
  return (req) => {
    const b = Buffer.from(JSON.stringify(req));
    const p = put(b);
    const r = BigInt.asUintN(64, x.call(p, b.length));
    x.free(p, b.length);
    const [q, n] = [Number(r >> 32n), Number(r & 0xffffffffn)];
    const s = Buffer.from(new Uint8Array(x.memory.buffer, q, n)).toString();
    x.free(q, n);
    return s;
  };
}
test("at 100 bb the first part gives the answers of the whole file, at every table and size, and nowhere else is it asked", () => {
  const [some, all] = [engine(app.build([open[0]])), engine(raw)];
  let seen = 0;
  const walk = (line, opt, deep) => {
    const ask = { op: "preflop", line, ...opt };
    const text = all(ask);
    if (some(ask) !== text) assert.fail(`another answer for ${JSON.stringify(ask)}`);
    seen++;
    const pf = JSON.parse(text);
    if (pf.over || pf.error || !deep) return;
    for (const a of pf.acts) walk([...line, a.t === "r" ? (a.allin ? "a" : "r" + a.to) : a.t], opt, deep - (a.t === "f" ? 0 : 1));
    // Sizes nobody trained, which the engine reads as the nearest one.
    if (deep > 2) for (const to of [3.3, 7, 22]) if (to > pf.toCall + 1) walk([...line, "r" + to], opt, 1);
  };
  const few = 4;
  for (const players of [2, 3, 4, 5, 6, 7, 8, 9]) for (const big of [false, true]) walk([], { players, ...(big && { big }) }, players > 6 ? few - 1 : few);
  walk([], { stacks: Array(6).fill(100) }, 2);
  assert.ok(seen > 5000, `${seen} spots`);
  const other = { op: "preflop", line: [], stack: 40 };
  assert.notEqual(some(other), all(other), "for other stacks the rest is needed");
  assert.ok(read(raw).some(at100) && !read(raw).every(at100));
});

/** js/worker.js by itself. `files`: name -> bytes, a number (a status), or "cut" for no connection. */
function worker(files) {
  const asked = [];
  let hear;
  const back = new Map();
  const g = {
    WebAssembly, performance, TextEncoder, TextDecoder, DecompressionStream, Response, Blob, crypto, setTimeout: (f, ms) => setTimeout(f, Math.min(ms, 20)), clearTimeout, navigator: {},
    fetch: async (u, how) => {
      asked.push(u + (how?.cache ? " " + how.cache : ""));
      const f = files[u + " " + how?.cache] ?? files[u];
      if (f === "cut" || f === undefined) throw new TypeError("Failed to fetch");
      return typeof f === "number" ? new Response("{}", { status: f }) : new Response(f);
    },
    postMessage: (m) => (m.id ? back.get(m.id)(m) : hear?.(m)),
  };
  g.self = g;
  vm.createContext(g);
  vm.runInContext(fs.readFileSync(web + "js/worker.js", "utf8"), g);
  let id = 0;
  return {
    asked, files,
    memory: () => vm.runInContext("x.memory.buffer.byteLength", g),
    start: (kit, more) => new Promise((res) => {
      hear = (m) => m.coming === undefined && res(m);
      g.onmessage({ data: { boot: true, wasm: "wasm", preflop: "plain", kit, saving: true, ...more } });
    }),
    ask: (req) => new Promise((res) => { back.set(++id, res); g.onmessage({ data: { id, req } }); }),
  };
}
const kit = { engine: "wasm", charts: ["first", "rest"], sums: await Promise.all(parts.map(async (p) => Buffer.from(await crypto.subtle.digest("SHA-256", p)).toString("hex"))) };
const good = { wasm, first: parts[0], rest: parts[1], plain: raw };
const truth = engine(raw);
const at = (stack) => ({ op: "preflop", line: ["f"], stack });
const same = (m, req) => assert.ok(m.res && JSON.stringify(m.res) === JSON.stringify(JSON.parse(truth(req))), m.error || "other numbers");

test("the other stacks are fetched when something asks for them", async () => {
  const w = worker({ ...good });
  assert.equal((await w.start(kit)).res, true);
  same(await w.ask(at(100)), at(100));
  assert.deepEqual(w.asked.sort(), ["first", "wasm"]);
  same(await w.ask(at(40)), at(40));
  same(await w.ask(at(100)), at(100));
  assert.deepEqual(w.asked, ["first", "wasm", "rest"]);
});
test("the charts need little memory, the engine being given them in pieces", { skip: !WebAssembly.Module.exports(new WebAssembly.Module(wasm)).some((e) => e.name === "load_more") && "this engine takes only whole files: run trainer/build.sh" }, async () => {
  const lines = [[], ["f"], ["f", "f", "r2.5"], ["c", "c"], ["r2.5", "c", "f", "r12"], ["r4.2", "f", "f"]];
  for (const k of [kit, undefined]) {
    const w = worker({ ...good, wasm: limited(wasm, 14) });
    assert.equal((await w.start(k)).res, true);
    for (const stack of [100, 20, 40, 60, 200]) for (const players of [2, 6, 8]) for (const line of lines.map((l) => (players === 2 ? l.slice(0, 1) : l))) {
      const req = { op: "preflop", line, stack, players };
      same(await w.ask(req), req);
    }
    const mixed = { op: "preflop", line: ["f"], stacks: [100, 40, 20, 200, 100, 60] };
    same(await w.ask(mixed), mixed);
    console.log(`memory after all charts, ${k ? "packed" : "plain"}: ${(w.memory() / 1e6).toFixed(1)} MB`);
  }
});
test("a device without room for all of them keeps the charts for 100 bb", async () => {
  const small = raw.length > 8e6 ? 9 : 6;
  for (const k of [kit, undefined]) {
    const w = worker({ ...good, wasm: limited(wasm, small) });
    await w.start(k);
    await w.ask(at(100));
    assert.match((await w.ask(at(40))).error, /too little memory/);
    same(await w.ask(at(100)), at(100));
  }
});
test("a sum of equity does not wait for the charts", async () => {
  const w = worker({ ...good, first: "cut", plain: "cut" });
  w.start(kit);
  const r = await w.ask({ op: "equity", a: "AA", b: "KK", board: "" });
  assert.ok(r.res, r.error);
});
for (const [name, bad] of [["missing", { first: 404 }], ["damaged", { first: parts[0].subarray(0, 5000) }], ["of another version", { rest: 404 }], ["with other numbers", { rest: zlib.deflateRawSync(Buffer.from(open[1]).fill(9, 200000, 200100)) }]]) {
  test(`packed charts that are ${name} make way for the plain ones`, async () => {
    const w = worker({ ...good, ...bad });
    await w.start(kit);
    same(await w.ask(at(100)), at(100));
    same(await w.ask(at(200)), at(200));
    assert.ok(w.asked.includes("plain"));
  });
}
test("without a connection there is an error, no bigger file is tried, and the next question starts again", async () => {
  const w = worker({ ...good, first: "cut" });
  assert.match((await w.start(kit)).error, /could not be fetched/);
  assert.ok(!w.asked.includes("plain"));
  assert.match((await w.ask(at(100))).error, /could not be fetched/);
  w.files.first = parts[0];
  same(await w.ask(at(100)), at(100));
  w.files.rest = "cut";
  assert.match((await w.ask(at(40))).error, /could not be fetched/);
  same(await w.ask(at(100)), at(100));
  w.files.rest = parts[1];
  same(await w.ask(at(40)), at(40));
});
test("an old plain file beside a new engine is fetched afresh once", async () => {
  const w = worker({ wasm, plain: Buffer.from("POKEYBP9...."), "plain reload": raw });
  assert.equal((await w.start()).res, true);
  same(await w.ask(at(100)), at(100));
  assert.ok(w.asked.includes("plain reload"), w.asked.join());
});

test("the page asks for all modules of a screen together (else run: node trainer/loads.mjs)", () => {
  for (const [f, t] of Object.entries(texts())) assert.ok(fs.readFileSync(web + f, "utf8") === t, `${f} is out of date: run node trainer/loads.mjs`);
  for (const l of Object.values(lists())) for (const f of l) assert.ok(fs.existsSync(web + "js/" + f), f);
  assert.ok(needs(web, ["app.js"]).includes("util.js"));
});
test("a copy made ready names files that are there, and other names for other content", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-pack-"));
  try {
    const names = [];
    for (const more of ["", "\n"]) {
      for (const d of ["js", "css", "data"]) fs.mkdirSync(path.join(dir, d), { recursive: true });
      for (const f of ["index.html", "data/preflop.bin", ...["js", "css"].flatMap((d) => fs.readdirSync(web + d).map((x) => d + "/" + x))]) fs.copyFileSync(web + f, path.join(dir, f));
      fs.writeFileSync(path.join(dir, "data/engine.wasm"), Buffer.concat([wasm, Buffer.from(more && [0, 1, 0])]));
      await prepare(dir);
      const page = fs.readFileSync(path.join(dir, "index.html"), "utf8");
      const k = JSON.parse(page.match(/<meta name="pokey-data" content='([^']+)'>/)[1]);
      for (const f of [k.engine, ...k.charts, "data/engine.wasm", "data/preflop.bin"]) assert.ok(fs.existsSync(path.join(dir, f)), f); // the plain ones for pages and scripts of older versions
      assert.equal(page.match(/pokey-data" content/g).length, 1);
      assert.ok(page.indexOf('name="pokey-data"') < page.indexOf("window.pokeyData = kit"), "the names stand before the script that reads them");
      assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "files.json"), "utf8")).set, k.set);
      names.push(k);
    }
    assert.notEqual(names[0].engine, names[1].engine);
    assert.notEqual(names[0].set, names[1].set);
    assert.deepEqual(names[0].charts, names[1].charts);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});
