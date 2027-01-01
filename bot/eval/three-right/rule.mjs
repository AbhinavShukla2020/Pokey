// Could the right play be named on the eight marked flops? Three still in, facing a bet, places that come up at least 1% of the time. GTOpen's figures (all 49 turn cards) are the truth: "held" = everybody
// keeps to our flop play, "free" = its own solve from nothing. The same flops are looked at for every line here, so nothing in it is a test.
//   Part 1  where the doubt comes from: what one half of the turn cards says against other cards, the other solution, GTOpen
//   Part 2  rules: in both solutions played at least F of the time and ahead of every other kind of play by X; "4x": X in each half of the turn cards too
//   Part 3  is the loss that is left spread over all hands or sits in few?
import { list, ours, gtopen, kinds, C } from "./read.mjs";
globalThis.pokeyAllSpots = true;
const { load, stop } = await import("../../../trainer/test/tutor/app.mjs");
const [L, MW] = await Promise.all(["multiway-lib", "multiway"].map((f) => load(f + ".js"))); await MW.pots;
const marked = (await L.multiIndex()).filter((x) => x.marks).map((x) => x.board), K = [0, 1, 2];
const lead = (c) => { const top = c.indexOf(Math.min(...c)); return [top, Math.min(...K.filter((q) => q !== top).map((q) => c[q])) - c[top]]; };
const rows = [];
for (const s of list().filter((x) => x.pot === "btn-sb-bb" && marked.includes(x.flop))) {
  const A = [1, 2].map((z) => ours(s, z)), G = { held: gtopen(s.flop, "held"), free: gtopen(s.flop, "free") };
  const pot = await L.openPot(`btn-sb-bb-${s.flop}`), odds = new Map(); for (const h of A[0].at.values()) odds.set(h.id, (odds.get(h.id) || 0) + h.w);
  for (const x of pot.streets[0].nodes) {
    const n = A[0].nodes.find((m) => m.path.join(".") === x.s.join("."));
    if (!n.in.every(Boolean) || n.acts[0].k !== "Fold" || odds.get(n.id) < 0.01) continue;
    const v = pot.node(pot.streets[0].k, x.s).priced();
    for (const [c] of v.hands) {
      const h = A.map((a) => a.at.get(`${n.id},${c}`)); if (!h[0]?.cost.judged || !h[1]?.cost.judged) continue;
      const d = MW.decision(v, [...C.COMBOS[c]].reverse()), has = K.filter((q) => n.acts.some((a) => (a.k === "Fold" ? 0 : a.k === "Call" ? 1 : 2) === q));
      const bad = has.filter((q) => n.acts.every((a, i) => (a.k === "Fold" ? 0 : a.k === "Call" ? 1 : 2) !== q || (d.marks || []).includes(i)));
      const g = Object.fromEntries(Object.entries(G).map(([w, t]) => { const u = t?.at.get(`${x.s.join(".")},${c}`); return [w, u && kinds(u, n.acts)]; }));
      rows.push({ flop: s.flop, way: x.s.join("."), c, w: h[0].w, h, has, bad, g });
    }
  }
  console.error(s.flop, rows.length, "free", G.free && [G.free.reached, ...G.free.last.gains.map((y) => y.toFixed(2))].join(" "));
}
const pc = (a, b, n = 1) => (b ? (100 * a / b).toFixed(n) : "-").padStart(6);
console.log("PART 1. Play ahead by X on one half of the turn cards of one solution: % of hands where it costs 0.5% of the pot or more by ...");
const BIN = [0, 1, 2, 3, 5, 8, 12, 20, 1e9];
const say = { "same solution, other 4 cards": (r, i, x, y, q) => r.h[i].cost[y][0][q], "other solution, same 4 cards": (r, i, x, y, q) => r.h[1 - i].cost[x][0][q], "other solution, other 4 cards": (r, i, x, y, q) => r.h[1 - i].cost[y][0][q], "other solution, all 8 cards": (r, i, x, y, q) => r.h[1 - i].cost.judged[0][q], "GTOpen held, 49 cards": (r, i, x, y, q) => r.g.held?.cost[0][q], "GTOpen free, 49 cards": (r, i, x, y, q) => r.g.free?.cost[0][q] };
console.log("ahead by".padEnd(32), BIN.slice(0, -1).map((b) => String(b).padStart(6)).join(""));
for (const [name, f] of Object.entries(say)) {
  const t = BIN.slice(1).map(() => [0, 0]);
  for (const r of rows) for (const i of [0, 1]) for (const [x, y] of [["first", "last"], ["last", "first"]]) { if (!r.h[i].cost[x]) continue; const [q, l] = lead(r.h[i].cost[x][0]), z = f(r, i, x, y, q); if (z === undefined) continue; const b = t[BIN.findIndex((e) => l < e) - 1]; b[0] += r.w; b[1] += r.w * (z >= 0.5); }
  console.log(name.padEnd(32), t.map((b) => pc(b[1], b[0])).join(""));
}
{ const t = BIN.slice(1).map(() => [0, 0, 0, 0]); let all = 0;
  for (const r of rows) { const a = lead(r.h[0].cost.judged[0]), b = lead(r.h[1].cost.judged[0]); all += r.w; if (a[0] !== b[0]) continue; const u = t[BIN.findIndex((e) => Math.min(a[1], b[1]) < e) - 1]; u[0] += r.w; if (r.g.held) { u[1] += r.w * (r.g.held.cost[0][a[0]] >= 0.5); } if (r.g.free) { u[2] += r.w; u[3] += r.w * (r.g.free.cost[0][a[0]] >= 0.5 && r.g.free.f[a[0]] < 0.15); } }
  console.log("both solutions, 8 cards: share".padEnd(32), t.map((b) => pc(b[0], all)).join("")); console.log("   wrong by GTOpen held".padEnd(32), t.map((b) => pc(b[1], b[0])).join("")); console.log("   wrong by GTOpen free".padEnd(32), t.map((b) => pc(b[3], b[2])).join("")); }

// Truth as in THREE-SURE.md: right if the favourite, made at least 15% of the time, or under 0.5% of the pot behind. In "held" the flop play is ours, so there only the cost counts.
const cost = (g, q, best) => g.cost[best ? 1 : 0][q];
const falseRight = (g, q, free, best) => cost(g, q, best) >= 0.5 && !(free && (g.f[q] >= 0.15 || g.f[q] === Math.max(...g.f)));
function right(r, { F, X, four, own, best }) {
  const q = r.h[0].f.indexOf(Math.max(...r.h[0].f));
  for (const h of r.h) {
    if (h.f[q] < F) return -1;
    for (const k of ["judged", ...(four ? ["first", "last"] : []), ...(own ? ["own"] : [])]) for (const z of best ? [0, 1] : [0]) { const c = h.cost[k]?.[z]; if (!c) return -1; const o = Math.min(...K.filter((e) => e !== q).map((e) => c[e])) - c[q]; if (!(o >= X)) return -1; }
  }
  return q;
}
function show(name, rule, only) {
  const t = { all: 0, plays: 0, named: 0, kinds: [0, 0, 0], held: [0, 0, 0], free: [0, 0, 0], heldB: [0, 0, 0], freeB: [0, 0, 0], easy: 0 }, by = {};
  for (const r of rows) {
    if (only && r.flop !== only) continue;
    const q = right(r, rule), n = r.bad.length + (q >= 0 && !r.bad.includes(q)); t.all += r.w; t.plays += r.w * n / r.has.length;
    if (q < 0) continue;
    t.named += r.w; t.kinds[q] += r.w; t.easy += r.w * (r.has.every((e) => e === q || r.bad.includes(e)));
    for (const [w, k, b] of [["held", "held", 0], ["free", "free", 0], ["held", "heldB", 1], ["free", "freeB", 1]]) { const g = r.g[w]; if (!g || (w === "free" && r.flop === "Js8s4c")) continue; const no = falseRight(g, q, w === "free", b); t[k][0] += r.w; t[k][1] += r.w * no; t[k][2] += r.w * (no && cost(g, q, b) >= 2.5); if (!b && w === "held") { const u = (by[r.flop] ??= [0, 0]); u[0] += r.w; u[1] += r.w * no; } }
  }
  const e = Object.values(by).map((u) => u[1] / u[0]), m = e.reduce((a, b) => a + b, 0) / e.length, se = Math.sqrt(e.reduce((a, b) => a + (b - m) ** 2, 0) / (e.length - 1) / e.length);
  console.log(name.padEnd(34), pc(t.named, t.all, 0), pc(t.plays, t.all, 0), " | held", pc(t.held[1], t.held[0], 2), pc(t.held[2], t.held[0], 2), " se", (100 * se).toFixed(2), " best", pc(t.heldB[1], t.heldB[0], 2), pc(t.heldB[2], t.heldB[0], 2), " | free", pc(t.free[1], t.free[0], 2), pc(t.free[2], t.free[0], 2), " best", pc(t.freeB[1], t.freeB[0], 2), pc(t.freeB[2], t.freeB[0], 2), " | f/c/r", t.kinds.map((x) => pc(x, t.named, 0)).join(""));
}
console.log("\nPART 2. rule: % of hands whose play is named right (= solver's own play called right), % of plays with a grade (marks of today and these) | false rights, and those that cost 2.5% of the pot or more (by weight): held, free (AhTh6s, AhJd3d) | which plays are named");
for (const F of [0.5, 0.8]) for (const X of [-1e9, -5, -2, -1]) show(`F ${F} X ${X < -99 ? "none, no judge" : X}`, { F, X });
for (const F of [0.5, 0.8]) for (const X of [0, 1, 2, 3, 5, 8, 12]) show(`F ${F} X ${X}`, { F, X });
for (const X of [0, 1, 2, 3, 5, 8]) show(`F 0.5 X ${X} 4x`, { F: 0.5, X, four: 1 });
for (const X of [0, 1, 2, 3, 5, 8]) show(`F 0.5 X ${X} 4x own best`, { F: 0.5, X, four: 1, own: 1, best: 1 });
console.log("\nby flop, F 0.5, no judge"); for (const f of new Set(rows.map((r) => r.flop))) show(f, { F: 0.5, X: -1e9 }, f);
console.log("\nby flop, F 0.5 X 3 4x own best"); for (const f of new Set(rows.map((r) => r.flop))) show(f, { F: 0.5, X: 3, four: 1, own: 1, best: 1 }, f);

console.log("\nPART 3. What a hand loses at the decision with our play (solution 1) by GTOpen held, going on as learned: where it sits");
for (const f of new Set(rows.map((r) => r.flop))) {
  const l = rows.filter((r) => r.flop === f && r.g.held).map((r) => [r.w, K.reduce((t, q) => t + (r.h[0].f[q] > 0 && r.g.held.cost[0][q] < 1e9 ? r.h[0].f[q] * r.g.held.cost[0][q] : 0), 0)]).sort((a, b) => b[1] - a[1]);
  const W = l.reduce((t, x) => t + x[0], 0), T = l.reduce((t, x) => t + x[0] * x[1], 0), upto = (p) => { let w = 0, s = 0; for (const x of l) { if (w > p * W) break; w += x[0]; s += x[0] * x[1]; } return s / T; };
  console.log(f, "mean loss", (T / W).toFixed(2), "% | worst 5/10/20% of hands hold", [0.05, 0.1, 0.2].map((p) => (100 * upto(p)).toFixed(0)).join("/"), "% | hands under 0.1%:", pc(l.filter((x) => x[1] < 0.1).reduce((t, x) => t + x[0], 0), W, 0), "% | over 1%:", pc(l.filter((x) => x[1] >= 1).reduce((t, x) => t + x[0], 0), W, 0), "%");
}
stop(); process.exit();
