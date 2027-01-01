// Several flops in one file on the hosted copy: they come out as they went in, are fetched once, kept on the device within a limit, and a
// file that is missing or damaged leaves the app solving the flop itself.
//   node --test trainer/test/speed/packs.test.mjs      LIBRARY=<folder of .bin files with an index.json> packs those too
import test, { after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { install, stopWorkers } from "../core/shim.mjs";
import { FLOPS, flopFor, joined, packFlops, recut, sameFlop, together } from "../../pack.mjs";
import { alike, listText } from "../../plain.mjs";
import { Near } from "../../web/js/rows.js";
import { ALL, CALL, VERSION, laterOnes, liveOf, plan } from "../../batches.mjs";

/* ---------- a small IndexedDB: enough for js/kept-files.js, with a disk that can be full ---------- */
const disk = { files: new Map(), notes: new Map(), room: Infinity };
const used = () => [...disk.files.values()].reduce((s, b) => s + b.byteLength, 0);
globalThis.indexedDB = {
  open(name) {
    if (name !== "pokey-files") throw new Error("SecurityError"); // the flops solved here (js/flop-pool.js) stay in memory
    const q = {};
    const db = {
      createObjectStore: () => {},
      transaction() {
        const t = {};
        const later = [];
        const was = { files: new Map(disk.files), notes: new Map(disk.notes) };
        const store = (name) => ({
          get: (k) => ((r) => (later.push(() => (r.result = disk[name].get(k))), r))({}),
          getAll: () => ((r) => (later.push(() => (r.result = [...disk[name].values()])), r))({}),
          put: (v, k = v.name) => (later.push(() => disk[name].set(k, v)), {}),
          delete: (k) => (later.push(() => disk[name].delete(k)), {}),
        });
        setTimeout(() => {
          later.forEach((f) => f());
          if (used() <= disk.room) return t.oncomplete?.();
          Object.assign(disk, was);
          t.onabort?.();
        });
        return Object.assign(t, { objectStore: store });
      },
    };
    setTimeout(() => ((q.result = db), q.onupgradeneeded?.(), q.onsuccess()));
    return q;
  },
};

install();
after(stopWorkers);
const load = (f) => import(`../../web/js/${f}`);
const { entries, flopOf, stored } = await load("stored.js");
const kept = await load("kept-files.js");
const rest = () => new Promise((r) => setTimeout(r, 30));

/* ---------- flops: the sample one under several names, each a little different ---------- */
const { raw: bin } = flopFor("a-b", "", fs.readFileSync(fileURLToPath(new URL("../flops/btn-bb4-Kd8c5h.bin", import.meta.url))));
/** With another head: `more` in it. */
const flop = (more) => {
  const n = 4 + bin.readUInt32LE(0);
  const head = Buffer.from(JSON.stringify({ ...JSON.parse(bin.subarray(4, n)), ...more }));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(head.length);
  return Buffer.concat([size, head, bin.subarray(n)]);
};
const made = Array.from({ length: 5 }, (_, i) => flopFor("a-b", `a-b-${i}`, flop({ n: i })));
const named = (stem, text) => [`data/flops/${stem}-${createHash("sha256").update(text).digest("hex").slice(0, 12)}.json`, Buffer.from(text)];
const [packName, packBytes] = named("a-b-3", packFlops(made.slice(0, 3), flopOf));
const [soloName, soloBytes] = named("a-b-1", packFlops([made[3]], flopOf));
const list = async () => [...made.slice(0, 3).map((x) => ({ id: x.id, file: packName })), { id: "a-b-3", file: soloName }];

/* ---------- the host ---------- */
let asked = [];
let host = {};
const real = globalThis.fetch;
const web = new URL("../../web/", import.meta.url).href;
const hosted = () => {
  globalThis.pokeyData = { flops: "data/flops/index.json" };
  globalThis.fetch = async (u) => {
    const f = String(u).slice(web.length);
    asked.push(f);
    await new Promise((r) => setTimeout(r, 5));
    const b = typeof host[f] === "function" ? host[f]() : host[f];
    if (b === "offline") throw new TypeError("Failed to fetch");
    return { ok: !!b, status: b ? 200 : 404, arrayBuffer: async () => new Uint8Array(b).buffer };
  };
};
/** The module as after a reload: nothing in memory. */
let visit = 0;
const anew = () => import(`../../web/js/stored.js?visit=${++visit}`).then((m) => m.stored);
beforeEach(async () => {
  await rest();
  disk.files.clear(), disk.notes.clear(), (disk.room = Infinity), (asked = []);
  host = { [packName]: packBytes, [soloName]: soloBytes };
  hosted();
});
after(() => (globalThis.fetch = real));
const same = (buf, i) => assert.ok(sameFlop(buf, made[i].raw), `flop ${i} is what it was`);

test("flops of one file come out to the last byte, and it is fetched once, also for two at the same time", async () => {
  const get = await anew();
  const [a, b] = await Promise.all([get("flops", "a-b-0", list), get("flops", "a-b-2", list)]);
  same(a, 0), same(b, 2);
  same(await get("flops", "a-b-1", list), 1);
  assert.deepEqual(asked, [packName]);
  same(await get("flops", "a-b-3", list), 3);
  assert.deepEqual(asked, [packName, soloName], "a flop with a file of its own still works");
});
test("the next visit needs no connection for what was opened", async () => {
  await (await anew())("flops", "a-b-0", list);
  await rest();
  host = { [packName]: "offline", [soloName]: "offline" };
  asked = [];
  const get = await anew();
  same(await get("flops", "a-b-2", list), 2);
  assert.deepEqual(asked, []);
  await assert.rejects(get("flops", "a-b-3", list), (e) => e.lost && /could not be loaded/.test(e.message));
});
test("a damaged file is asked for once more, and never used or kept", async () => {
  const bad = Buffer.from(packBytes);
  bad[bad.length >> 1] ^= 1;
  let n = 0;
  host[packName] = () => (n++ ? packBytes : bad);
  same(await (await anew())("flops", "a-b-0", list), 0);
  assert.equal(n, 2);
  host[packName] = bad;
  await rest();
  disk.files.clear();
  await assert.rejects((await anew())("flops", "a-b-0", list), (e) => e.lost);
  await rest();
  assert.equal(disk.files.size, 0);
  // Damaged on the device: fetched anew.
  host[packName] = packBytes;
  disk.files.set(packName, new Uint8Array(bad).buffer);
  same(await (await anew())("flops", "a-b-1", list), 1);
});
test("a missing file, and one asked for again once it is there", async () => {
  delete host[packName];
  const get = await anew();
  await assert.rejects(get("flops", "a-b-0", list), (e) => e.lost);
  await assert.rejects(get("flops", "no such flop", list), (e) => e.lost);
  host[packName] = packBytes;
  same(await get("flops", "a-b-0", list), 0);
});
test("a missing file says that there is a new version where that is why, on the hosted copy and behind our own server's worker", async () => {
  delete host[packName];
  const get = await anew();
  const newer = (e) => e.lost && e.newer === true && /new version of Pokey\. Load the page again/.test(e.message);
  globalThis.pokeyNewer = async () => true;
  await assert.rejects(get("flops", "a-b-0", list), newer);
  globalThis.pokeyNewer = async () => false;
  await assert.rejects(get("flops", "a-b-0", list), (e) => e.lost && !e.newer);
  delete globalThis.pokeyNewer;
  delete globalThis.pokeyData;
  globalThis.fetch = async () => ({ ok: false, status: 410 }); // web/sw.js
  await assert.rejects(get("flops", "a-b-0"), newer);
  globalThis.fetch = async () => ({ ok: false, status: 404 });
  await assert.rejects(get("flops", "a-b-0"), (e) => e.lost && !e.newer);
});
test("a device that is full or stores nothing: the flop opens all the same", async () => {
  disk.room = 1000;
  same(await (await anew())("flops", "a-b-0", list), 0);
  await rest();
  assert.equal(disk.files.size, 0);
  assert.equal(await kept.keep("x", new ArrayBuffer(5000)), false);
  // Room for some: the oldest half goes and the new one is kept.
  disk.room = 2500;
  for (const n of ["one", "two"]) assert.equal(await kept.keep(n, new ArrayBuffer(1000)), true), await new Promise((r) => setTimeout(r, 3));
  assert.equal(await kept.keep("three", new ArrayBuffer(1000)), true);
  assert.deepEqual([...disk.files.keys()], ["two", "three"]);
});
test("the limit: what was not opened for longest goes first", async () => {
  const pause = () => new Promise((r) => setTimeout(r, 3));
  for (const n of ["a", "b", "c", "d"]) await kept.keep(n, new ArrayBuffer(100), 400), await pause();
  assert.ok(await kept.take("a"));
  await rest();
  await Promise.all([kept.keep("e", new ArrayBuffer(100), 400), kept.keep("f", new ArrayBuffer(100), 400)]);
  assert.deepEqual([...disk.files.keys()].sort(), ["a", "d", "e", "f"]);
  assert.equal(disk.notes.size, 4);
  assert.equal(await kept.keep("huge", new ArrayBuffer(200), 400), false, "one file does not push out all others");
  assert.equal(disk.files.size, 4);
});
test("the .bin files of our own server and the iPhone app are read as before", async () => {
  delete globalThis.pokeyData;
  globalThis.fetch = real;
  const b = await (await anew())("flops", "btn-bb4-Kd8c5h");
  assert.ok(Buffer.from(b).equals(bin));
  await assert.rejects(stored("flops", "none"), (e) => e.lost);
});

test("which flops share a file: one kind of pot each, big ones alone, and new flops leave the older files alone", () => {
  const f = (match, id, kb) => ({ match, id, text: "x".repeat(kb * 1000) });
  const names = (l) => together(l, 100e3).map((x) => x.flops.map((y) => y.id).join(""));
  const now = [f("p", "a", 40), f("p", "b", 40), f("p", "C", 300), f("p", "d", 15), f("q", "e", 40)];
  assert.deepEqual(names(now), ["abd", "C", "e"]);
  assert.deepEqual(names([...now.slice(0, 4), f("p", "g", 40), now[4]]), ["abd", "C", "g", "e"]);
});
test("a flop comes out of its file to the last number: hands that never get there, suits that are alike or not, ranges of its own, and it says when something is missing", () => {
  const dir = fileURLToPath(new URL("../../web/data/flops/", import.meta.url));
  const some = ["co-bb-AhJh6h", "co-bb-Js8h4h", "co-bb-5d4h3s"].map((id) => flopFor("co-bb", id, fs.readFileSync(`${dir}${id}.bin`)));
  // One of them with another weight for one hand, so that it cannot use the ranges of the others.
  const h = JSON.parse(bin.subarray(4, 4 + bin.readUInt32LE(0)));
  h.weights[0][3] = 123;
  const text = packFlops(some, flopOf); // reads each one back
  packFlops([made[0], flopFor("a-b", "odd", flop({ weights: h.weights }))], flopOf);
  assert.throws(() => flopOf(text, "co-bb-none"), /not in this file/);
  const j = JSON.parse(text);
  assert.ok(j.about.length > 100 && JSON.stringify(j, (k, v) => (k !== "about" && typeof v === "string" && v.length > 60 && assert.fail(`a long string in ${k}`), v)));
  const at = text.indexOf('"ev":[[', text.indexOf('"id":"co-bb-Js8h4h"'));
  assert.throws(() => flopOf(text.slice(0, at + 7) + text.slice(text.indexOf(",", at) + 1), "co-bb-Js8h4h"), /not whole/);
  assert.ok(!sameFlop(some[0].raw, some[1].raw));
});
test("of hands that differ only by suits one stands for all, but never where one of them is played or worth otherwise; files of the longer form are read, too", () => {
  const dir = fileURLToPath(new URL("../../web/data/flops/", import.meta.url));
  const b = (id) => fs.readFileSync(`${dir}${id}.bin`);
  const [even, odd] = [["co-bb", "co-bb-AhJh6h"], ["sb-bb", "sb-bb-AdKcTc"]].map(([m, id]) => flopFor(m, id, b(id)));
  assert.ok(alike(even.raw) && !alike(odd.raw));
  for (const x of [even, odd]) {
    const text = packFlops([x], flopOf); // compares
    assert.equal(/"every":1/.test(text), x === odd);
    const before = flopFor(x.match, x.id, b(x.id), true);
    const old = packFlops([before], flopOf, true);
    assert.ok(!/"rows":2|"every"/.test(old) && old.length > 1.1 * text.length);
    assert.ok(sameFlop(flopOf(old, x.id), flopOf(text, x.id)));
  }
});
test("rows of numbers come back whichever way they were written, in any order of hands", () => {
  let seed = 7;
  const any = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const [a, b] = [new Near(60), new Near(60)];
  const ways = new Set();
  for (let k = 0; k < 300; k++) {
    const cells = [...Array(60).keys()].filter(() => any(5)).sort((x, y) => (x * 7) % 60 - (y * 7) % 60);
    const old = a.past[any(a.past.length || 1)];
    const lists = k % 3 ? undefined : [cells.map(() => any(900) - 450)];
    const row = cells.map((c, i) => [() => any(65536) - 32768, () => (old ? old[c] : 0) + any(3) - 1, () => (lists ? Math.round(lists[0][i] / 9) || 0 : 3 * i), () => 0][k % 4]());
    const text = JSON.parse(JSON.stringify(a.write(cells, row, lists)));
    ways.add(text[0] % 4 + 4 * Math.min(2, text[0] >> 2 && 2 - ((text[0] >> 2) & 1)));
    assert.deepEqual([...b.read(cells, text, lists)], row);
  }
  assert.ok(ways.size > 6, [...ways].join());
  assert.throws(() => new Near(3).read([0, 1, 2], [4, 1, 2, 3]), /not whole/);
  assert.throws(() => new Near(3).read([0, 1, 2], [8, 1, 2, 3]), /not whole/);
  assert.throws(() => new Near(3).read([0, 1, 2], [0, 1, 2]), /not whole/);
});
test("small pots share a file, each with what its own flops have in common, and turn cards are cut into files of about one size", () => {
  const dir = fileURLToPath(new URL("../../web/data/flops/", import.meta.url));
  const of = (match, n) => fs.readdirSync(dir).filter((f) => f.startsWith(`${match}-`)).slice(0, n).map((f) => flopFor(match, f.slice(0, -4), fs.readFileSync(dir + f)));
  const l = [...of("co-bb", 3), ...of("utg-hj5", 2), ...of("sb-bb5", 2)];
  const [one, ...none] = joined(together(l));
  assert.ok(!none.length && one.match === "pots" && one.flops.length === 7);
  assert.equal(JSON.parse(packFlops(one.flops, flopOf)).shared.length, 3); // packFlops reads each one back
  const size = (match, id, kb) => ({ match, id, text: "x".repeat(kb * 1000) });
  const names = (x) => joined(together(x, 100e3), 100e3).map((y) => y.flops.map((z) => z.id).join(""));
  assert.deepEqual(names([size("p", "a", 45), size("p", "b", 45), size("p", "c", 30), size("q", "d", 40), size("r", "e", 90), size("s", "f", 40)]), ["ab", "cd", "e", "f"]);
  const file = (from, n) => `{\n"about":"what",\n${Array.from({ length: n }, (_, i) => `"b${from + i}":{"is":"${"y".repeat(100)}"}`).join(",\n")}\n}\n`;
  const cut = recut([file(0, 30), file(30, 30), file(60, 5)], 3000);
  assert.deepEqual(cut.map(([i]) => i), [0, 22, 44]);
  assert.deepEqual(cut.flatMap(([, t]) => Object.keys(JSON.parse(t)).slice(1)), Array.from({ length: 65 }, (_, i) => `b${i}`));
});
test("the short list says the same as the long one, whatever its entries hold", () => {
  const long = JSON.parse(fs.readFileSync(fileURLToPath(new URL("../flops/index.json", import.meta.url))));
  const more = Array.from({ length: 6 }, (_, i) => ({ ...structuredClone(long[0]), id: `x${i}`, ev: [i, 1], ...(i > 3 && { note: "n", w: 0.5 }), file: `f${i >> 1}` }));
  const l = [...more, { ...long[0], match: "other", file: "f9" }];
  const text = listText(l);
  assert.equal(JSON.stringify(entries(JSON.parse(text))), JSON.stringify(l));
  assert.equal(entries(long), long, "a plain list is taken as it is");
  const [a, b] = entries(JSON.parse(text));
  a.line.push("z");
  assert.notEqual(b.line.at(-1), "z", "no two entries share a part");
});
test("the list that ships says what its pots have in common once, and names every flop there is", () => {
  const dir = fileURLToPath(new URL("../../web/data/flops/", import.meta.url));
  const text = fs.readFileSync(dir + "index.json", "utf8");
  const l = entries(JSON.parse(text));
  assert.ok(!Array.isArray(JSON.parse(text)));
  assert.equal(listText(l), text);
  assert.deepEqual(l.map((x) => x.id + ".bin").sort(), fs.readdirSync(dir).filter((f) => f.endsWith(".bin")).sort());
});
test("publishing: no call has more than its paths and bytes, no version more than 512 files, and neither the live page nor the new one ever lacks a file", () => {
  const data = (x, n, size) => Array.from({ length: n }, (_, i) => [`data/flops/${x}-${i.toString(16).padStart(12, "0")}.json`, size]);
  const app = (n) => [["index.html", 1e5], ...Array.from({ length: n }, (_, i) => [`js/a${i}.js`, 1e4])];
  /** Goes through the calls as the host does. `was`, `now`: [[name, bytes]] of the live and the new version. */
  const steps = (was, now, opt) => {
    const live = new Map(was.map(([f, bytes]) => [f, { sum: "", bytes }]));
    const sizes = new Map(now);
    const have = new Map(was);
    const calls = plan(now, live, opt);
    let fresh = false;
    for (const c of calls) {
      assert.ok(c.add.length + c.remove.length <= 256 && c.add.reduce((s, f) => s + sizes.get(f), 0) <= 64 * 2 ** 20);
      assert.ok(c.remove.every((f) => have.has(f) && !sizes.has(f)));
      c.remove.forEach((f) => have.delete(f)), c.add.forEach((f) => have.set(f, sizes.get(f)));
      assert.ok(have.size <= VERSION && [...have.values()].reduce((a, b) => a + b, 0) <= ALL, `${have.size} files`);
      fresh ||= c.add.includes("index.html");
      if (!fresh) assert.ok(!c.add.some((f) => live.has(f)), "nothing of the live page is written over before index.html");
      if (!opt?.early) assert.ok((fresh ? [...sizes.keys()] : [...live.keys()]).every((f) => have.has(f)), "a file is missing on the way");
    }
    assert.deepEqual([...have.keys()].sort(), [...sizes.keys()].sort());
    return calls;
  };
  assert.equal(steps([], app(5)).length, 1);
  assert.equal(steps([...data("old", 20, 1e5), ...app(90)], [...data("new", 20, 1e5), ...app(90)]).length, 1, "with little data one call does for everything");
  // Room for both; 200 new ones and 150 old ones that leave are too many paths for one call.
  const roomy = steps([...data("old", 150, 5e5), ...app(90)], [...data("new", 200, 5e5), ...app(90)]);
  assert.ok(roomy.length > 2);
  // The live version is nearly full: some data comes with index.html, and as many leave there.
  const full = steps([...data("old", 330, 1e5), ...app(80)], [...data("new", 150, 6e5), ...app(80)]);
  const turn = full.find((c) => c.add.includes("index.html"));
  assert.ok(turn.add.some((f) => f.startsWith("data/")) && turn.remove.length);
  // Few files but nearly all the bytes a version may hold: again some come with index.html as others leave.
  const heavy = steps([...data("old", 100, 15e5), ...app(20)], [...data("new", 90, 15e5), ...app(20)]);
  const swap = heavy.find((c) => c.add.includes("index.html"));
  assert.ok(swap.add.some((f) => f.startsWith("data/")) && swap.remove.length);
  assert.throws(() => plan(data("new", 200, 15e5)), /a version holds 256/);
  // A great many old files leave after the app, in calls of their own.
  const many = steps([...data("old", 400, 1e4), ...app(20)], [...data("new", 10, 1e4), ...app(20)]);
  assert.ok(many.length > 1 && many.slice(1).every((c) => !c.add.length && c.remove.length <= CALL.files));
  // No way without a gap: refused, or said so.
  const [was, now] = [[...data("old", 400, 1e5), ...app(90)], [...data("new", 400, 1e5), ...app(90)]];
  assert.throws(() => plan(now, new Map(was.map(([f, bytes]) => [f, { bytes }]))), /no room.*--early/);
  assert.ok(steps(was, now, { early: true }).some((c) => c.early));
  assert.throws(() => plan([...data("new", 500, 1), ...app(90)]), /holds 512/);
  assert.throws(() => plan([["data/a-0123456789ab.json", 40 * 2 ** 20]]), /bigger/);
});
test("publishing: where modules change their names, those an open page may still ask for stay for one release", () => {
  const page = '<link rel="modulepreload" href="js/home.js">';
  const live = new Map(["index.html", "js/app.js", "js/home.js", "js/practice.js", "css/old.css", "data/flops/a-1.json"].map((f) => [f, { sum: "x", bytes: 10 }]));
  const files = [["index.html", 9, "a"], ["js/app.js", 9, "b"], ["js/in-practice.js", 9, "c"]];
  const gone = (o) => plan(files, live, o).flatMap((c) => c.remove).sort();
  assert.deepEqual(gone({ keep: laterOnes(page) }), ["css/old.css", "data/flops/a-1.json", "js/home.js"]);
  assert.deepEqual(gone(), ["css/old.css", "data/flops/a-1.json", "js/home.js", "js/practice.js"]);
  assert.throws(() => plan(files, live, { keep: laterOnes(page), most: 3 }), /no room/); // what stays counts
  // From then on: the files of the page that is live stay, all of them, and those of the release before it go.
  const keep = laterOnes('<link rel="modulepreload" href="js/app.js"><link rel="modulepreload" href="js/in-home-0123abcd.js">');
  assert.deepEqual(["js/in-home-0123abcd.js", "js/in-study-saved-0123abcd.js", "js/in-home-99999999.js", "js/practice.js", "js/app.js", "css/in-0123abcd.js"].filter(keep), ["js/in-home-0123abcd.js", "js/in-study-saved-0123abcd.js"]);
});
test("publishing: what is there with the same content is not sent again, and an app of more files than one call takes goes out by its changes", () => {
  const sum = (x) => createHash("sha256").update(x).digest("hex");
  const app = ["index.html", ...Array.from({ length: 260 }, (_, i) => `js/a${i}.js`)].map((f) => [f, 1e4, sum(f)]);
  const pack = ["data/flops/p-0123456789ab.json", 1e6, sum("p")];
  const now = [...app, pack];
  const listed = (l) => JSON.stringify({ files: l.map(([path, size, sha256]) => ({ path, size, sha256 })) });
  const was = app.map(([f, n, s]) => [f, n, f === "js/a7.js" ? sum("older") : s]);
  assert.deepEqual(plan(now, liveOf(listed([...was, ["js/gone.js", 1, sum("gone")]]))), [{ add: [pack[0], "index.html", "js/a7.js"], remove: ["js/gone.js"] }]);
  const sums = was.map(([f, , s]) => `${s}  ./${f}`).join("\n"); // without sizes, which is enough as long as nothing is old
  assert.deepEqual(plan(now, liveOf(sums)), [{ add: [pack[0], "index.html", "js/a7.js"], remove: [] }]);
  assert.throws(() => plan(now, liveOf(`${sums}\n${sum("gone")}  js/gone.js`)), /does not say how big js\/gone\.js/);
  assert.deepEqual(plan(now, liveOf(listed(now))), [{ add: ["index.html"], remove: [] }], "nothing new");
  const names = now.map(([f]) => f).join("\n");
  assert.throws(() => plan(now, liveOf(names)), /261 files.*Give LIVE with sums/, "names alone do not say that a file is the same");
  assert.throws(() => plan(now), /Give LIVE with sums/);
  assert.throws(() => liveOf('{"error": "no"}'), /list_files/);
});
test("every flop of the library that ships comes out of its file as it went in", () => {
  const dir = fileURLToPath(new URL("../../web/data/flops/", import.meta.url));
  const l = entries(JSON.parse(fs.readFileSync(dir + "index.json", "utf8")));
  const packs = together(l.map((x) => flopFor(x.match, x.id, fs.readFileSync(`${dir}${x.id}.bin`))), FLOPS);
  assert.deepEqual(packs.flatMap((x) => x.flops.map((f) => f.id)).sort(), l.map((x) => x.id).sort());
  assert.ok(packs.every((x) => x.size <= FLOPS), "no file is slow to fetch");
});
/** hosted.sh itself says which files the copy of the last commit has: nothing is counted here by a rule of its own. A new release stands beside the old one for a while, so the warning comes before the version is full. */
test("the hosted copy of the last commit stays well under what a version holds", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hosted-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const files = execFileSync("sh", [fileURLToPath(new URL("../../hosted.sh", import.meta.url)), path.join(dir, "copy")], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1e8 }).split("\n").filter((f) => f && fs.existsSync(path.join(dir, "copy", f)));
  assert.ok(files.includes("index.html") && files.some((f) => f.startsWith("data/flops/")), "it is the list of the copy");
  t.diagnostic(`${files.length} files of ${VERSION}`);
  assert.ok(files.length <= VERSION * 0.9, `${files.length} files, and a version holds ${VERSION}`);
});
test("a whole library", { skip: !process.env.LIBRARY }, () => {
  const l = entries(JSON.parse(fs.readFileSync(path.join(process.env.LIBRARY, "index.json"))));
  const all = l.map((x) => flopFor(x.match, x.id, fs.readFileSync(path.join(process.env.LIBRARY, x.id + ".bin"))));
  const g = joined(together(all));
  assert.equal(g.flatMap((x) => x.flops).length, l.length);
  for (const x of g) assert.equal(JSON.parse(packFlops(x.flops, flopOf)).flops.length, x.flops.length);
});

test("our own server's app: solved flops stay within their room on the device, and the app's own files are never let go", async () => {
  const stores = new Map();
  const caches = {
    async open(n) {
      if (!stores.has(n)) stores.set(n, new Map());
      const m = stores.get(n);
      const k = (x) => x.url || String(x);
      return { match: async (x) => m.get(k(x))?.clone(), put: async (x, r) => void m.set(k(x), r), delete: async (x) => m.delete(k(x)), keys: async () => [...m.keys()].map((url) => ({ url })) };
    },
  };
  const print = (t) => createHash("sha256").update(t).digest("base64url").slice(0, 22);
  const files = { "index.html": "page", "js/app.js": "code", ...Object.fromEntries(["a", "b", "c"].map((x) => [`data/flops/${x}.bin`, x])) };
  const names = Object.keys(files);
  // As the server lists them; the sizes are made up.
  const list = { version: "1", shell: names.slice(0, 2).map((f) => [f, print(files[f]), 100e6]), flops: names.slice(2).map((f) => [f, print(files[f]), 60e6]) };
  const heard = {};
  const g = { caches, crypto, btoa, URL, Response, Set, Map, console, location: { origin: "https://app.test" }, registration: { scope: "https://app.test/" }, clients: { matchAll: async () => [], claim: async () => {} }, skipWaiting: async () => {}, addEventListener: (n, f) => (heard[n] = f),
    fetch: async (u) => { const f = new URL(u.url || u).pathname.slice(1); return f === "precache.json" ? new Response(JSON.stringify(list)) : f in files ? new Response(files[f]) : new Response("", { status: 404 }); } };
  g.self = g;
  vm.runInNewContext(fs.readFileSync(new URL("../../web/sw.js", import.meta.url), "utf8"), g);
  const fire = async (name, more = {}) => {
    const jobs = [];
    let r;
    heard[name]({ ...more, waitUntil: (p) => jobs.push(p), respondWith: (p) => (r = p) });
    const got = r && (await (await r).text());
    for (const p of jobs) await p;
    return got;
  };
  await fire("install");
  const get = (f) => fire("fetch", { clientId: "page", request: { url: "https://app.test/" + f, method: "GET", mode: "cors" } });
  for (const x of ["a", "b", "c"]) assert.equal(await get(`data/flops/${x}.bin`), x);
  const here = () => [...stores.get("pokey-files").keys()].map((u) => new URL(u).pathname.slice(1)).sort();
  assert.deepEqual(here(), ["data/flops/b.bin", "data/flops/c.bin", "index.html", "js/app.js"]);
  assert.equal(await get("data/flops/a.bin"), "a", "one that was let go is fetched again");
});

test("a stored flop whose file is gone is not solved here instead; with the file back it opens again", async () => {
  delete globalThis.pokeyData;
  let tries = 0;
  globalThis.fetch = (u) => (/btn-bb4-Kd8c5h\.bin$/.test(String(u)) ? (tries++, Promise.reject(new TypeError("offline"))) : real(u));
  const D = await load("drills.js");
  const P = await load("flop-pool.js");
  await D.flopsIn;
  const entry = D.flops().find((x) => x.id === "btn-bb4-Kd8c5h");
  await assert.rejects(D.fullHand({ entry, hero: 0 }), (e) => e.unsolved && /could not be loaded/.test(e.message));
  assert.ok(tries > 0 && P.inLibrary(entry));
  assert.equal(P.kept().length, 0);
  globalThis.fetch = real;
  await rest();
  const h = await D.fullHand({ entry, hero: 0 });
  h.stop();
  assert.equal(h.entry.id, entry.id);
});
