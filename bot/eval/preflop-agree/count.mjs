// The verdict of ../PREFLOP-AGREE.md:   node count.mjs CHARTS [OUT.json]      CHARTS: a folder with long, dec23, s102, s103, next .bin (unpacked). OUT: the grades for the app, of the kinds that pass.
import fs from "node:fs";
const T = new URL("../../../trainer/", import.meta.url).href;
const shim = await import(T + "test/core/shim.mjs");
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
shim.install();
const S = await import(T + "web/js/seats.js");
const C = { app: shim.rawEngine() };
for (const k of ["long", "dec23", "s102", "s103", "next"]) (shim.install({ data: { "preflop.bin": `${process.argv[2]}/${k}.bin` } }), C[k] = shim.rawEngine());
const KINDS = ["fold", "call", "raise"];
const VOTERS = ["app", "long", "dec23", "s102", "s103"];
const kind = (t) => (t === "f" ? 0 : t === "c" || t === "x" ? 1 : 2);
const size = (k) => (k % 14 === 0 ? 6 : Math.floor(k / 13) > k % 13 ? 4 : 12);
const sum = (l) => l.reduce((a, b) => a + b, 0);
const by = (p, k) => {
  const q = p.grid?.[k];
  if (!p.known || p.over || !q || !(sum(q) > 0.97)) return null;
  const o = [0, 0, 0];
  p.acts.forEach((a, i) => (o[kind(a.t)] += q[i] / sum(q)));
  return o;
};
/** 1 right, -1 wrong, 0 no grade. `first` is held to the narrower line for "wrong". */
const verdict = (l, j) => (l.every((x) => x[j] >= 0.3) ? 1 : l.every((x, n) => x[j] <= (n ? 0.1 : 0.05)) ? -1 : 0);
const res = {};
const out = {};
for (const l of S.linesOf(6).filter((x) => x.spot === "vs_limp" || x.spot === "squeeze")) {
  const line = [];
  for (const t of l.line) line.push(t === "R" ? "r" + C.app({ op: "preflop", line, players: 6, stack: 100 }).acts.find((x) => x.t === "r" && !x.allin).to : t);
  const P = Object.fromEntries(Object.entries(C).map(([k, e]) => [k, e({ op: "preflop", line, players: 6, stack: 100 })]));
  const plays = [...new Set(P.app.acts.map((a) => kind(a.t)))];
  const reach = P.app.seats[P.app.seat].reach;
  const all = P.app.grid.map((_, k) => {
    const q = Object.fromEntries(Object.keys(P).map((n) => [n, by(P[n], k)]));
    return VOTERS.every((v) => q[v]) ? q : null;
  });
  out[l.line.join(" ")] = { spot: l.spot, v: all.map((q) => (q ? [0, 1, 2].map((j) => (plays.includes(j) ? verdict(VOTERS.map((v) => q[v]), j) : 0)) : [0, 0, 0])) };
  const r = (res[l.spot] ??= {});
  for (const count of ["all", "open"]) for (const judge of ["next", "long", "dec23", "s102", "s103"]) {
    const o = ((r[count] ??= {})[judge] ??= { hands: 0, plays: 0, graded: 0, turned: 0, large: 0, wrong: 0, wrongTurned: 0, right: 0, unseen: 0 });
    const one = { ...o };
    for (const k in one) one[k] = 0;
    all.forEach((q, k) => {
      const w = reach[k] * size(k);
      if (!q || !(w > 0) || (count === "open" && VOTERS.every((v) => q[v][0] >= 0.95))) return;
      one.hands += w;
      const g = plays.map((j) => verdict(VOTERS.filter((v) => v !== judge).map((v) => q[v]), j));
      one.right += w * g.includes(1);
      plays.forEach((j, n) => {
        one.plays += w;
        if (!g[n]) return;
        one.graded += w;
        one.wrong += w * (g[n] < 0);
        const x = q[judge];
        if (!x) return void (one.unseen += w);
        const fav = x[j] >= Math.max(...x) - 1e-6;
        const turned = g[n] > 0 ? x[j] < 0.15 && !fav : x[j] >= 0.15;
        one.turned += w * turned;
        one.wrongTurned += w * (turned && g[n] < 0);
        one.large += w * (g[n] > 0 ? x[j] < 0.05 : fav);
      });
    });
    for (const k in one) o[k] += ((l.w || 1) * one[k]) / (one.hands || 1);
  }
}
const LIMITS = { turned: 1.5, large: 0.3, false: 10, graded: 40, right: 50 };
const passes = {};
for (const [spot, r] of Object.entries(res)) {
  passes[spot] = true;
  for (const [count, js] of Object.entries(r)) {
    const rows = Object.entries(js).map(([j, o]) => [j, { turned: (100 * o.turned) / o.graded, large: (100 * o.large) / o.graded, false: (100 * o.wrongTurned) / o.wrong, graded: (100 * o.graded) / o.plays, right: (100 * o.right) / o.hands }]);
    rows.push(["mean", Object.fromEntries(Object.keys(LIMITS).map((k) => [k, sum(rows.map(([, x]) => x[k])) / rows.length]))]);
    for (const [j, x] of rows) {
      const bad = Object.keys(LIMITS).filter((k) => (k === "graded" || k === "right" ? x[k] < LIMITS[k] : x[k] > LIMITS[k]));
      if (bad.length && (j === "next" || j === "mean")) passes[spot] = false;
      console.log(spot.padEnd(8), count.padEnd(5), j.padEnd(6), Object.entries(x).map(([k, v]) => `${k} ${v.toFixed(2)}`).join("  "), bad.length ? "over: " + bad.join(", ") : "ok");
    }
  }
  console.log(spot, passes[spot] ? "PASSES" : "DOES NOT PASS");
}
if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify({ lines: Object.fromEntries(Object.entries(out).filter(([, x]) => passes[x.spot]).map(([k, x]) => [k, x.v.map((v) => String.fromCharCode(97 + (v[0] + 1) * 9 + (v[1] + 1) * 3 + v[2] + 1)).join("")])) }) + "\n");
process.exit(0);
