// The hosted copy's data as plain JSON: the same to the last byte, and the first part answers everything at 100 bb as the whole file does.
//   node --test trainer/test/speed/pack.test.mjs      CHARTS=<other preflop.bin> ENGINE=<its engine.wasm> checks charts that lie elsewhere
import test from "node:test";
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import zlib from "node:zlib";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { at100, pack, packSolved, prepare, read, reader } from "../../pack.mjs";
import { bytesOf, entries } from "../../web/js/stored.js";
import { lists, needs, texts } from "../../loads.mjs";

const { limited } = createRequire(import.meta.url)("../phone/limits.cjs");
const web = fileURLToPath(new URL("../../web/", import.meta.url));
const raw = fs.readFileSync(process.env.CHARTS || web + "data/preflop.bin");
const wasm = fs.readFileSync(process.env.ENGINE || web + "data/engine.wasm");
const app = reader();
const parts = pack(raw, app).map((t) => Buffer.from(t));
const open = parts.map((p) => app.tables(p));
const lines = (text) => text.toString().split("\n");

test("the parts put together are preflop.bin to the last byte", () => {
  const back = Buffer.from(app.build(open));
  assert.equal(back.length, raw.length);
  assert.ok(back.equals(raw));
  assert.ok(Buffer.from(app.build([open[1], open[0]])).equals(raw), "in any order");
  const size = parts.reduce((a, p) => a + zlib.gzipSync(p, { level: 6 }).length, 0);
  assert.ok(size < zlib.gzipSync(raw, { level: 9 }).length, `as a host sends it, no bigger than the file of bytes: ${size}`);
});
test("sums of any kind come back, and damage is noticed", async () => {
  // Rows that add up to 0, 255, 256 and 1020, in a file with one entry of each length.
  const own4 = (k) => 2 ** 42 + k;
  const entry = (key, na, f) => { const b = Buffer.alloc(10 + na * 169); b.writeBigUInt64LE(BigInt(key)); b[8] = na; b[9] = 169; for (let a = 0; a < na; a++) for (let i = 0; i < 169; i++) b[10 + a * 169 + i] = f(a, i); return b; };
  const own = Buffer.concat([Buffer.from("POKEYBP4"), Buffer.from([4, 0, 0, 0]), entry(own4(5), 1, () => 255), entry(own4(6), 2, (a, i) => (a ? i : 256 - i) % 256), entry(own4(2 ** 41 + 3), 3, () => 0), entry(own4(2 ** 41 + 6), 4, () => 255)]);
  assert.ok(pack(own, app));
  assert.throws(() => pack(Buffer.concat([Buffer.from("POKEYBP4"), Buffer.from([1, 0, 0, 0]), entry(5, 1, () => 255)]), app), /does not know/);
  assert.equal(pack(Buffer.concat([own, Buffer.from("BYHAND01")]), app), null, "a file with more in it is not taken for one of these");
  assert.equal(read(Buffer.from("something else")), null);
  assert.throws(() => app.tables(Buffer.from(lines(parts[0]).toSpliced(5, 1).join("\n"))), /not whole/);
  assert.throws(() => app.tables(parts[0].subarray(0, 5000)));
});
const solved = ["multi"].flatMap((d) => fs.readdirSync(web + "data/" + d).filter((f) => f.endsWith(".bin")).map((f) => `${web}data/${d}/${f}`));
test("every multiway pot comes back to the last byte, and one that is short is noticed", () => {
  for (const f of solved) {
    const b = fs.readFileSync(f);
    const text = packSolved(b, bytesOf);
    assert.ok(Buffer.from(bytesOf(text)).equals(b[0] === 0x1f ? zlib.gunzipSync(b) : b), f);
    assert.throws(() => bytesOf(text.slice(0, -100)));
    const j = JSON.parse(text);
    j.nodes[0].ev[0].pop();
    assert.throws(() => bytesOf(`{"about":"",\n"head":${lines(text)[1].slice(7, -1)},\n"ranges":${JSON.stringify(j.ranges)},"nodes":${JSON.stringify(j.nodes)}}`), /not whole/);
  }
});
test("what goes out can be read: JSON with a word about it, numbers and one record a line, nothing encoded", () => {
  for (const text of [...parts.map(String), ...solved.map((f) => packSolved(fs.readFileSync(f), bytesOf))]) {
    const j = JSON.parse(text);
    assert.ok(j.about.length > 100);
    assert.ok(text.length < 16 * 2 ** 20);
    if (j.charts) assert.equal(lines(text).length, j.charts.length + 2);
    JSON.parse(text, (k, v) => (k !== "about" && typeof v === "string" && v.length > 60 && assert.fail(`a long string in ${k}`), v));
  }
  const { spot, hands, charts } = JSON.parse(parts[0]);
  assert.ok(charts.every((c) => c.spot.length === spot.length && c.rows.every((r) => r.length === (c.hands || hands).length)));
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
    WebAssembly, AbortController, performance, TextEncoder, TextDecoder, Response, crypto, setTimeout: (f, ms) => setTimeout(f, Math.min(ms, 20)), clearTimeout, navigator: {},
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
const named = (stem, b) => `https://host/data/${stem}-${createHash("sha256").update(b).digest("hex").slice(0, 12)}.json`;
const [FIRST, REST] = [named("charts-100", parts[0]), named("charts-rest", parts[1])];
const kit = { engine: "wasm", tables: [FIRST, REST] };
const good = { wasm, [FIRST]: parts[0], [REST]: parts[1], plain: raw };
const truth = engine(raw);
const at = (stack) => ({ op: "preflop", line: ["f"], stack });
const same = (m, req) => assert.ok(m.res && JSON.stringify(m.res) === JSON.stringify(JSON.parse(truth(req))), m.error || "other numbers");

test("the other stacks are fetched when something asks for them", async () => {
  const w = worker({ ...good });
  assert.equal((await w.start(kit)).res, true);
  same(await w.ask(at(100)), at(100));
  assert.deepEqual(w.asked.sort(), [FIRST, "wasm"].sort());
  same(await w.ask(at(40)), at(40));
  same(await w.ask(at(100)), at(100));
  assert.deepEqual(w.asked.sort(), [FIRST, REST, "wasm"].sort());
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
    console.log(`memory after all charts, ${k ? "tables" : "plain"}: ${(w.memory() / 1e6).toFixed(1)} MB`);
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
  const w = worker({ ...good, [FIRST]: "cut", plain: "cut" });
  w.start(kit);
  const r = await w.ask({ op: "equity", a: "AA", b: "KK", board: "" });
  assert.ok(r.res, r.error);
});
test("charts that came damaged are fetched afresh once, and never taken as they are", async () => {
  const half = parts[0].subarray(0, 5000);
  const other = Buffer.from(String(parts[1]).replace(/"rows":\[\[\d/, '"rows":[[9'));
  const w = worker({ ...good, [FIRST]: half, [FIRST + " reload"]: parts[0], [REST]: other, [REST + " reload"]: parts[1] });
  assert.equal((await w.start(kit)).res, true);
  same(await w.ask(at(100)), at(100));
  same(await w.ask(at(200)), at(200));
  assert.ok(!w.asked.includes("plain"));
  for (const bad of [half, other, 404]) {
    const v = worker({ ...good, [FIRST]: bad });
    assert.match((await v.start(kit)).error, /could not be fetched/);
    v.files[FIRST] = parts[0];
    same(await v.ask(at(100)), at(100));
  }
});
test("a page of the last release, which knows only its own packed charts, gets the plain ones from a new script", async () => {
  const w = worker({ ...good });
  assert.equal((await w.start({ engine: "wasm", charts: ["first", "rest"] })).res, true);
  same(await w.ask(at(40)), at(40));
  assert.deepEqual(w.asked.sort(), ["plain", "wasm"]);
});
test("without a connection there is an error, no bigger file is tried, and the next question starts again", async () => {
  const w = worker({ ...good, [FIRST]: "cut" });
  assert.match((await w.start(kit)).error, /could not be fetched/);
  assert.ok(!w.asked.includes("plain"));
  assert.match((await w.ask(at(100))).error, /could not be fetched/);
  w.files[FIRST] = parts[0];
  same(await w.ask(at(100)), at(100));
  w.files[REST] = "cut";
  assert.match((await w.ask(at(40))).error, /could not be fetched/);
  same(await w.ask(at(100)), at(100));
  w.files[REST] = parts[1];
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
test("the page asks for its data after every style and script, and no module waits for data while it loads", () => {
  const page = fs.readFileSync(web + "index.html", "utf8");
  const last = Math.max(page.lastIndexOf('rel="stylesheet"'), page.lastIndexOf('rel="modulepreload"'), page.lastIndexOf("<script"));
  assert.ok(page.indexOf('as="fetch"') > last);
  // An await outside every function holds up all that imports the module. As a plain function's body such a text does not parse.
  const plain = (text) => text.replace(/^(import|export)\b[^;(=]*?from "[^"]*";/gm, "").replace(/^export \{[^}]*\};?/gm, "").replace(/^export (default )?/gm, "").replaceAll("import.meta", "({})");
  const holds = (text) => { try { return void new Function(plain(text)); } catch (e) { return e.message; } };
  assert.ok(holds("export const a = 1;\nlet b = await a;"), "the check sees one that does wait");
  const all = fs.readdirSync(web + "js").filter((f) => f.endsWith(".js"));
  assert.deepEqual(all.filter((f) => holds(fs.readFileSync(`${web}js/${f}`, "utf8"))), []);
});
test("a folder that has not switched to large files keeps its files as they were, and turn cards are found either way", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-pack-"));
  const was = [globalThis.window, globalThis.fetch];
  try {
    const file = (l) => `{\n"about":"x",\n${l.map((b) => `"${b}":{"is":"${b}"}`).join(",\n")}\n}\n`;
    const boards = Array.from({ length: 65 }, (_, i) => `b${i}`);
    const cards = { "index.json": JSON.stringify({ pots: { "btn-bb": boards } }), ...Object.fromEntries([0, 1, 2].map((i) => [`btn-bb-${i + 1}.json`, file(boards.slice(i * 30, (i + 1) * 30))])) };
    for (const [switched, count] of [[[], 3], [["next"], 1]]) {
      for (const d of ["js", "css", "data/next"]) fs.mkdirSync(path.join(dir, d), { recursive: true });
      for (const f of ["index.html", "data/preflop.bin", ...["js", "css"].flatMap((d) => fs.readdirSync(web + d).map((x) => `${d}/${x}`))]) fs.copyFileSync(web + f, path.join(dir, f));
      fs.writeFileSync(path.join(dir, "data/engine.wasm"), wasm);
      for (const [f, t] of Object.entries(cards)) fs.writeFileSync(path.join(dir, "data/next", f), t);
      const { names } = await prepare(dir, switched);
      const { files } = JSON.parse(fs.readFileSync(path.join(dir, names.next), "utf8"));
      const all = Object.values(files).flatMap((x) => (Array.isArray(x) ? x.map(([, p]) => p) : [x]));
      assert.equal(all.length, count);
      if (!switched.length) assert.deepEqual(all.map((p) => fs.readFileSync(path.join(dir, p), "utf8")), [1, 2, 3].map((i) => cards[`btn-bb-${i}.json`]));
      globalThis.window = { pokeyData: names };
      const asked = [];
      globalThis.fetch = async (u) => (asked.push(String(u)), new Response(fs.readFileSync(path.join(dir, String(u).replace(/^.*\/data\//, "data/")))));
      const { load } = await import(`../../web/js/next-card.js?${count}`);
      const x = { match: "btn-bb", board: "b64", root: { ev: 0, mix: [] }, reply: { ev: 0, mix: [] } };
      assert.equal(await load(x), null); // of another solution, but its file was found
      assert.ok(asked.at(-1).endsWith(all.at(-1)), asked.at(-1));
      fs.rmSync(dir, { recursive: true });
    }
  } finally {
    [globalThis.window, globalThis.fetch] = was;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test("a copy made ready names files that are there, and other names for other content", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-pack-"));
  try {
    const names = [];
    for (const more of ["", "\n"]) {
      fs.rmSync(dir, { recursive: true }); // an export starts in an empty folder: joined files of the round before are no modules of this one
      for (const d of ["js", "css", "data", "data/flops", "data/next", "data/turns"]) fs.mkdirSync(path.join(dir, d), { recursive: true });
      for (const f of ["index.html", "data/preflop.bin", "data/flops/index.json", ...entries(JSON.parse(fs.readFileSync(web + "data/flops/index.json"))).map((x) => `data/flops/${x.id}.bin`), ...["js", "css"].flatMap((d) => fs.readdirSync(web + d).map((x) => d + "/" + x))]) fs.copyFileSync(web + f, path.join(dir, f));
      fs.writeFileSync(path.join(dir, "data/engine.wasm"), Buffer.concat([wasm, Buffer.from(more && [0, 1, 0])]));
      const cards = { "btn-bb-1.json": '{\n"about":"x",\n"a":1\n}\n', "utg-bb-1.json": `{\n"about":"x",\n"b":${more ? 2 : 1}\n}\n`, "index.json": '{"pots":{"btn-bb":["a"],"utg-bb":["b"]}}' };
      const turns = { "btn-bb.json": '{"a":1}', "btn-bb-cards-1.json": `{"b":1}${more}`, "index.json": '{"lines":[],"pots":{"btn-bb":1}}' };
      const plain = { next: cards, turns };
      for (const [kind, l] of Object.entries(plain)) for (const [f, t] of Object.entries(l)) fs.writeFileSync(path.join(dir, `data/${kind}`, f), t);
      await prepare(dir, ["next", "multi", "flops"]);
      const page = fs.readFileSync(path.join(dir, "index.html"), "utf8");
      const k = JSON.parse(page.match(/<meta name="pokey-data" content='([^']+)'>/)[1]);
      for (const f of [k.engine, ...k.tables, k.flops, "data/engine.wasm"]) assert.ok(fs.existsSync(path.join(dir, f)), f); // the plain engine for pages and scripts of older versions
      k.of = {};
      for (const [kind, was] of Object.entries(plain)) {
        const { files, ...list } = JSON.parse(fs.readFileSync(path.join(dir, k[kind]), "utf8"));
        assert.ok(isDeepStrictEqual(list, JSON.parse(was["index.json"])), `${kind}: the list says the same`);
        for (const [f, p] of Object.entries(files)) {
          if (kind === "next") assert.equal(p.length, 1), assert.equal(p[0][0], 0); // cut anew: here each pot is one file, from its first flop on
          assert.equal(fs.readFileSync(path.join(dir, kind === "next" ? p[0][1] : p), "utf8"), was[kind === "next" ? `${f}-1.json` : `${f}.json`], `${kind}: every line stays as it is`);
        }
        assert.ok(Object.keys(files).length === 2 && Object.keys(was).every((f) => !fs.existsSync(path.join(dir, `data/${kind}`, f))), `${kind}: and is there only under a name that changes with it`);
        k.of[kind] = files;
      }
      const l = entries(JSON.parse(fs.readFileSync(path.join(dir, k.flops), "utf8")));
      assert.ok(l.length && l.every((x) => fs.existsSync(path.join(dir, x.file))));
      assert.ok(page.includes(`href="${k.flops}"`) && !page.includes("data/flops/index.json"), "the list is asked for ahead under its name");
      assert.ok(!fs.readdirSync(dir, { recursive: true }).some((f) => f.endsWith(".bin")), "no file of raw bytes");
      assert.equal(page.match(/pokey-data" content/g).length, 1);
      assert.ok(page.indexOf('name="pokey-data"') < page.indexOf("window.pokeyData = kit"), "the names stand before the script that reads them");
      assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "files.json"), "utf8")).set, k.set);
      names.push(k);
    }
    assert.notEqual(names[0].engine, names[1].engine);
    assert.notEqual(names[0].set, names[1].set);
    assert.deepEqual(names[0].tables, names[1].tables);
    for (const [kind, same, other] of [["next", "btn-bb", "utg-bb"], ["turns", "btn-bb", "btn-bb-cards-1"]]) {
      const at = (k, f) => JSON.stringify(names[k].of[kind][f]);
      assert.equal(at(0, same), at(1, same));
      assert.notEqual(at(0, other), at(1, other));
      assert.notEqual(names[0][kind], names[1][kind]);
    }
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});
