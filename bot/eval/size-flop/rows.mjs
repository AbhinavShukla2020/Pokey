// Every bet size of every hand for which betting is right, at the flop decisions of a stored flop, and what the same flop says when it is solved otherwise. Plan: ../SIZE-FLOP.md
//   node rows.mjs LIST OUT      LIST: lines "set id FILE.bin REFERENCE.bin", or "set id FILE.jsonl#name REFERENCE.jsonl#name" for the dumps of auto-sizes; OUT gets one JSON line a pair
// A row: [w, hand, first decision?, player, size / pot, hand bets how often, share of its bets with this size, loss, whole range bets this size how often, whole range bets how often,
//   there: loss against the best shared size, loss against the best of all sizes, share of the bets with shared sizes, favourite of those?, how often this size, how often it bets, hand class (0 to 168), decision]
import fs from "node:fs";
import zlib from "node:zlib";
import readline from "node:readline";
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { Tree } = await import("../../../trainer/web/js/tree.js");
const { CLASS } = await import("../../../trainer/web/js/cards.js");
const LEAST = 0.01; // decisions that come up less often are left out
const RARE = 0.05; // after an action the whole range takes less often the app marks nothing (offLine in model.js)
const sum = (l) => l.reduce((a, b) => a + b, 0);
const step = (a) => a.t + (a.to ? a.to.toFixed(2) : "");

/** A stored flop as {node(path): {acts: [{key, bet, to}], pot, player, reach, hands: Map(card pair -> {freq, ev}), next(i)}} */
async function stored(file) {
  const raw = fs.readFileSync(file);
  const b = raw[0] === 0x1f ? zlib.gunzipSync(raw) : raw;
  const t = new Tree(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  const head = JSON.parse(b.subarray(4, 4 + b.readUInt32LE(0)));
  const node = async (path) => {
    const v = await t.node(path);
    const reach = v.reach[v.player];
    return { acts: v.acts.map((a) => ({ key: step(a), bet: a.t === "b", to: a.to })), pot: v.pot, player: v.player, mix: v.mix, reach: (c) => reach[c], total: sum([...reach]), hands: new Map(v.hands), next: (i) => (v.next(i) === "node" ? [...path, i] : null) };
  };
  return { node, same: ["line", "seats", "pot", "stack", "board"].map((k) => JSON.stringify(head[k])).join() };
}
/** The same for a dump of auto-sizes (chips; a hand is [cards, reach, freq, ev]). */
const dumps = {};
async function dumped(spec) {
  const [file, name] = spec.split("#");
  if (!dumps[file]) for await (const l of readline.createInterface({ input: fs.createReadStream(file) })) { const x = JSON.parse(l); (dumps[file] ??= {})[x.id] = x; }
  const by = new Map(dumps[file][name].nodes.map((n) => [n.path.join(), n]));
  const node = async (path) => {
    const n = by.get(path.join());
    const free = !n.acts.includes("f");
    const total = sum(n.hands.map((h) => h[1]));
    const reach = new Map(n.hands.map((h) => [h[0], h[1]]));
    return { acts: n.acts.map((a) => ({ key: a, bet: free && a !== "c", to: +a })), pot: n.pot, player: n.player, mix: n.acts.map((_, i) => sum(n.hands.map((h) => h[1] * h[2][i])) / total), reach: (c) => reach.get(c), total, hands: new Map(n.hands.map((h) => [h[0], { freq: h[2], ev: h[3] }])), next: (i) => (by.has([...path, i].join()) ? [...path, i] : null) };
  };
  return { node, same: "" };
}
const open = (f) => (f.includes("#") ? dumped(f) : stored(f));
const cut = (x, d = 5) => +x.toFixed(d);

export async function rows(mine, theirs) {
  const [x, y] = [await open(mine), await open(theirs)];
  if (x.same !== y.same) throw new Error(`not the same flop: ${x.same} ${y.same}`);
  const out = [];
  let [hand, decisions, lost, node] = [0, 0, 0, 0];
  const walk = async (s, t, came) => {
    const [v, w] = [await x.node(s), await y.node(t)];
    const at = v.acts.map((a) => w.acts.findIndex((b) => b.key === a.key));
    const bets = v.acts.map((_, i) => i).filter((i) => v.acts[i].bet);
    node++;
    if (bets.length > 1) {
      const all = w.acts.map((_, i) => i).filter((i) => w.acts[i].bet);
      const both = bets.filter((i) => at[i] >= 0);
      const range = sum(bets.map((i) => v.mix[i]));
      for (const [c, h] of v.hands) {
        const r = v.reach(c);
        if (!(r > 0)) continue;
        const share = (came * r) / v.total;
        decisions += share;
        const o = w.hands.get(c);
        if (!o) { lost += share; continue; }
        const f = sum(bets.map((i) => h.freq[i]));
        const other = v.acts.map((_, i) => i).filter((i) => !bets.includes(i)); // only the check, where nobody has bet
        if (!(f >= Math.max(...other.map((i) => h.freq[i])) - 1e-6 || f >= 0.15)) continue;
        hand++;
        const best = Math.max(...bets.map((i) => h.ev[i]));
        const [bestBoth, bestAll] = [Math.max(...both.map((i) => o.ev[at[i]])), Math.max(...all.map((i) => o.ev[i]))];
        const g = sum(both.map((i) => o.freq[at[i]]));
        const most = Math.max(...both.map((i) => o.freq[at[i]]));
        for (const i of both) {
          const q = o.freq[at[i]];
          out.push([+share.toPrecision(5), hand, s.length ? 0 : 1, v.player, cut(v.acts[i].to / v.pot, 2), cut(f, 4), cut(h.freq[i] / f, 4), cut((best - h.ev[i]) / v.pot), cut(v.mix[i], 4), cut(range, 4),
            cut((bestBoth - o.ev[at[i]]) / v.pot), cut((bestAll - o.ev[at[i]]) / v.pot), g > 0 ? cut(q / g, 4) : 0, q >= most - 1e-6 && g > 1e-6 ? 1 : 0, cut(q, 4), cut(sum(all.map((k) => o.freq[k])), 4), CLASS[c], node]);
        }
      }
    }
    for (const [i] of v.acts.entries()) {
      const on = came * v.mix[i];
      if (at[i] < 0 || on < LEAST || v.mix[i] < RARE) continue;
      const [a, b] = [v.next(i), w.next(at[i])];
      if (a && b) await walk(a, b, on);
    }
  };
  await walk([], [], 1);
  return { decisions, lost, rows: out };
}
if (process.argv[1]?.endsWith("rows.mjs")) {
  const [, , list, to] = process.argv;
  const f = fs.openSync(to, "w");
  for (const l of fs.readFileSync(list, "utf8").trim().split("\n")) {
    const [set, id, a, b] = l.split(" ");
    fs.writeSync(f, JSON.stringify({ set, id, ...(await rows(a, b)) }) + "\n");
  }
}
