// The verdict of ../PREFLOP-ALONE.md:   node five.mjs DATA [OUT.json] [--only=6,7]      DATA: bot/data of the main checkout. OUT: the grades of the kinds that pass. Rule, count and limits are those of ../preflop-agree/count.mjs; new are the kinds and the judge gtopen.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { openGtop } from "./gtop.mjs";
const T = new URL("../../../trainer/", import.meta.url).href;
const shim = await import(T + "test/core/shim.mjs");
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
shim.install();
const S = await import(T + "web/js/seats.js");
const B = await import(T + "web/js/bb-exact.js");
await B.loadBB();
const TR = await import(T + "web/js/trust.js");
const C = { app: shim.rawEngine() };
const DATA = process.argv[2];
const RUN = "deep-runs/fourbet-agree-2027-01-01/";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "preflop-five-"));
for (const [k, f] of Object.entries({ long: RUN + "charts/long.bin", dec23: "cache/preflop-2026-12-23/final-now.bin", s102: RUN + "charts/s102.bin", s103: RUN + "charts/s103.bin", next: "blueprint-next.bin" })) {
  let b = fs.readFileSync(path.join(DATA, f));
  if (b[0] === 0x1f && b[1] === 0x8b) b = zlib.gunzipSync(b);
  fs.writeFileSync(path.join(tmp, k), b);
  shim.install({ data: { "preflop.bin": path.join(tmp, k) } });
  C[k] = shim.rawEngine();
}
fs.rmSync(tmp, { recursive: true });
shim.install();
const gtop = openGtop(path.join(DATA, RUN + "gto/six.gtop"));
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
const verdict = (l, j) => (l.every((x) => x[j] >= 0.3) ? 1 : l.every((x, n) => x[j] <= (n ? 0.1 : 0.05)) ? -1 : 0);

const all6 = S.linesOf(6);
const sb = (l) => l.spot === "rfi" && l.line.length === 4;
const KINDS = [
  ["1 small blind first in", 100, (l) => sb(l) || (l.spot === "bvb" && l.line.length === 4 && !all6.some(sb))],
  ["2 blind against blind, later", 100, (l) => l.spot === "bvb" && l.line.length > 4 && !(l.line.length === 5 && l.line[4] === "R")],
  ["3 answers to a 3-bet", 100, (l) => l.spot === "vs_3bet" && !TR.checkedThree(l.line)],
  ["4 answers to a 4-bet", 100, (l) => l.spot === "vs_4bet"],
  ...[["5a", 20], ["5b", 40], ["5c", 200]].map(([n, stack]) => [`${n} stacks of ${stack} bb`, stack, (l) => ["rfi", "vs_open", "vs_3bet", "vs_4bet", "bvb"].includes(l.spot)]),
];
const f = (n) => Array(n).fill("f");
const COLD = [0, 1, 2, 3].flatMap((i) => [1, 2, 3, 4].filter((j) => j > i).flatMap((j) => [2, 3, 4, 5].filter((k) => k > j).map((k) => ({ line: [...f(i), "R", ...f(j - i - 1), "R", ...f(k - j - 1)], w: 1 }))));
const TWO = [["", 2], ["c", 2], ["R", 3], ["c R", 1.5], ["R R", 1.5], ["c R R", 0.4], ["R R R", 0.7]].map(([l, w]) => ({ line: l.split(" ").filter(Boolean), w }));
KINDS.push(["6 a raise and a 3-bet before you", 100, null, COLD], ["7 table of two", 100, null, TWO, 2]);
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7).split(",");
const LIMITS = { turned: 1.5, large: 0.3, false: 10, graded: 40, right: 50 };
const out = {};
for (const [name, stack, keep, list, players = 6] of KINDS) {
  if (only && !only.includes(name.split(" ")[0])) continue;
  const res = { all: {}, open: {} };
  const own = {};
  let [n, lost] = [0, 0];
  for (const l of list || all6.filter(keep)) {
    const line = [];
    for (const t of l.line) {
      if (t !== "R") { line.push(t); continue; }
      const a = C.app({ op: "preflop", line, players, stack }).acts?.filter((x) => x.t === "r") || [];
      const r = a.find((x) => !x.allin);
      line.push(r ? "r" + r.to : a.length ? "a" : "-");
    }
    if (line.includes("-")) { lost++; continue; } // nobody can raise there any more
    const P = Object.fromEntries(Object.entries(C).map(([k, e]) => [k, e({ op: "preflop", line, players, stack })]));
    if (P.app.over || !P.app.acts) { lost++; continue; }
    n++;
    for (const [k, p] of Object.entries(P)) if (!p.known) console.log(`${k} has no chart for ${players} players after "${line.join(" ")}"`);
    const g = stack === 100 && players === 6 ? gtop.at(line) : null;
    const plays = [...new Set(P.app.acts.map((a) => kind(a.t)))];
    const reach = P.app.seats[P.app.seat].reach;
    const known = B.recordsFor(line, players, [stack]);
    const hands = P.app.grid.map((_, k) => {
      if (known?.[k]) return null; // measured by itself
      const q = Object.fromEntries(Object.keys(P).map((x) => [x, by(P[x], k)]));
      if (g && g.reach(k) >= 0.02) q.gtopen = g.q(k);
      return VOTERS.every((v) => q[v]) ? q : null;
    });
    own[`${stack}|${l.line.join(" ")}`] = hands.map((q) => (q ? [0, 1, 2].map((j) => (plays.includes(j) ? verdict(VOTERS.map((v) => q[v]), j) : 0)) : [0, 0, 0]));
    for (const count of ["all", "open"]) for (const judge of ["next", "long", "dec23", "s102", "s103", ...(g ? ["gtopen"] : [])]) {
      const o = (res[count][judge] ??= { hands: 0, plays: 0, graded: 0, turned: 0, large: 0, wrong: 0, wrongTurned: 0, right: 0 });
      const one = Object.fromEntries(Object.keys(o).map((k) => [k, 0]));
      hands.forEach((q, k) => {
        const w = reach[k] * size(k);
        if (!q || !(w > 0) || (count === "open" && VOTERS.every((v) => q[v][0] >= 0.95)) || (judge === "gtopen" && !q.gtopen)) return;
        one.hands += w;
        const v = plays.map((j) => verdict(VOTERS.filter((x) => x !== judge).map((x) => q[x]), j));
        one.right += w * v.includes(1);
        plays.forEach((j, i) => {
          one.plays += w;
          if (!v[i]) return;
          one.graded += w;
          one.wrong += w * (v[i] < 0);
          const x = q[judge];
          if (!x) return;
          const fav = x[j] >= Math.max(...x) - 1e-6;
          const turned = v[i] > 0 ? x[j] < 0.15 && !fav : x[j] >= 0.15;
          one.turned += w * turned;
          one.wrongTurned += w * (turned && v[i] < 0);
          one.large += w * (v[i] > 0 ? x[j] < 0.05 : fav);
        });
      });
      for (const k in one) o[k] += ((l.w || 1) * one[k]) / (one.hands || 1);
    }
  }
  let passes = n > 0;
  console.log(`\n${name}: ${n} lines${lost ? `, ${lost} that do not exist at this depth` : ""}`);
  for (const [count, js] of Object.entries(res)) {
    const r = Object.entries(js).map(([j, o]) => [j, { turned: (100 * o.turned) / o.graded, large: (100 * o.large) / o.graded, false: (100 * o.wrongTurned) / o.wrong, graded: (100 * o.graded) / o.plays, right: (100 * o.right) / o.hands }]);
    const five = r.filter(([j]) => j !== "gtopen");
    r.push(["mean", Object.fromEntries(Object.keys(LIMITS).map((k) => [k, sum(five.map(([, x]) => x[k])) / five.length]))]);
    for (const [j, x] of r) {
      const bad = Object.keys(LIMITS).filter((k) => !(k === "graded" || k === "right" ? x[k] >= LIMITS[k] : x[k] <= LIMITS[k]));
      if (bad.length && ["next", "mean", "gtopen"].includes(j)) passes = false;
      console.log(count.padEnd(5), j.padEnd(6), Object.entries(x).map(([k, v]) => `${k} ${v.toFixed(2)}`).join("  "), bad.length ? "over: " + bad.join(", ") : "ok");
    }
  }
  console.log(passes ? "PASSES" : "DOES NOT PASS");
  if (passes) out[name] = own;
}
if (process.argv[3] && !process.argv[3].startsWith("--")) fs.writeFileSync(process.argv[3], JSON.stringify(out) + "\n");
process.exit(0);
