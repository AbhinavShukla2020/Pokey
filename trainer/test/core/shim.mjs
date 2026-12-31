// Lets the browser modules run in Node: a Worker, a fetch for files, and the engine called directly.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker as NodeWorker } from "node:worker_threads";
import { flopBytes, isFlop } from "../flops/sample.mjs";

const boot = `
const { parentPort, workerData, Worker: NodeWorker } = require("node:worker_threads");
const fs = require("node:fs");
const { fileURLToPath } = require("node:url");
globalThis.fetch = async (u) => { const file = fileURLToPath(u); const b = fs.readFileSync(workerData.data[file.split(/[\\\\/]/).pop()] || file); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; };
globalThis.postMessage = (m, move) => parentPort.postMessage(m, move);
// Workers may start helpers of their own, unless a test forbids it.
globalThis.self = globalThis;
globalThis.location = { href: workerData.url };
Object.defineProperty(globalThis, "navigator", { value: { hardwareConcurrency: workerData.cores } });
if (workerData.helpers) globalThis.Worker = class {
  constructor(url) {
    this.w = new NodeWorker(workerData.boot, { eval: true, workerData: { ...workerData, url: workerData.helpers === "broken" ? "file:///nowhere" : String(url) } });
    this.w.on("message", (data) => this.onmessage?.({ data }));
    this.w.on("error", (e) => this.onerror?.({ message: e.message }));
  }
  postMessage(m) { this.w.postMessage(m); }
  terminate() { this.w.terminate(); }
};
parentPort.on("message", (data) => globalThis.onmessage({ data }));
require("node:vm").runInThisContext(fs.readFileSync(fileURLToPath(workerData.url), "utf8"));
`;

/** Every worker made so far; tests may look at `sent` and must call `stopWorkers()` at the end. */
export const workers = [];
/** Whether workers can start helpers, as they can in every current browser ("broken": they start and
    fail), and how many processors they are told of. */
export const nested = { helpers: true, cores: 5 };
/**
 * An equity is dealt out in full, so the same question always has the same answer; but it takes a third of a second before the flop, and tests that
 * read every hand's words ask each one two to four times. With `memory.on` an exactly equal question is answered with what the engine said the
 * first time. Set by tutor/app.mjs; tests of the engine itself leave it off. MEMORY=0 turns it off everywhere.
 */
export const memory = { on: false, kept: new Map(), hits: 0 };
const askedFor = (m) => (memory.on && process.env.MEMORY !== "0" && m?.req?.op === "equity" ? JSON.stringify(m.req) : null);
export class Worker {
  constructor(url) {
    this.sent = [];
    this.asked = new Map();
    this.w = new NodeWorker(boot, { eval: true, workerData: { url: String(url), boot, data, ...nested } });
    this.w.on("message", (data) => {
      const k = this.asked.get(data?.id);
      if (k && data.res) memory.kept.set(k, structuredClone(data.res));
      if (k) this.asked.delete(data.id);
      this.onmessage?.({ data });
    });
    this.w.on("error", (e) => this.onerror?.({ message: e.message }));
    workers.push(this);
  }
  postMessage(m) {
    this.sent.push(m);
    const k = askedFor(m);
    if (k && memory.kept.has(k)) return memory.hits++, void setImmediate(() => this.onmessage?.({ data: { id: m.id, res: structuredClone(memory.kept.get(k)) } }));
    if (k) this.asked.set(m.id, k);
    this.w.postMessage(m);
  }
  terminate() {
    this.w.terminate();
  }
}
export const stopWorkers = () => Promise.all(workers.splice(0).map((w) => w.w.terminate()));

let bare = false;
let data = {};
/**
 * `library: "bare"` leaves out the sample flop, so that only what the app really has is there.
 * `data`: other files to use in place of those in web/data, by name: {"preflop.bin": path, "engine.wasm": path}.
 */
export function install({ library, data: swap = {} } = {}) {
  globalThis.pokeyAllSpots ??= true; // see web/js/trust.js
  bare = library === "bare";
  data = swap;
  globalThis.Worker = Worker;
  globalThis.fetch = async (u) => {
    try {
      const own = fileURLToPath(u);
      const file = data[path.basename(own)] || own;
      const b = isFlop(file) && !bare ? flopBytes(file) : fs.readFileSync(file);
      if (!b) throw new Error("no such file");
      return { ok: true, status: 200, json: async () => JSON.parse(b), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
    } catch {
      return { ok: false, status: 404, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) };
    }
  };
}

/** A fresh engine called in this thread, the way worker.js calls it. A crash throws. */
export function rawEngine({ preflop = true } = {}) {
  const at = (f) => data[f] || new URL("../../web/data/" + f, import.meta.url);
  const x = new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(at("engine.wasm"))), { env: { now_ms: () => performance.now() } }).exports;
  const put = (b) => {
    const p = x.alloc(b.length);
    new Uint8Array(x.memory.buffer, p, b.length).set(b);
    return p;
  };
  if (preflop) {
    const b = fs.readFileSync(at("preflop.bin"));
    if (!x.load(put(b), b.length)) throw new Error("the engine cannot read this preflop file");
  }
  return (req) => {
    const b = new TextEncoder().encode(typeof req === "string" ? req : JSON.stringify(req));
    const p = put(b);
    const r = BigInt.asUintN(64, x.call(p, b.length));
    x.free(p, b.length);
    const [q, n] = [Number(r >> 32n), Number(r & 0xffffffffn)];
    const s = new TextDecoder().decode(new Uint8Array(x.memory.buffer, q, n));
    x.free(q, n);
    return JSON.parse(s);
  };
}

/** Repeatable random numbers in 0..1. */
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.int = (n) => Math.floor(f() * n);
  f.deal = (n, dead = []) => {
    const out = [];
    while (out.length < n) {
      const c = f.int(52);
      if (!out.includes(c) && !dead.includes(c)) out.push(c);
    }
    return out;
  };
  return f;
}

/**
 * The tests' own evaluator, sharing no code with the app: tries every five-card subset.
 * Returns [category, ...tie breakers]; category 0 high card .. 8 straight flush. A card is rank * 4 + suit.
 */
function five(cs) {
  const r = cs.map((c) => Math.floor(c / 4)).sort((a, b) => b - a);
  const groups = [...new Set(r)].map((x) => [r.filter((y) => y === x).length, x]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const shape = groups.map((g) => g[0]).join("");
  const order = groups.map((g) => g[1]);
  const flush = cs.every((c) => c % 4 === cs[0] % 4);
  let high = -1;
  if (shape === "11111") high = r[0] - r[4] === 4 ? r[0] : r.join() === "12,3,2,1,0" ? 3 : -1;
  if (high >= 0) return [flush ? 8 : 4, high];
  if (shape === "41") return [7, ...order];
  if (shape === "32") return [6, ...order];
  if (flush) return [5, ...order];
  return [{ 311: 3, 221: 2, 2111: 1, 11111: 0 }[shape], ...order];
}
export const compare = (a, b) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return (a[i] ?? -1) - (b[i] ?? -1);
  return 0;
};
export function best(cs) {
  let top;
  const pick = (at, chosen) => {
    if (chosen.length === 5) {
      const v = five(chosen);
      if (!top || compare(v, top) > 0) top = v;
      return;
    }
    for (let i = at; i <= cs.length - (5 - chosen.length); i++) pick(i + 1, [...chosen, cs[i]]);
  };
  pick(0, []);
  return top;
}
