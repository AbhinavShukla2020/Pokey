// The real engine and the real flop library for the tests, plus a slow second hand evaluator.
import fs from "node:fs";
import { Tree } from "../../web/js/tree.js";

const dir = new URL("../../web/data/", import.meta.url);
const x = (await WebAssembly.instantiate(fs.readFileSync(new URL("engine.wasm", dir)), { env: { now_ms: () => performance.now() } })).instance.exports;
const put = (b) => {
  const p = x.alloc(b.length);
  new Uint8Array(x.memory.buffer, p, b.length).set(b);
  return p;
};
const pre = fs.readFileSync(new URL("preflop.bin", dir));
if (!x.load(put(pre), pre.length)) throw new Error("the preflop data could not be read");
export const call = (req) => {
  const b = new TextEncoder().encode(JSON.stringify(req));
  const p = put(b);
  const r = BigInt.asUintN(64, x.call(p, b.length));
  x.free(p, b.length);
  const [q, n] = [Number(r >> 32n), Number(r & 0xffffffffn)];
  const v = JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, q, n)));
  x.free(q, n);
  if (v.error) throw new Error(v.error);
  return v;
};
export function mulberry(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const lines = new Map();
const trees = new Map();
export const env = (seed) => ({
  rng: mulberry(seed),
  equity: async (r) => call({ op: "equity", ...r }),
  preflop: async (line) => {
    const k = line.join(" ");
    if (!lines.has(k)) lines.set(k, call({ op: "preflop", line, players: 6, stack: 100 }));
    return lines.get(k);
  },
  flops: async () => JSON.parse(fs.readFileSync(new URL("flops/index.json", dir))),
  openFlop: async (id) => {
    if (!trees.has(id)) {
      const b = fs.readFileSync(new URL(`flops/${id}.bin`, dir));
      trees.set(id, new Tree(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
    }
    return trees.get(id);
  },
});

// Second evaluator: score every five-card subset by sorting ranks into groups, compare as arrays.
function five(cs) {
  const n = new Map();
  cs.forEach((c) => n.set(c >> 2, (n.get(c >> 2) || 0) + 1));
  const g = [...n].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const shape = g.map((e) => e[1]).join("");
  const rs = g.map((e) => e[0]);
  const flush = cs.every((c) => c % 4 === cs[0] % 4);
  let run = false;
  let top = rs[0];
  if (shape === "11111") {
    if (rs[0] - rs[4] === 4) run = true;
    else if (rs.join() === "12,3,2,1,0") (run = true), (top = 3);
  }
  const cat = run && flush ? 8 : shape === "41" ? 7 : shape === "32" ? 6 : flush ? 5 : run ? 4 : shape === "311" ? 3 : shape === "221" ? 2 : shape === "2111" ? 1 : 0;
  return [cat, ...(run ? [top] : rs)];
}
export function cmp(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) - (b[i] ?? 0);
  return 0;
}
export function slow(cs) {
  let best = null;
  const go = (from, got) => {
    if (got.length === 5) {
      const v = five(got);
      if (!best || cmp(v, best) > 0) best = v;
      return;
    }
    for (let i = from; i < cs.length; i++) go(i + 1, [...got, cs[i]]);
  };
  go(0, []);
  return best;
}
