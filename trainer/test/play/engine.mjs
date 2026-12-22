// The browser engine, called directly from Node.
import fs from "node:fs";

const dir = new URL("../../web/data/", import.meta.url);
export async function load() {
  const x = (await WebAssembly.instantiate(fs.readFileSync(new URL("engine.wasm", dir)), { env: { now_ms: () => performance.now() } })).instance.exports;
  const put = (b) => {
    const p = x.alloc(b.length);
    new Uint8Array(x.memory.buffer, p, b.length).set(b);
    return p;
  };
  const pre = fs.readFileSync(new URL("preflop.bin", dir));
  if (!x.load(put(pre), pre.length)) throw new Error("the preflop strategy could not be read");
  return (req) => {
    const b = new TextEncoder().encode(JSON.stringify(req));
    const p = put(b);
    const r = BigInt.asUintN(64, x.call(p, b.length));
    x.free(p, b.length);
    const [q, n] = [Number(r >> 32n), Number(r & 0xffffffffn)];
    const v = JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, q, n)));
    x.free(q, n);
    if (v.error) throw new Error(v.error + " in " + JSON.stringify(req).slice(0, 600));
    return v;
  };
}

/** Small seeded generator, so a failure can be repeated. */
export function seeded(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
