// Does another engine.wasm give the very answers of the one before it? For an engine that only learned something new: then stored answers and measured figures stand as they are.
//   slot.sh nice node trainer/test/core/same-engine.mjs OLD.wasm [NEW.wasm]
// 20 turns and rivers that Practice deals, solved to the app's own goals by the app's own worker; one route from a stored flop to the river as Study walks it; a flop after 24 rounds with all its
// tables; charts and equities. Compared is the text the page gets, to its last character, and for the flop every bit of the tables. If all is equal, trainer/engine/same-answers.json says so, and late-measure.mjs and
// late-data.mjs take the new engine for the old one. Any difference is told, the file is left alone and the exit code is 1.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { install, nested, rng, stopWorkers, workers, Worker } from "./shim.mjs";

const me = fileURLToPath(import.meta.url);
const web = new URL("../../web/", import.meta.url);
const digest = (b) => createHash("sha256").update(b).digest("hex");
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

if (process.argv[2] === "route") {
  // One engine to a process, for the app has only one.
  install({ library: "bare", data: { "engine.wasm": process.argv[3] } });
  nested.cores = 3;
  const { Tree, libraryIndex, openFlop } = await import("../../web/js/tree.js");
  const e = (await libraryIndex()).find((x) => x.match === "btn-bb" && x.board === "Ks7s4d") || (await libraryIndex()).find((x) => x.match === "btn-bb");
  const tree = await openFlop(e.id);
  tree.patience = 600000; // no clock may decide where a solve ends
  const out = [];
  let ms = 0;
  let steps = [];
  const at = async () => {
    const t = performance.now();
    const v = await tree.node(steps);
    ms += performance.now() - t;
    return v;
  };
  const step = async (want) => {
    const v = await at();
    const i = v.acts.findIndex((a) => a.t === want);
    if (i < 0) throw new Error(`no ${want} at ${steps.join(".")}`);
    steps = [...steps, i];
  };
  for (const w of ["x", "b", "c", "2c", "x", "b", "c", "9h", "x", "b"]) w.length === 2 ? (steps = [...steps, w]) : await step(w);
  await at();
  for (const [k, v] of [...tree.cache].sort(([a], [b]) => (a < b ? -1 : 1))) if (v?.hands) out.push([k, v.exploit, v.acts, [...v.hands].map(([c, x]) => [c, [...x.freq], x.ev && [...x.ev]]), v.reach.map((r) => digest(Buffer.from(Float32Array.from(r).buffer)))]);
  await stopWorkers();
  fs.writeSync(1, JSON.stringify({ id: e.id, ms, nodes: out.length, streets: [...new Set(out.map(([k]) => k.split(".").filter((x) => /[cdhs]/.test(x)).length))], sum: digest(JSON.stringify(out)) }));
  process.exit(0);
}

const [, , old, now = fileURLToPath(new URL("data/engine.wasm", web))] = process.argv;
const files = [old, now];
const bad = [];
const same = (what, a, b) => {
  if (a === b) return true;
  let i = 0;
  while (a[i] === b[i]) i++;
  bad.push(what);
  console.log(`DIFFERENT ${what} at ${i}: ${a.slice(Math.max(0, i - 40), i + 40)}  |  ${b.slice(Math.max(0, i - 40), i + 40)}`);
  return false;
};

/* ---------- what Practice asks ---------- */
install({ library: "bare", data: { "engine.wasm": old } });
globalThis.pokeyAllSpots = false;
// Without the hands solved ahead (data/late): Practice takes its rivers from there, and then none is solved that could be compared.
const { fetch: read } = globalThis;
globalThis.fetch = (u) => read(String(u).includes("/data/late/") ? new URL("none", web) : u);
nested.cores = 3;
Math.random = rng(11);
const D = await import("../../web/js/drills.js");
await D.flopsIn;
const asked = { 8: new Map(), 10: new Map() };
const collect = () => { for (const w of workers) for (const m of w.sent) if (m.req?.op === "solveTo" && asked[m.req.board.length]) asked[m.req.board.length].set(JSON.stringify(m.req), m.req); };
const pool = [...D.DRILLS.filter((d) => d.plan?.street?.some((s) => s > 1)), ...D.lateDrills()];
for (let i = 0; i < 60 && (asked[8].size < 10 || asked[10].size < 10); i++) {
  await pool[i % pool.length].make({ level: 2 }).catch((e) => console.log("  not dealt:", e.message));
  collect();
}
await stopWorkers();
const spots = [...[...asked[8].values()].slice(0, 10), ...[...asked[10].values()].slice(0, 10)];
console.log(`${pool.length} drills; ${spots.filter((s) => s.board.length === 8).length} turns and ${spots.filter((s) => s.board.length === 10).length} rivers`);

/* ---------- the same to both ---------- */
nested.helpers = false;
const made = files.map((f) => {
  install({ library: "bare", data: { "engine.wasm": f } });
  const w = new Worker(new URL("js/worker.js", web));
  const wait = new Map();
  let id = 0;
  w.onmessage = ({ data }) => { if (data.progress || !wait.has(data.id)) return; const [ok, no] = wait.get(data.id); wait.delete(data.id); data.error ? no(new Error(data.error)) : ok(data.res); };
  w.postMessage({ boot: true, wasm: new URL("data/engine.wasm", web).href, preflop: new URL("data/preflop.bin", web).href });
  return (req) => new Promise((ok, no) => (wait.set(++id, [ok, no]), w.postMessage({ id, req })));
});
const times = { turn: [0, 0], river: [0, 0] };
for (const [n, s] of spots.entries()) {
  const text = ["", ""];
  const ms = [0, 0];
  let nodes = 0;
  for (const k of n % 2 ? [1, 0] : [0, 1]) { // the Mac is never quiet: take turns at going first
    const t = performance.now();
    const info = await made[k]({ ...s, maxMs: 3600000 });
    ms[k] = performance.now() - t;
    const all = [info];
    const walk = async (steps) => {
      const v = await made[k]({ op: "node", steps });
      all.push(v);
      nodes++;
      for (const [i, a] of v.acts.entries()) if (!(a.t === "f" || a.t === "c" || (a.t === "x" && v.player === 1))) await walk([...steps, i]).catch((e) => all.push([steps, i, e.message]));
    };
    await walk([]);
    text[k] = JSON.stringify(all);
  }
  const kind = s.board.length === 8 ? "turn" : "river";
  times[kind][0] += ms[0], (times[kind][1] += ms[1]);
  console.log(`${same(`${kind} ${s.board}`, ...text) ? "equal" : "DIFFERENT"}  ${kind} ${s.board}  ${JSON.parse(text[0])[0].iters} rounds, ${nodes / 2} decisions, ${text[0].length} characters  ${ms.map((x) => (x / 1000).toFixed(2)).join(" and ")} s`);
}

/* ---------- charts and equities ---------- */
let small = 0;
for (const line of [[], ["f"], ["f", "f", "f"], ["r2.5"], ["f", "f", "f", "r2.5", "f"], ["f", "f", "f", "r2.5", "f", "r11"], ["f", "f", "r2.5", "f", "r11"], ["f", "f", "f", "f", "r3"]]) for (const n of [6, 2]) {
  const both = await Promise.all(made.map((ask) => ask({ op: "preflop", line, ...(n === 2 && { players: 2 }) }).then((x) => JSON.stringify(x), (e) => e.message)));
  same(`chart ${n} ${line}`, ...both), small++;
}
for (const board of ["", "Ks7h3c", "Ks7h3c2s", "Ks7h3c2s9d"]) for (const [a, b] of [["AhKd", "QQ+,AKs"], ["JTs,99", "22+,AJo+"]]) {
  const both = await Promise.all(made.map((ask) => ask({ op: "equity", a, b, board }).then((x) => JSON.stringify(x), (e) => e.message)));
  same(`equity ${a} ${b} ${board}`, ...both), small++;
}
console.log(`${small} charts and equities`);
await stopWorkers();

/* ---------- a flop, all its tables ---------- */
const FLOP = { board: "Td9h4h", pot: 5.5, stack: [97.5, 97.5], ranges: ["22-JJ,A2s-AQs,K8s+,Q9s+,J9s+,T8s+,97s+,86s+,75s+,AJo-ATo,KJo+,QJo", "22+,A2s+,K5s+,Q8s+,J8s+,T8s+,97s+,86s+,A8o+,KTo+,QTo+,JTo"], maxMb: 3000 };
const tables = files.map((f) => {
  const x = new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(f)), { env: { now_ms: () => performance.now() } }).exports;
  const take = (r) => { const v = BigInt.asUintN(64, r); const [q, n] = [Number(v >> 32n), Number(v & 0xffffffffn)]; const b = new Uint8Array(x.memory.buffer, q, n).slice(); x.free(q, n); return b; };
  const ask = (q) => { const b = new TextEncoder().encode(JSON.stringify(q)); const p = x.alloc(b.length); new Uint8Array(x.memory.buffer, p, b.length).set(b); const r = x.call(p, b.length); x.free(p, b.length); return JSON.parse(new TextDecoder().decode(take(r))); };
  const first = ask({ op: "solve", ...FLOP });
  if (first.error) throw new Error(first.error);
  const t = performance.now();
  const end = ask({ op: "more", iters: 24, ms: 1e9 });
  const ms = performance.now() - t;
  const cards = new Float32Array(take(x.share(0, 0, 0, 0, 0)).buffer)[0];
  const nodes = JSON.stringify([ask({ op: "node", steps: [] }), ask({ op: "node", steps: [0] })]);
  let size = 0;
  const sums = Array.from({ length: cards }, (_, c) => { const b = take(x.share(8, c, 0, 0, 0)); size += b.length; return digest(b); });
  return { text: JSON.stringify([end, nodes, sums]), mb: first.mb, ms, size };
});
same("flop tables", tables[0].text, tables[1].text);
console.log(`flop after 24 rounds: ${bad.includes("flop tables") ? "DIFFERENT" : "equal"}, ${Math.round(tables[0].size / 1e6)} MB of tables, ${tables.map((t) => (t.ms / 1000).toFixed(2)).join(" and ")} s; memory it says it needs: ${tables.map((t) => t.mb).join(" and ")} MB`);

/* ---------- a stored flop and on ---------- */
const route = files.map((f) => JSON.parse(execFileSync(process.execPath, [me, "route", f], { encoding: "utf8", maxBuffer: 1e8, stdio: ["ignore", "pipe", "inherit"] })));
same("stored flop route", route[0].sum, route[1].sum);
console.log(`${route[0].id} to the river: ${route[0].sum === route[1].sum ? "equal" : "DIFFERENT"}, ${route[0].nodes} decisions on ${route[0].streets.length} streets, ${route.map((r) => (r.ms / 1000).toFixed(1)).join(" and ")} s`);

for (const [k, [a, b]] of Object.entries(times)) console.log(`${k}s: old ${(a / 1000).toFixed(1)} s, new ${(b / 1000).toFixed(1)} s, ${(b / a).toFixed(2)} of the time`);
if (spots.length < 20) bad.push("fewer than 20 spots");
if (bad.length) { console.log("NOT the same:", bad.join("; ")); process.exit(1); }
const list = new URL("../../engine/same-answers.json", import.meta.url);
const known = fs.existsSync(list) ? JSON.parse(fs.readFileSync(list)) : {};
const [a, b] = files.map((f) => digest(fs.readFileSync(f)).slice(0, 12));
if (a !== b) fs.writeFileSync(list, JSON.stringify({ ...known, [b]: { as: known[a]?.as || a, shown: new Date().toLocaleDateString("sv"), spots: spots.map((s) => s.board), decisions: route[0].nodes } }, null, 1) + "\n");
console.log(`${b} answers as ${a}`);
process.exit(0);
