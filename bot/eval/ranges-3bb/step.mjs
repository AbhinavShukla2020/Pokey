// The rounds of ../RANGES-3BB.md. One folder holds everything; what is there is never made again.
//   node step.mjs flops DIR             writes DIR/flops.json: the working set in four quarters, and the judging set
//   node step.mjs warm DIR OUT          round 0: the solves of BB-SIZES.md (OUT/3p3, OUT/3)
//   node step.mjs jobs DIR K [FIRST]    writes DIR/K/jobs.jsonl for round K from the ranges after round K - 1 (FIRST: only so many flops of the quarter)
//   node step.mjs time DIR K FIRST      hours for the whole, from the flops solved so far. Prints no value of a hand
// DIR needs pairs.bin (pairs.c) and open-{utg,hj,co,btn}.txt (opens with RAISE=3).
import fs from "node:fs";
import { choose, key } from "../../../trainer/flop-set.mjs";
import { COMBOS, classOf, parse } from "../../../trainer/web/js/cards.js";
import * as G from "./game.mjs";
const [, , what, dir, ...rest] = process.argv;
const read = (f) => JSON.parse(fs.readFileSync(f));
const put = (f, x) => { fs.mkdirSync(f.slice(0, f.lastIndexOf("/")), { recursive: true }); fs.writeFileSync(f + ".new", typeof x === "string" ? x : JSON.stringify(x)); fs.renameSync(f + ".new", f); };
const lib = read(new URL("../../../trainer/library.json", import.meta.url));
const round4 = (r) => [...r].map((x) => Math.round(x * 1e4) / 1e4);
export const QUARTER = (k) => (k - 1) % 4;

/** What an open earns when somebody in between comes in, times how often, and how often nobody does. */
export function others(file) {
  const [A, p, n] = [G.f64(), G.f64(), G.f64()];
  for (const l of fs.readFileSync(file, "utf8").split("\n")) {
    const w = l.split(" ");
    if (w[0][0] !== "r") continue;
    const h = G.HANDS.indexOf(w[1]);
    const between = (w[2].match(/\.[^.]+/g) || []).slice(0, SEATS);
    n[h] += +w[3];
    if (between.length === SEATS && between.every((x) => x === ".f")) p[h] += +w[3];
    else A[h] += +w[4];
  }
  return { A: A.map((x, h) => x / n[h]), p: p.map((x, h) => x / n[h]) };
}
let SEATS = 0;
const other = (o) => ((SEATS = { utg: 4, hj: 3, co: 2, btn: 1 }[o]), others(`${dir}/open-${o}.txt`));

/** A file of BB-SIZES.md (ownflops and gap) in the form of pairflops. */
function old(file, id, board) {
  const [v, n, w, m] = [0, 1, 2, 3].map(() => [G.f64(), G.f64()]);
  for (const l of fs.readFileSync(file, "utf8").split("\n").slice(1)) {
    const x = l.split(" ").map(Number);
    if (x.length < 6) continue;
    const k = classOf(...COMBOS[x[1]]);
    v[x[0]][k] += x[3] * x[5]; n[x[0]][k] += x[5]; w[x[0]][k] += x[2]; m[x[0]][k]++;
  }
  return { id, board, v: v.map((a, p) => [...a].map((x, h) => (n[p][h] ? x / n[p][h] : null))), n: n.map((a) => [...a]), w: w.map((a, p) => [...a].map((x, h) => (m[p][h] ? x / m[p][h] : 0))) };
}

/** The newest solve of every flop, by opener and pot, after round `k`; `quarters`: only these. */
export function solved(k, quarters = [0, 1, 2, 3]) {
  const out = {};
  for (const o of G.OPENERS) { out[o] = {}; for (const t of ["c", "r3", "r4"]) {
    const got = [];
    for (const q of quarters) for (let r = k; r >= 1; r--) if (QUARTER(r) === q && fs.existsSync(`${dir}/${r}/done`)) { for (const b of flops.quarters[q]) got.push(read(`${dir}/${r}/out/${o}-${t}-${b}.json`)); break; }
    out[o][t] = got.length ? got.map((x) => ({ ...x, board: x.id.slice(-6) })) : read(`${dir}/0/${o}-${t}.json`);
  } }
  return out;
}
export const fits = (P, S) => Object.fromEntries(Object.entries(S).map(([t, l]) => [t, [G.valuesOf(P, l, 0).all, G.valuesOf(P, l, 1).all]]));
let flops = what === "flops" ? null : read(`${dir}/flops.json`);

const SOLVES = ["c", "r3", "r4"];
if (what === "flops") {
  const set = choose([6, 12, 18, 24, 36, 48, 60, 72, 84]);
  const same = lib.flops.filter((b) => set.slice(0, 36).some((x) => key(parse(x)) === key(parse(b)))).length;
  // The first 36 are the library's own; if the program chose others today, those of the file stand and the rest is taken from what is left.
  const work = [...lib.flops, ...set.filter((b) => !lib.flops.some((x) => key(parse(x)) === key(parse(b))))].slice(0, 84);
  const w48 = work.slice(0, 48);
  put(`${dir}/flops.json`, { quarters: [0, 1, 2, 3].map((q) => w48.filter((_, i) => i % 4 === q)), judge: work.slice(48) });
  console.log(`${same} of the library's 36 chosen again; 48 to work with, ${work.length - 48} to judge by`);
} else if (what === "warm") {
  const from = rest[0];
  for (const o of G.OPENERS) for (const t of SOLVES) {
    // The first list of 3-bets has the hands that matter most; the rest of the values come from the second one's own solves.
    const l = (d) => fs.readdirSync(`${from}/${d}/s`).filter((f) => f.startsWith(`${o}-${t}-`)).map((f) => old(`${from}/${d}/s/${f}`, `${o}-${t}-${f.slice(-10, -4)}`, f.slice(-10, -4)));
    const a = l(t === "c" ? "3p3/a" : "3/a");
    if (t !== "c") { const b = l("3/b"); a.forEach((x) => { const y = b.find((z) => z.board === x.board); [0, 1].forEach((p) => x.v[p].forEach((v, h) => { if (v === null && y.v[p][h] !== null) x.v[p][h] = y.v[p][h], x.n[p][h] = y.n[p][h]; })); }); }
    put(`${dir}/0/${o}-${t}.json`, a);
    console.log(o, t, a.length, "flops; hands with a value", [0, 1].map((p) => a[0].v[p].filter((x) => x !== null).length).join(" and "));
  }
} else if (what === "jobs") {
  const [k, first] = [+rest[0], +rest[1] || 99];
  const P = G.loadPairs(`${dir}/pairs.bin`);
  const S = solved(k - 1);
  const jobs = [];
  const notes = [];
  for (const o of G.OPENERS) {
    const V = fits(P, S[o]);
    const t0 = Date.now();
    const got = G.play(P, V, other(o));
    const now = G.rangesOf(got.play);
    const last = k > 1 ? read(`${dir}/${k - 1}/ranges.json`)[o].used : now;
    // Half of what was solved for last, half of what now follows from it.
    const used = Object.fromEntries(SOLVES.map((t) => [t, now[t].map((r, p) => r.map((x, h) => (x + last[t][p][h]) / 2))]));
    notes.push([o, { used, now, play: got.play }]);
    console.log(`${o}: the game took ${Math.round((Date.now() - t0) / 1000)} s; a player can still gain ${got.gain.map((x) => x.toFixed(5)).join(" and ")} bb`);
    // Hands outside a range that lose less than half a big blind by the action get a trace.
    const w = got.worth;
    const near = (k, a) => G.HANDS.map((_, h) => Math.max(...w[k].map((x) => x[h])) - w[k][a][h] < 0.5);
    const can = { c: [near("bb", 1), near("open", 1)], r3: [near("bb", 2), G.HANDS.map((_, h) => near("open", 1)[h] && near("v3", 1)[h])], r4: [G.HANDS.map((_, h) => near("bb", 2)[h] && near("v4", 1)[h]), G.HANDS.map((_, h) => near("open", 1)[h] && near("v3", 2)[h])] };
    for (const b of flops.quarters[QUARTER(k)].slice(0, first)) for (const t of SOLVES) {
      const ranges = used[t].map((r, p) => { const top = Math.max(...r); return round4(r.map((x, h) => { const y = x / top; return y > 0.0015 ? y : can[t][p][h] || y > 0.0005 ? 0.0015 : 0; })); });
      const { pot, stack, allinSpr } = G.POTS[t];
      jobs.push({ id: `${o}-${t}-${b}`, board: b, pot, stack, allinSpr, target: 0.0014, ranges });
    }
  }
  // Flop by flop over all openers and pots, so that what is there at a stop is of one kind.
  jobs.sort((a, b) => flops.quarters[QUARTER(k)].indexOf(a.board) - flops.quarters[QUARTER(k)].indexOf(b.board));
  put(`${dir}/${k}/ranges.json`, Object.fromEntries(notes.map(([o, x]) => [o, JSON.parse(JSON.stringify(x, (_, v) => (v instanceof Float64Array ? round4(v) : v)))])));
  put(`${dir}/${k}/jobs.jsonl`, jobs.map((j) => JSON.stringify(j)).join("\n") + "\n");
  console.log(jobs.length, "solves; hands on the two sides, middle:", SOLVES.map((t) => { const l = jobs.filter((j) => j.id.includes(`-${t}-`)); return `${t} ${[0, 1].map((p) => l.map((j) => j.ranges[p].filter((x) => x).length).sort((a, b) => a - b)[l.length >> 1]).join("/")}`; }).join(", "));
} else if (what === "time") {
  const l = fs.readdirSync(`${dir}/${rest[0]}/out`).filter((f) => f.endsWith(".json")).map((f) => read(`${dir}/${rest[0]}/out/${f}`));
  const per = {};
  for (const x of l) { const [o, t] = x.id.split("-"); (per[t] ??= []).push(x); (per[o] ??= []).push(x); }
  for (const [k, v] of Object.entries(per)) { const s = v.map((x) => x.secs).sort((a, b) => a - b); console.log(`${k.padEnd(4)} ${v.length} solves, seconds on one core: middle ${Math.round(s[s.length >> 1])}, mean ${Math.round(s.reduce((a, b) => a + b, 0) / s.length)}, longest ${Math.round(s.at(-1))}; at most ${Math.max(...v.map((x) => x.mb))} MB; rounds up to ${Math.max(...v.map((x) => x.iters))}; worst distance ${(100 * Math.max(...v.map((x) => x.exploit))).toFixed(3)}%`); }
  const all = l.reduce((s, x) => s + x.secs, 0);
  const boards = new Set(l.map((x) => x.board || x.id.slice(-6))).size;
  const h = all / boards / 2 / 3600;
  console.log(`${boards} flops with all openers and pots: ${(all / 3600).toFixed(2)} hours of a core; a flop ${(60 * h).toFixed(1)} minutes with two side by side`);
  console.log(`a round of 12: ${(12 * h).toFixed(1)} h; two laps: ${(96 * h).toFixed(1)} h; four laps: ${(192 * h).toFixed(1)} h; the judging set of 36: ${(36 * h).toFixed(1)} h; two laps and the judging: ${(132 * h).toFixed(1)} h`);
}
