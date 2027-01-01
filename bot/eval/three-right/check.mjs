// Is "the play both solutions make most of the time is right" worth anything as a test, or would every play pass? Same places and truth as rule.mjs, GTOpen free (AhTh6s, AhJd3d).
// FIRST=1: places with no bet yet instead (check or bet).
// Also by groups of hands where being right is not obvious, and how often the two programs make the same play most of the time.
import { list, ours, gtopen, kinds } from "./read.mjs";
const K = [0, 1, 2], FIRST = !!process.env.FIRST;
for (const flop of ["AhTh6s", "AhJd3d", "Js8s4c"]) {
  const s = list().find((x) => x.flop === flop && x.pot === "btn-sb-bb"), A = [1, 2].map((z) => ours(s, z)), G = gtopen(flop, "free"), H = gtopen(flop, "held"), odds = new Map(), t = {};
  for (const h of A[0].at.values()) odds.set(h.id, (odds.get(h.id) || 0) + h.w);
  const put = (k, w, no, big) => { const u = (t[k] ??= [0, 0, 0, 0]); u[0] += w; u[1] += w * no; u[2] += w * big; u[3]++; };
  for (const [k, h] of A[0].at) {
    const n = A[0].nodes[h.id], o = A[1].at.get(k), g0 = G.at.get(`${n.path.join(".")},${h.c}`), h0 = H.at.get(`${n.path.join(".")},${h.c}`); if (!n.in.every(Boolean) || (n.acts[0].k === "Fold") === FIRST || odds.get(h.id) < 0.01 || !o || !g0 || !h0) continue;
    const g = kinds(g0, n.acts), e = kinds(h0, n.acts), q = h.f.indexOf(Math.max(...h.f)), lo = Math.min(h.f[q], o.f[q]);
    const no = (x) => g.cost[0][x] >= 0.5 && g.f[x] < 0.15 && g.f[x] < Math.max(...g.f), one = (name, x) => put(name, h.w, no(x), no(x) && g.cost[0][x] >= 2.5);
    put("all", h.w, 0, 0); if (lo < 0.5) { put("not named: no play is at 50% in both", h.w, 0, 0); continue; }
    one("named right", q); put("  GTOpen makes it under half the time", h.w, g.f[q] < 0.5, 0); put("  costs 0.5% or more by GTOpen free, however often made", h.w, g.cost[0][q] >= 0.5, g.cost[0][q] >= 2.5);
    one(["  folds", "  calls", "  raises"][q], q); if (g.cost[0].filter((x) => x < 1e9).sort((a, b) => a - b)[1] < 5) one("  next play within 5% by GTOpen free", q); if (lo < 0.8) one("  made 50 to 80% of the time", q);
    if (e.cost[0][q] >= 0.5) one("  held says it costs 0.5% or more", q);
    for (const x of K) if (x !== q && g.cost[0][x] < 1e9) one("CONTROL: the other plays called right instead", x);
  }
  console.log(flop, G.reached ? "" : "(GTOpen stopped at 0.34%, over its goal)"); for (const [k, u] of Object.entries(t)) console.log("  ", k.padEnd(58), `${(100 * u[0] / t.all[0]).toFixed(1).padStart(6)}% of hands  ${String(u[3]).padStart(6)}  wrong ${(100 * u[1] / u[0]).toFixed(2)}%  by 2.5% of the pot ${(100 * u[2] / u[0]).toFixed(2)}%`);
}
process.exit();
