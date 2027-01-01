// How often does the play that is ahead by X in one solution stay ahead in the other? Three still in, facing a bet, places that come up at least 1% of the time.
// Marker and truth never share the solution nor the turn cards the judge solved again (first half against last half, both ways). Weights: how often place and hand come up.
import { list, ours } from "./read.mjs";
const BINS = [0, 0.5, 1, 2, 3, 5, 8, 12, 20, 40, 1e9];
const sets = { passed: /Ah|KhJs|KcTc|Js8s|Qs9c|JhTh|JcTd|Td5c|Kh6h|AcJd/, failed: /./ };
const total = {};
const line = (name, t) => console.log(name.padEnd(22), ...t.map((x) => (x[0] ? `${(100 * x[0] / t.reduce((s, y) => s + y[0], 0)).toFixed(0).padStart(3)}% ${(100 * x[1] / x[0]).toFixed(1).padStart(5)} ${(100 * x[2] / x[0]).toFixed(2).padStart(5)} |` : "        -        |")));
console.log("each bin: share of hands, % where the play is no longer best in the other solution, % where it costs 2.5% of the pot or more there. Ahead by, % of the pot:", BINS.slice(0, -1).join(" "));
for (const s of list()) {
  const A = Object.keys(s.dirs).slice(0, 2).map((x) => ours(s, x)), t = BINS.slice(1).map(() => [0, 0, 0, 0]);
  const odds = new Map(); for (const h of A[0].at.values()) odds.set(h.id, (odds.get(h.id) || 0) + h.w);
  for (const [i, j] of [[0, 1], [1, 0]]) for (const [x, y] of [["first", "last"], ["last", "first"]]) for (const [k, h] of A[i].at) {
    const n = A[i].nodes[h.id], o = A[j].at.get(k);
    if (!n.in.every(Boolean) || n.acts[0].k !== "Fold" || odds.get(h.id) < 0.01 || !o || !h.cost[x] || !o.cost[y]) continue;
    const c = h.cost[x][0], top = c.indexOf(Math.min(...c)), lead = Math.min(...[0, 1, 2].filter((q) => q !== top).map((q) => c[q])) - c[top], b = BINS.findIndex((z) => lead < z) - 1, lost = o.cost[y][0][top];
    t[b][0] += h.w; t[b][1] += h.w * (lost >= 0.5); t[b][2] += h.w * (lost >= 2.5); t[b][3] += h.w * (lost > 0);
  }
  line(`${s.pot}-${s.flop}`, t);
  const g = sets.passed.test(s.flop) ? "passed" : "failed";
  (total[g] ??= BINS.slice(1).map(() => [0, 0, 0, 0])).forEach((u, b) => u.forEach((_, z) => (u[z] += t[b][z])));
}
for (const [g, t] of Object.entries(total)) line(`ALL ${g}`, t);
process.exit();
