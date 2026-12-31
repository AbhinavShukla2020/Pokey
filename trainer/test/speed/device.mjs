// How long the engine takes on turns and rivers to come within so much of the end (bot/eval/DEVICE-SPEED.md).
//   node trainer/test/speed/device.mjs SPOTS.json pick|judge|all REPEATS WAY [WAY ...]
// A way is ENGINE.wasm, or ENGINE.wasm=16 or ENGINE.wasm=32 for tables of so many bits. They take turns every few rounds, a, b, b, a, ...,
// so that whatever else the computer does falls on all of them alike. Time is the processor's own (user), of this one thread.
import fs from "node:fs";

const [, , file, which, repeats, ...ways] = process.argv;
const GOALS = [0.01, 0.005, 0.003];
const spots = JSON.parse(fs.readFileSync(file)).filter((s) => which === "all" || s.pick === (which === "pick"));
const code = new Map();
const engine = (f) => {
  if (!code.has(f)) code.set(f, new WebAssembly.Module(fs.readFileSync(f)));
  const x = new WebAssembly.Instance(code.get(f), { env: { now_ms: () => performance.now() } }).exports;
  const call = (req) => {
    const b = new TextEncoder().encode(JSON.stringify(req));
    const p = x.alloc(b.length);
    new Uint8Array(x.memory.buffer, p, b.length).set(b);
    const r = BigInt.asUintN(64, x.call(p, b.length));
    const v = JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, Number(r >> 32n), Number(r & 0xffffffffn))));
    x.free(p, b.length);
    x.free(Number(r >> 32n), Number(r & 0xffffffffn));
    if (v.error) throw new Error(v.error);
    return v;
  };
  return { call, size: () => x.memory.buffer.byteLength };
};
const mid = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const clock = () => process.threadCpuUsage().user / 1000;
/** One solve by every way, side by side. */
const race = ({ req }, back) => {
  const { target, maxMs, ...q } = req;
  const goals = [...GOALS, target];
  const step = q.board.length > 8 ? 40 : 8;
  const all = ways.map((way) => {
    const [f, bits] = way.split("=");
    const e = engine(f);
    e.call({ ...q, op: "solve", ...(bits && { bits: +bits }) });
    return { e, got: [], ms: 0, checks: 0, exploit: 1, iters: 0 };
  });
  const order = back ? [...all].reverse() : all;
  for (let i = 0; all.some((a) => a.got.length < goals.length); i++) {
    for (const a of i % 2 ? [...order].reverse() : order) {
      if (a.got.length === goals.length) continue;
      let t = clock();
      a.e.call({ op: "more", iters: step, blind: true });
      a.ms += clock() - t;
      t = clock();
      const r = a.e.call({ op: "more", iters: 0 });
      a.checks += clock() - t;
      Object.assign(a, { exploit: r.exploit, iters: r.iters, ev: r.ev[0] });
      while (a.got.length < goals.length && (a.exploit <= goals[a.got.length] || a.iters >= 6000)) a.got.push(a.iters < 6000 ? { ms: a.ms, rounds: a.iters } : { ms: Infinity, rounds: Infinity });
    }
  }
  return all.map((a) => ({ got: a.got, exploit: a.exploit, ev: a.ev, mb: a.e.size() / 1e6, v: JSON.stringify(a.e.call({ op: "node", steps: [] }).hands), checks: a.checks, per: a.ms / a.iters }));
};
/** The same as web/js/worker.js does it for the app, measuring only now and then: seconds in all, to the goal. */
const unmeasured = new Function("was", "now", "target", "step", /function unmeasured\([^)]*\) \{\n([\s\S]*?)\n\}\n/.exec(fs.readFileSync(new URL("../../web/js/worker.js", import.meta.url), "utf8"))[1]);
function* solve(e, q, target) {
  const step = q.board.length > 8 ? 40 : 8;
  let was, r = { exploit: 1, iters: 0 };
  while (r.exploit > target && r.iters < 6000) {
    for (let n = unmeasured(was, r, target, step); n > 0; n -= step) yield e.call({ op: "more", iters: Math.min(n, step), blind: true });
    was = r;
    yield (r = e.call({ op: "more", iters: step, ms: 1e7 }));
  }
}
const app = ({ req }, back) => {
  const { target, maxMs, ...q } = req;
  const all = ways.map((way) => {
    const [f, bits] = way.split("=");
    const e = engine(f);
    const t = clock();
    e.call({ ...q, op: "solve", ...(bits && { bits: +bits }) });
    return { on: solve(e, q, target), ms: clock() - t, rounds: 0 };
  });
  const order = back ? [...all].reverse() : all;
  for (let i = 0; all.some((a) => !a.done); i++) for (const a of i % 2 ? [...order].reverse() : order) {
    if (a.done) continue;
    const t = clock();
    const x = a.on.next();
    a.ms += clock() - t;
    if (x.done) a.done = true;
    else a.rounds = x.value.iters;
  }
  return all;
};
const sum = new Map(ways.map((w) => [w, { turn: [], river: [] }]));
const whole = new Map(ways.map((w) => [w, { turn: [], river: [] }]));
for (const s of spots) {
  const all = ways.map(() => []);
  for (let k = 0; k < +repeats; k++) race(s, k % 2).forEach((r, i) => all[i].push(r));
  const apps = ways.map(() => []);
  for (let k = 0; k < +repeats; k++) app(s, k % 2).forEach((r, i) => apps[i].push(r));
  const kind = s.req.board.length === 8 ? "turn" : "river";
  console.log(`\n${s.name} (${kind}, goal ${s.req.target * 100}%), seconds and rounds to ${GOALS.map((g) => g * 100 + "%").join(", ")} and the goal`);
  ways.forEach((w, i) => {
    const a = all[i];
    const t = apps[i].map((x) => x.ms / 1000);
    whole.get(w)[kind].push(mid(t));
    const at = a[0].got.map((g, j) => ({ rounds: g.rounds, s: mid(a.map((x) => x.got[j].ms)) / 1000 }));
    const last = a.map((x) => x.got.at(-1).ms / 1000);
    sum.get(w)[kind].push(at);
    console.log(`  ${w.replace(/.*\//, "").padEnd(30)} ${at.map((x) => `${x.s.toFixed(3)} s ${String(x.rounds).padStart(5)}`).join(" | ")} | ${Math.min(...last).toFixed(3)}-${Math.max(...last).toFixed(3)} | ${(1000 * mid(a.map((x) => x.per)) | 0) / 1000} ms a round | as in the app ${mid(t).toFixed(3)} s (${Math.min(...t).toFixed(3)}-${Math.max(...t).toFixed(3)}), ${apps[i][0].rounds} | ${a[0].mb.toFixed(1)} MB | value ${a[0].ev} | ${(a[0].exploit * 100).toFixed(4)}%${a.every((x) => x.v === a[0].v) ? "" : " | NOT THE SAME TWICE"}`);
  });
}
const mean = (x) => Math.exp(x.reduce((a, b) => a + Math.log(b), 0) / x.length);
console.log(`\nAgainst ${ways[0].replace(/.*\//, "")}: geometric means of time, rounds in brackets; worst spot at the goal`);
for (const kind of ["turn", "river"]) for (const w of ways.slice(1)) {
  const [a, b] = [sum.get(w)[kind], sum.get(ways[0])[kind]];
  if (!a.length) continue;
  console.log(`  ${kind.padEnd(5)} ${w.replace(/.*\//, "").padEnd(30)} ${a[0].map((_, j) => `${mean(a.map((x, i) => x[j].s / b[i][j].s)).toFixed(2)} (${mean(a.map((x, i) => x[j].rounds / b[i][j].rounds)).toFixed(2)})`).join("  ")}  worst ${Math.max(...a.map((x, i) => x.at(-1).s / b[i].at(-1).s)).toFixed(2)}  as in the app ${mean(whole.get(w)[kind].map((x, i) => x / whole.get(ways[0])[kind][i])).toFixed(2)}, worst ${Math.max(...whole.get(w)[kind].map((x, i) => x / whole.get(ways[0])[kind][i])).toFixed(2)}`);
}
