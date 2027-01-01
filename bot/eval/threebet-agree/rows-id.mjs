// Every play of every hand at the flop decisions of a stored flop: the grade the app gives it, and what the same flop says when it is solved with other ranges.
//   node rows.mjs STORED.bin OTHER.bin   prints one JSON object {id, missing, rows}, a row: [share, player, first decision?, kind of play, app's mark, in doubt?, f, loss, whole range's f, other f, other loss, other played?]
//   mark: 1 right, 0 wrong, -1 no grade, by grade() of trainer/web/js/model.js. share: how often the decision and the hand come up; those of a flop add up to `all`.
//   loss: behind the best play of the hand, as a share of the pot as grade() measures it. Sizes set aside: all bets are one play, all raises one.
import fs from "node:fs";
import zlib from "node:zlib";
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const W = new URL("../../../trainer/web/js/", import.meta.url);
const { Tree } = await import(W + "tree.js");
const M = await import(W + "model.js");
const { COMBOS } = await import(W + "cards.js");
const open = (file) => {
  const b = zlib.gunzipSync(fs.readFileSync(file));
  return { tree: new Tree(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), head: JSON.parse(b.subarray(4, 4 + b.readUInt32LE(0))) };
};
const LEAST = 0.01; // decisions that come up less often are left out
const step = (a) => a.t + (a.to ? a.to.toFixed(2) : "");
const cut = (x) => Math.round(x * 1e4) / 1e4;
/** The decision as Practice builds it (postDecision in drills.js), without what grade() does not look at. */
const decision = (v, c, h) => {
  const p = v.player;
  const t = h.freq.reduce((a, b) => a + b, 0) || 1;
  return { kind: "postflop", street: v.street, board: v.board, pot: v.pot, toCall: Math.min(v.toCall, v.stacks[p]), seats: v.stacks.map((stack, i) => ({ stack, bet: v.bets[i], hero: i === p })), hero: { seat: p, cards: [...COMBOS[c]].reverse() }, acts: v.acts, freq: h.freq.map((x) => x / t), ev: h.ev, view: v, exploit: v.exploit, trail: [] };
};
const plays = (d) => {
  const g = M.byKind(d).map((x) => ({ kind: x.kind, all: x.all, i: x.i, f: x.all.reduce((s, j) => s + d.freq[j], 0), ev: Math.max(...x.all.map((j) => d.ev[j])) }));
  const [best, top] = [Math.max(...g.map((x) => x.ev)), Math.max(...g.map((x) => x.f))];
  const base = Math.max(d.toCall > 0 ? M.price(d).win : d.pot, 1);
  for (const x of g) Object.assign(x, { loss: (best - x.ev) / base, played: x.f >= top - 1e-6 || x.f >= 0.15 });
  return g;
};
export async function rows(stored, other) {
  const [x, y] = [open(stored), open(other)];
  for (const k of ["line", "seats", "pot", "stack", "board", "betting"]) if (JSON.stringify(x.head[k]) !== JSON.stringify(y.head[k])) throw new Error(`not the same flop: ${k}`);
  const out = { all: 0, missing: 0, hands: 0, rows: [] };
  const walk = async (s, t, came) => {
    const [v, w] = [await x.tree.node(s), await y.tree.node(t)];
    const reach = v.reach[v.player];
    const total = reach.reduce((a, b) => a + b, 0);
    const made = {};
    v.acts.forEach((a, i) => (made[M.kindOf(a)] = (made[M.kindOf(a)] || 0) + v.mix[i]));
    for (const [c, h] of v.hands) {
      if (!(reach[c] > 0)) continue;
      const share = (came * reach[c]) / total;
      out.all += share;
      const o = w.at(c);
      if (!o) {
        out.missing += share;
        continue;
      }
      out.hands++;
      const d = decision(v, c, h);
      const q = plays(decision(w, c, o));
      for (const p of plays(d)) {
        const g = M.grade(d, p.i);
        const z = q.find((k) => k.kind === p.kind);
        out.rows.push([+share.toPrecision(4), v.player, s.length ? 0 : 1, p.kind, g.grade === "unsure" ? -1 : g.score === 100 ? 1 : 0, M.doubtful(d, p.i) ? 1 : 0, cut(p.f), cut(p.loss), cut(made[p.kind]), cut(z.f), cut(z.loss), z.played ? 1 : 0, `${s.join(".")}|${c}|${p.kind}`]);
      }
    }
    for (const [i, a] of v.acts.entries()) {
      const j = w.acts.findIndex((b) => step(b) === step(a));
      if (j < 0) throw new Error("another tree");
      const on = came * v.mix[i];
      if (on >= LEAST && v.next(i) === "node") await walk([...s, i], [...t, j], on);
    }
  };
  await walk([], [], 1);
  return out;
}
if (process.argv[1]?.endsWith("rows-id.mjs")) console.log(JSON.stringify({ id: process.argv[2].split("/").pop().slice(0, -4), other: process.argv[3].split("/").pop().slice(0, -4), ...(await rows(process.argv[2], process.argv[3])) }));
