// Whole flops with check and three bet sizes on the device's own solver: how long to its own 0.14% (bot/eval/DEVICE-SPEED.md, "Flops").
//   node trainer/test/speed/flops.mjs ask OUT.json ID ...              writes down what the app asks, as in typed-flops.mjs
//   node trainer/test/speed/flops.mjs race SPOTS.json ROUNDS MB WAY ...   processor time of a round and what comes out, the engines in turn
//   node trainer/test/speed/flops.mjs solve SPOTS.json CORES MB WAY [ID]  the app's own worker with its helpers, to the end, by the clock
import fs from "node:fs";
import { install, nested, stopWorkers, workers } from "../core/shim.mjs";

const [, , what, file, ...rest] = process.argv;
const GOAL = 0.0014;
if (what === "ask") {
  install({ library: "bare" });
  globalThis.pokeyDeviceFlops = true;
  const { openFlop, Tree } = await import("../../web/js/tree.js");
  const { recorded } = await import("../../web/js/menu.js");
  const out = [];
  for (const id of rest) {
    const a = await openFlop(id);
    const root = await a.node([]);
    const t = new Tree({ ranges: root.reach, board: a.board, pot: a.start.pot, stacks: a.start.stacks, rake: a.rake, sizes: recorded(a.betting) });
    t.limit = { target: 1, maxMs: 1, maxMb: 3000 }; // only the question is wanted here
    await t.node([]).catch(() => {});
    const { req } = workers.flatMap((w) => w.sent).filter((m) => m.req?.op === "solveTo" && m.req.board.length === 6).at(-1);
    out.push({ id, req: { ...req, target: GOAL, maxMs: 1200000 } });
    console.log(id, req.ranges.map((r) => r.length).join("x"), JSON.stringify(req.sizes));
  }
  fs.writeFileSync(file, JSON.stringify(out));
  await stopWorkers();
}
const engine = (f) => {
  const x = new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(f)), { env: { now_ms: () => performance.now() } }).exports;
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
  return { call, mb: () => x.memory.buffer.byteLength / 1e6 };
};
if (what === "race") {
  const [rounds, maxMb, ...ways] = rest;
  for (const { id, req } of JSON.parse(fs.readFileSync(file))) {
    const all = ways.map((w) => {
      const e = engine(w);
      try { return { e, says: e.call({ ...req, maxMb: +maxMb, op: "solve" }).mb, ms: [] }; } catch (x) { return { no: x.message }; }
    });
    if (all.some((a) => a.no)) { console.log(id, all.map((a) => a.no || "fits").join(" | ")); continue; }
    for (let i = 0; i < +rounds; i++) for (const a of i % 2 ? [...all].reverse() : all) {
      const t = process.threadCpuUsage().user;
      a.last = a.e.call({ op: "more", iters: 1, ms: 1e7 });
      a.ms.push((process.threadCpuUsage().user - t) / 1000);
    }
    const mid = (l) => l.slice(5).sort((x, y) => x - y)[(l.length - 5) >> 1]; // the first rounds fill the tables
    const seen = all.map((a) => JSON.stringify(a.e.call({ op: "node", steps: [] })));
    console.log(id.padEnd(17), all.map((a) => `${mid(a.ms).toFixed(0)} ms a round, says ${a.says} MB, takes ${a.e.mb().toFixed(0)} MB, ${(a.last.exploit * 100).toFixed(4)}%`).join(" | "), all.map((a) => (mid(a.ms) / mid(all[0].ms)).toFixed(3)).join(" "), new Set(seen).size === 1 ? "same answer" : "answers differ in digits");
  }
}
if (what === "solve") {
  const [cores, maxMb, way, only] = rest;
  install({ library: "bare", data: { "engine.wasm": way } });
  nested.cores = +cores;
  for (const { id, req } of JSON.parse(fs.readFileSync(file)).filter((s) => !only || s.id === only)) {
    const w = new Worker(new URL("../../web/js/worker.js", import.meta.url).href);
    const ask = (m, want) => new Promise((res, rej) => { w.onmessage = ({ data: d }) => (d.error ? rej(new Error(d.error)) : d.id === want && !d.progress && res(d.res)); w.postMessage(m); });
    await ask({ boot: true, wasm: new URL("../../web/data/engine.wasm", import.meta.url).href }, 0);
    const t = performance.now();
    const c = process.cpuUsage();
    const r = await ask({ id: 1, req: { ...req, maxMb: +maxMb, op: "solveTo" } }, 1).catch((e) => ({ no: e.message }));
    const cpu = process.cpuUsage(c);
    console.log(id.padEnd(17), r.no || `${((performance.now() - t) / 1000).toFixed(0)} s by the clock, ${(cpu.user / 1e6).toFixed(0)} s of processors, ${r.iters} rounds, ${(r.exploit * 100).toFixed(3)}%, ${r.mb} MB in one`);
    w.terminate?.();
  }
  await stopWorkers();
}
