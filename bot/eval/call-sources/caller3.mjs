// What calling a 3-bet to 10 bb is worth to the button on each solved flop, for opens.py.   node caller3.mjs SOLVES STORED > caller3.json
// SOLVES: POT_SOURCE-FLOP.bin of threebet-agree, STORED: the app's own data/flops. Read only.   {pot: {source: {flop: {hand: [chance to meet, share of the pot in bb]}}}}, for flops that `app` and at least one source have
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const W = new URL("../../../trainer/web/js/", import.meta.url);
const { Tree } = await import(W + "tree.js");
const C = await import(W + "cards.js");
const [SOLVES, STORED] = process.argv.slice(2);
const read = async (file) => {
  const b = zlib.gunzipSync(fs.readFileSync(file)), tree = new Tree(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  const head = JSON.parse(b.subarray(4, 4 + b.readUInt32LE(0)));
  const root = await tree.node([]);
  if (root.player !== 0) throw new Error(file + ": the blind does not act first");
  const got = {};
  let [all, total] = [0, 0];
  const meets = (r, c) => { const [a, b] = C.COMBOS[c]; let s = 0; for (let i = 0; i < 1326; i++) if (r[i] > 0 && !C.COMBOS[i].includes(a) && !C.COMBOS[i].includes(b)) s += r[i]; return s; };
  const held = {};
  for (const i of root.acts.keys()) {
    const v = await tree.node([i]);
    for (const [c, h] of v.hands) {
      if (!(v.reach[1][c] > 0)) continue;
      const m = meets(v.reach[0], c), e = (held[c] ??= [0, 0, v.reach[1][c]]);
      e[0] += m;
      e[1] += m * Math.max(...h.ev);
    }
  }
  for (const [c, [m, x, w]] of Object.entries(held)) {
    const e = (got[C.className(C.classOf(...C.COMBOS[c]))] ??= [0, 0]);
    e[0] += m; e[1] += x;
    all += w * m; total += w * x;
  }
  // The file says itself what the button's side is worth: ours has to be that.
  const gap = total / all - head.ev[1];
  if (Math.abs(gap) > 0.02 * head.pot) throw new Error(`${file}: ${(total / all).toFixed(2)} here, ${head.ev[1].toFixed(2)} in the file`);
  gaps.push(Math.abs(gap));
  return Object.fromEntries(Object.entries(got).map(([h, [m, x]]) => [h, [+m.toPrecision(5), +(x / m).toFixed(4)]]));
};
const gaps = [], out = {};
for (const pot of ["btn-bb3", "btn-sb3"]) {
  const t = (out[pot] = { app: {} });
  for (const f of fs.readdirSync(SOLVES).filter((f) => f.startsWith(pot + "_") && f.endsWith(".bin")).sort()) {
    const [, source, flop] = /_(\w+)-(\w+)\.bin$/.exec(f);
    const ours = path.join(STORED, `${pot}-${flop}.bin`);
    if (!fs.existsSync(ours)) continue;
    t.app[flop] ??= await read(ours);
    (t[source] ??= {})[flop] = await read(path.join(SOLVES, f));
  }
}
console.error(`${gaps.length} flops, off from the file's own average by at most ${Math.max(...gaps).toFixed(3)} bb`);
console.log(JSON.stringify(out));
process.exit(0);
