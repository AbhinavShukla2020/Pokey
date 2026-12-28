// What every hand of both players is worth on the flop, by the stored solutions: {match: {n, worth: [[{v, se, n}..169], ..]}}, in bb, the pot not counted as anybody's.
// The mean over the flops of a pot counts each by its share of all flops (`w`), by the combos of the hand that are left and by how often they meet the other range.
//   node exact-worth.mjs > worth.json
import fs from "node:fs";
import zlib from "node:zlib";
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const W = new URL("../../../trainer/web/", import.meta.url);
const { Tree } = await import(W + "js/tree.js");
const { entries } = await import(W + "js/stored.js");
const { COMBOS, CLASS } = await import(W + "js/cards.js");
const out = {};
const list = entries(JSON.parse(fs.readFileSync(new URL("data/flops/index.json", W))));
const by = Map.groupBy(list, (e) => e.match);
for (const [match, l] of by) {
  const rows = [0, 1].map(() => Array.from({ length: 169 }, () => []));
  for (const e of l) {
    if (!(e.w > 0)) continue;
    const b = zlib.gunzipSync(fs.readFileSync(new URL(`data/flops/${e.id}.bin`, W)));
    const t = new Tree(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    const root = await t.node([]);
    const next = await Promise.all(root.acts.map((_, i) => t.node([i])));
    const meets = (c, foe) => { let s = 0; const [x, y] = COMBOS[c]; foe.forEach((r, k) => { if (r > 0 && !COMBOS[k].includes(x) && !COMBOS[k].includes(y)) s += r; }); return s; };
    const put = (p, c, v, m) => rows[p][CLASS[c]].push([e.id, e.w * m, v]);
    for (const [c, h] of root.hands) put(0, c, h.freq.reduce((s, f, i) => s + f * h.ev[i], 0), meets(c, root.reach[1]));
    const after = root.acts.map((_, i) => root.reachAfter(i)[0]);
    for (const c of root.reach[1].keys()) if (root.reach[1][c] > 0) {
      const m = after.map((r) => meets(c, r));
      const all = m.reduce((a, b) => a + b, 0);
      let v = 0;
      m.forEach((x, i) => { const h = x > 0 && next[i].at(c); if (h) v += (x / all) * h.freq.reduce((s, f, j) => s + f * h.ev[j], 0); });
      if (all > 0) put(1, c, v, all);
    }
  }
  out[match] = { n: l.length, worth: rows.map((r) => r.map((x) => {
    if (!x.length) return null;
    const f = {};
    for (const [id, w, v] of x) { const o = (f[id] ??= [0, 0]); o[0] += w; o[1] += w * v; }
    const g = Object.values(f);
    const W0 = g.reduce((s, o) => s + o[0], 0);
    const mean = g.reduce((s, o) => s + o[1], 0) / W0;
    const se = Math.sqrt(g.reduce((s, o) => s + (o[1] - o[0] * mean) ** 2, 0)) / W0 * Math.sqrt(g.length / Math.max(1, g.length - 1));
    return { v: +mean.toFixed(3), se: +se.toFixed(3), n: g.length };
  })) };
  console.error(match, l.length);
}
console.log(JSON.stringify(out));
