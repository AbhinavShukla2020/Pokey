// How many plays keep a grade when two other sets of ranges may veto? A hand that a veto set does not hold (under 5% of its most held hand, as the builder cuts) has no grade: node held.mjs RANGES.json
// Only what the missing hands cost; what the vetoes take by disagreeing comes on top (about 5 to 8% of the named plays, forecast.py). The eight marked flops, three still in, facing a bet.
import fs from "node:fs";
import { list, ours, C } from "./read.mjs";
globalThis.pokeyAllSpots = true;
const { load, stop } = await import("../../../trainer/test/tutor/app.mjs");
const [L, MW] = await Promise.all(["multiway-lib", "multiway"].map((f) => load(f + ".js"))); await MW.pots;
const d = JSON.parse(fs.readFileSync(process.argv[2])), S = Object.fromEntries(Object.entries(d).map(([k, v]) => [k.split("/").pop().replace("blueprint-", "").replace("final", "dec23").replace(/\..*/, ""), v["btn-sb-bb"].ranges.map((r) => { const m = Math.max(...r); return r.map((w) => w / m >= 0.05); })]));
const names = Object.keys(S).filter((x) => x !== "preflop"), marked = (await L.multiIndex()).filter((x) => x.marks).map((x) => x.board), kind = (a) => (a.k === "Fold" ? 0 : a.k === "Call" ? 1 : 2), rows = [];
for (const s of list().filter((x) => x.pot === "btn-sb-bb" && marked.includes(x.flop))) {
  const A = [1, 2].map((z) => ours(s, z)), pot = await L.openPot(`btn-sb-bb-${s.flop}`), odds = new Map(); for (const h of A[0].at.values()) odds.set(h.id, (odds.get(h.id) || 0) + h.w);
  for (const x of pot.streets[0].nodes) { const n = A[0].nodes.find((m) => m.path.join(".") === x.s.join(".")); if (!n.in.every(Boolean) || n.acts[0].k !== "Fold" || odds.get(n.id) < 0.01) continue; const v = pot.node(pot.streets[0].k, x.s).priced();
    for (const [c] of v.hands) { const h = A.map((a) => a.at.get(`${n.id},${c}`)); if (!h[0]?.cost.judged || !h[1]?.cost.judged) continue;
      const m = MW.decision(v, [...C.COMBOS[c]].reverse()).marks || [], has = [0, 1, 2].filter((q) => n.acts.some((a) => kind(a) === q)), bad = has.filter((q) => n.acts.every((a, i) => kind(a) !== q || m.includes(i))), q = h[0].f.indexOf(Math.max(...h[0].f));
      const named = h.every((y) => y.f[q] >= 0.5 && Math.min(...[0, 1, 2].filter((e) => e !== q).map((e) => y.cost.judged[0][e])) - y.cost.judged[0][q] >= -2);
      rows.push({ p: n.p, k: C.classOf(...C.COMBOS[c]), w: h[0].w, g: (bad.length + (named && !bad.includes(q))) / has.length, named }); } }
}
const pc = (x) => `${(100 * x).toFixed(0)}%`.padStart(5), of = (V, p) => { let [a, g, n] = [0, 0, 0]; for (const r of rows) { if (p !== undefined && r.p !== p) continue; a += r.w; if (V.every((s) => S[s][r.p][r.k])) { g += r.w * r.g; n += r.w * r.named; } } return [pc(g / a), pc(n / a)].join(" /"); };
console.log("plays with a grade / hands whose best play is named".padEnd(54), "all".padStart(12), ["small blind", "big blind", "button"].map((x) => x.padStart(14)).join(""));
for (const V of [[], ...names.map((x) => [x]), ...names.flatMap((a, i) => names.slice(i + 1).map((b) => [a, b])), names]) console.log((V.join(" + ") || "no veto").padEnd(54), of(V).padStart(12), [0, 1, 2].map((p) => of(V, p).padStart(14)).join(""));
stop(); process.exit();
