// Counts what rare-check.mjs wrote. Rule and limits: HARDER.md, "Are they true?"
import fs from "node:fs";
import path from "node:path";
const sum = (l) => l.reduce((a, b) => a + b, 0);
const pc = (x) => (Number.isFinite(x) ? `${(100 * x).toFixed(2)}%` : "-");
export const CHARTS = ["long", "dec23", "s102", "s103"];
const LARGE = 0.025;
/** Every mark of every hand: [{place, flop, street, h, kind, mark, ref: {A: false|true|null}, large}]. `bad`: false by the truth of SIZE-LATE.md; null: that solution cannot say. */
export function marks(out) {
  const by = new Map();
  for (const f of fs.readdirSync(out).filter((x) => /^(fine|A|app|long|dec23|s102|s103)\.\d+\.jsonl$/.test(x)).sort()) for (const l of fs.readFileSync(path.join(out, f), "utf8").trim().split("\n").filter(Boolean)) {
    const r = JSON.parse(l);
    const x = by.get(r.place) || by.set(r.place, { place: r.place, refs: {} }).get(r.place);
    if (r.hands) x.hands = r.hands;
    Object.assign(x.refs, r.refs);
  }
  const spots = new Map(JSON.parse(fs.readFileSync(path.join(out, "spots.json"), "utf8")).map((s) => [s.place, s]));
  const l = [];
  for (const x of by.values()) {
    if (!x.hands) continue;
    const s = spots.get(x.place);
    const street = 1 + s.x.steps.filter((y) => typeof y === "string").length;
    for (const h of x.hands) for (const [kind, mark, f, loss] of h.marks || []) {
      if (mark < 0) continue;
      const m = { place: x.place, flop: s.x.f, street, h, kind, mark, loss, f, bad: {}, large: {}, behind: {} };
      for (const [k, r] of Object.entries(x.refs)) {
        const g = !r.lacks && r.rare >= 0.01 ? r.hands[h.c] : null;
        if (!g?.[kind]) { m.bad[k] = null; continue; }
        const all = Object.values(g);
        const behind = (Math.max(...all.map((y) => y[1])) - g[kind][1]) / h.base;
        const right = behind < 0.005 || g[kind][0] >= 0.15 || (g[kind][0] > 0.02 && g[kind][0] >= Math.max(...all.map((y) => y[0])) - 1e-6);
        m.behind[k] = behind;
        m.bad[k] = (mark === 1) !== right;
        m.large[k] = m.bad[k] && (mark === 1 ? behind : loss) >= LARGE;
      }
      l.push(m);
    }
  }
  return l;
}
/** Rates of some marks by a reference, or the mean of several, with the error by leaving out one flop at a time. */
function tally(l, refs) {
  const t = {};
  for (const m of l) for (const r of refs) {
    const k = (t[m.flop] ??= { n: 0, bad: 0, large: 0, unknown: 0, wrong: 0, wrongBad: 0 });
    if (!(r in m.bad)) continue;
    if (m.bad[r] === null) { k.unknown++; continue; }
    k.n++, (k.bad += m.bad[r]), (k.large += m.large[r]);
    if (m.mark === 0) k.wrong++, (k.wrongBad += m.bad[r]);
  }
  return t;
}
const rate = (t, a, b = "n", skip) => { const l = Object.entries(t).filter(([f]) => f !== skip).map((x) => x[1]); return sum(l.map((x) => x[a])) / sum(l.map((x) => x[b])); };
const jack = (flops, f) => { const l = flops.map(f).filter(Number.isFinite); const m = sum(l) / l.length; return Math.sqrt(((l.length - 1) / l.length) * sum(l.map((x) => (x - m) ** 2))); };
export function compare(a, b, refs) {
  const [x, y] = [tally(a, refs), tally(b, refs)];
  const flops = [...new Set([...Object.keys(x), ...Object.keys(y)])];
  const of = (t, k) => [rate(t, k), jack(Object.keys(t), (f) => rate(t, k, "n", f))];
  const apart = (k) => [rate(x, k) - rate(y, k), jack(flops, (f) => rate(x, k, "n", f) - rate(y, k, "n", f))];
  const all = (t, k) => sum(Object.values(t).map((z) => z[k]));
  return { rare: { n: all(x, "n") / refs.length, bad: of(x, "bad"), large: of(x, "large"), falseBad: all(x, "bad") / refs.length, unknown: all(x, "unknown") / (all(x, "n") + all(x, "unknown")), wrong: rate(x, "wrongBad", "wrong") },
    other: { n: all(y, "n") / refs.length, bad: of(y, "bad"), large: of(y, "large"), falseBad: all(y, "bad") / refs.length, unknown: all(y, "unknown") / (all(y, "n") + all(y, "unknown")), wrong: rate(y, "wrongBad", "wrong") }, bad: apart("bad"), large: apart("large") };
}
const line = (x) => `${String(Math.round(x.n)).padStart(5)} marks, false ${pc(x.bad[0])} +- ${pc(x.bad[1])} (${x.falseBad.toFixed(1)}), large ${pc(x.large[0])} +- ${pc(x.large[1])}, of "wrong" false ${pc(x.wrong)}, unknown ${pc(x.unknown)}`;
export function count(out) {
  const l = marks(out);
  const done = new Set(l.map((m) => m.place)).size;
  console.log(`${done} places, ${new Set(l.filter((m) => m.h.g === "rare").map((m) => m.h.name)).size} rare hands and ${new Set(l.filter((m) => m.h.g === "control").map((m) => m.h.name)).size} others with marks`);
  const groups = { "the hands of the list": [(m) => m.h.g === "rare", (m) => m.h.g === "control"], "all other clear hands at these decisions": [(m) => !m.h.g && m.h.kin === 1, (m) => !m.h.g && m.h.kin === 0] };
  // Rivers: B is the turn by A and the river by B.
  const show = (say, list, refs, [a, b]) => {
    const c = compare(list.filter(a), list.filter(b), refs);
    if (!c.rare.n) return;
    console.log(`  ${say}\n    rare   ${line(c.rare)}\n    others ${line(c.other)}\n    apart  false ${pc(c.bad[0])} +- ${pc(c.bad[1])}${c.bad[0] > 2 * c.bad[1] ? "  CLEARLY MORE" : ""}, large ${pc(c.large[0])} +- ${pc(c.large[1])}${c.large[0] > 2 * c.large[1] ? "  CLEARLY MORE" : ""}`);
  };
  const asB = l.map((m) => (m.street === 3 ? m : { ...m, bad: { B: m.bad.A }, large: { B: m.large.A } }));
  for (const [name, g] of Object.entries(groups)) {
    console.log(`\n${name}`);
    show("A, turns and rivers", l, ["A"], g);
    show("B, turns (A) and rivers (B)", asB, ["B"], g);
    for (const [s, n] of [[2, "turns"], [3, "rivers"]]) for (const r of s === 2 ? ["A"] : ["A", "B"]) show(`${n}, ${r}`, l.filter((m) => m.street === s), [r], g);
    if (l.some((m) => "long" in m.bad)) {
      show("other charts, mean of four", l, CHARTS, g);
      for (const [s, n] of [[2, "turns"], [3, "rivers"]]) show(`${n}, other charts, mean of four`, l.filter((m) => m.street === s), CHARTS, g);
      for (const r of CHARTS) show(r, l, [r], g);
    }
  }
}
