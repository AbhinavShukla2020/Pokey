// The real worker with real helpers: a turn solved by several of them is the one a single worker finds, to the last digit.
import test from "node:test";
import assert from "node:assert/strict";
import { Worker } from "node:worker_threads";

const js = new URL("../../web/js/worker.js", import.meta.url).pathname;
const wasm = process.env.ENGINE || new URL("../../web/data/engine.wasm", import.meta.url).pathname;
// What a browser gives a worker, on top of node's threads.
const page = `
const { parentPort, workerData, Worker: Thread } = require("node:worker_threads");
const fs = require("node:fs");
globalThis.self = globalThis;
self.location = { href: "worker" };
Object.defineProperty(globalThis, "navigator", { value: { hardwareConcurrency: workerData.cores, userAgent: workerData.agent } });
globalThis.fetch = async (f) => ({ arrayBuffer: async () => { const b = fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } });
globalThis.postMessage = (m, t) => parentPort.postMessage(m, t);
let helped = 0; // steps asked of helpers
globalThis.Worker = class {
  constructor() {
    if (workerData.lonely) throw new Error("not allowed");
    this.t = new Thread(workerData.page, { eval: true, workerData });
    this.t.on("message", (data) => this.onmessage({ data }));
    this.t.on("error", (e) => this.onerror(e));
  }
  postMessage(m) { if (m.help) helped++; this.t.postMessage(m); }
  terminate() { this.t.terminate(); }
};
parentPort.on("message", (data) => data.count ? parentPort.postMessage({ id: data.id, res: helped }) : globalThis.onmessage({ data }));
(0, eval)(fs.readFileSync(workerData.js, "utf8"));
`;
function start(cores, { lonely = false, agent = "" } = {}) {
  const w = new Worker(page, { eval: true, workerData: { page, js, cores, lonely, agent } });
  const wait = new Map();
  let id = 0;
  w.on("message", (m) => {
    if (m.progress) return wait.get(m.id)?.seen.push(m.progress);
    const p = wait.get(m.id);
    wait.delete(m.id);
    m.error ? p?.rej(new Error(m.error)) : p?.res(m.res);
  });
  w.postMessage({ boot: true, wasm });
  return {
    ask: (req) => new Promise((res, rej) => {
      wait.set(++id, { res, rej, seen: [] });
      w.postMessage({ id, req });
    }),
    helped: () => new Promise((res, rej) => {
      wait.set(++id, { res, rej, seen: [] });
      w.postMessage({ id, count: true });
    }),
    end: () => w.terminate(),
  };
}

const turn = { op: "solveTo", board: "Td9h4h2c", pot: 6, stack: [40, 40], toAct: 0, ranges: ["22+,A8s+,KQo,87s,JTs", "55+,ATs+,AQo,KJs,QJs"], sizes: { turnBet: [0.5, 1, 1.5], riverBet: [0.5, 1.3] }, target: 0.004, maxMs: 120000 };

test("a turn shared by workers is one worker's, digit for digit, rivers included", async (t) => {
  const one = start(1);
  const more = [start(2), start(5)];
  t.after(() => [one, ...more].forEach((w) => w.end()));
  // The second spot meets the same helpers again; it has suits that are alike.
  for (const board of [turn.board, "Ks8s3d3c"]) {
    const a = await one.ask({ ...turn, board });
    assert.ok(a.exploit <= turn.target);
    const steps = [[], [0], [0, 0, "Kh"], [0, 0, "6h", 0]];
    const was = await Promise.all(steps.map((s) => one.ask({ op: "node", steps: s })));
    const on = await one.ask({ op: "more", iters: 8 });
    for (const w of more) {
      const b = await w.ask({ ...turn, board });
      assert.ok(await w.helped() > 0, "a helper took part");
      assert.deepEqual(b, a);
      for (const [i, s] of steps.entries()) assert.deepEqual(await w.ask({ op: "node", steps: s }), was[i], `${board} ${s}`);
      assert.deepEqual(await w.ask({ op: "more", iters: 8 }), on, "one worker can go on with it");
    }
  }
});
test("a phone solves a turn in one worker, and so does a page that may not start helpers", async (t) => {
  const phone = start(6, { agent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" });
  const lonely = start(8, { lonely: true });
  t.after(() => (phone.end(), lonely.end()));
  const [a, b] = await Promise.all([phone, lonely].map((w) => w.ask(turn)));
  assert.equal(await phone.helped(), 0);
  assert.ok(a.exploit <= turn.target);
  assert.deepEqual(b, a);
});
