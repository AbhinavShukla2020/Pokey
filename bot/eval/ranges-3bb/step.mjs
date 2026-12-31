// The rounds of ../RANGES-3BB.md. One folder holds everything; what is there is never made again.
//   node step.mjs flops DIR             writes DIR/flops.json: the working set in four quarters, and the judging set
//   node step.mjs warm DIR OUT          round 0: the solves of BB-SIZES.md (OUT/3p3, OUT/3)
//   node step.mjs jobs DIR K [FIRST]    writes DIR/K/jobs.jsonl for round K from the ranges after round K - 1 (FIRST: only so many flops of the quarter)
//   node step.mjs time DIR K FIRST      hours for the whole, from the flops solved so far. Prints no value of a hand
//   node step.mjs settle DIR K          after a lap: the average of its four solutions, is it settled, and the solves for the judging set (DIR/judge/jobs.jsonl).
//                                       Ends with code 3 while an opener is not settled
//   node step.mjs judge DIR MARKS.tsv   C1 to C4 on the judging set. MARKS: ../bb-sizes-marks.tsv
//   OPENERS="btn co": only these. EXTRA: settings for the solves, as JSON. PAIRS: another place of pairs.bin
// DIR needs pairs.bin (pairs.c) and open-{utg,hj,co,btn}.txt (opens with RAISE=3).
import fs from "node:fs";
import { choose, key } from "../../../trainer/flop-set.mjs";
import { COMBOS, classOf, parse } from "../../../trainer/web/js/cards.js";
import * as G from "./game.mjs";
const [, , what, dir, ...rest] = process.argv;
const WHO = process.env.OPENERS?.split(" ") || G.OPENERS;
const read = (f) => JSON.parse(fs.readFileSync(f));
const put = (f, x) => { fs.mkdirSync(f.slice(0, f.lastIndexOf("/")), { recursive: true }); fs.writeFileSync(f + ".new", typeof x === "string" ? x : JSON.stringify(x)); fs.renameSync(f + ".new", f); };
const lib = read(new URL("../../../trainer/library.json", import.meta.url));
const round4 = (r) => [...r].map((x) => Math.round(x * 1e4) / 1e4);
export const QUARTER = (k) => (k - 1) % 4;

/** What an open earns when somebody in between comes in, times how often, and how often nobody does. */
export function others(file) {
  const [A, p, n, q] = [G.f64(), G.f64(), G.f64(), G.f64()];
  for (const l of fs.readFileSync(file, "utf8").split("\n")) {
    const w = l.split(" ");
    if (w[0][0] !== "r") continue;
    const h = G.HANDS.indexOf(w[1]);
    const between = (w[2].match(/\.[^.]+/g) || []).slice(0, SEATS);
    n[h] += +w[3];
    if (between.length === SEATS && between.every((x) => x === ".f")) p[h] += +w[3];
    else A[h] += +w[4], q[h] += +w[5];
  }
  // e: the standard error of that part
  return { A: A.map((x, h) => x / n[h]), p: p.map((x, h) => x / n[h]), e: A.map((x, h) => Math.sqrt(Math.max(0, q[h] / n[h] - (x / n[h]) ** 2) / n[h])) };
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
  for (const o of WHO) { out[o] = {}; for (const t of ["c", "r3", "r4"]) {
    const got = [];
    for (const q of quarters) for (let r = k; r >= 1; r--) if (QUARTER(r) === q && fs.existsSync(`${dir}/${r}/done`)) { for (const b of flops.quarters[q]) got.push(read(`${dir}/${r}/out/${o}-${t}-${b}.json`)); break; }
    out[o][t] = got.length ? got.map((x) => ({ ...x, board: x.id.slice(-6) })) : read(`${dir}/0/${o}-${t}.json`);
  } }
  return out;
}
export const fits = (P, S) => Object.fromEntries(Object.entries(S).map(([t, l]) => [t, [G.valuesOf(P, l, 0).all, G.valuesOf(P, l, 1).all]]));
let flops = what === "flops" ? null : read(`${dir}/flops.json`);

const SOLVES = ["c", "r3", "r4"];
/** The solves of `boards` for the ranges `used`. Hands outside a range that lose less than half a big blind by the action get a trace. */
function solves(o, got, used, boards) {
  const w = got.worth;
  const near = (k, a) => G.HANDS.map((_, h) => Math.max(...w[k].map((x) => x[h])) - w[k][a][h] < 0.5);
  const both = (x, y) => x.map((v, h) => v && y[h]);
  const can = { c: [near("bb", 1), near("open", 1)], r3: [near("bb", 2), both(near("open", 1), near("v3", 1))], r4: [both(near("bb", 2), near("v4", 1)), both(near("open", 1), near("v3", 2))] };
  return boards.flatMap((b) => SOLVES.map((t) => {
    const ranges = used[t].map((r, p) => { const top = Math.max(...r); return round4(r.map((x, h) => { const y = x / top; return y > 0.0015 ? y : can[t][p][h] || y > 0.0005 ? 0.0015 : 0; })); });
    const { pot, stack, allinSpr } = G.POTS[t];
    return { id: `${o}-${t}-${b}`, board: b, pot, stack, allinSpr, target: 0.0014, ...JSON.parse(process.env.EXTRA || "{}"), ranges };
  }));
}
/** The average of several solutions: what is played counts as often as one gets there by one's own play. */
export function average(plays) {
  const mul = (...l) => l[0].map((_, h) => l.reduce((p, x) => p * x[h], 1));
  const own = (s) => ({ open: G.f64(1), bb: G.f64(1), v3: s.open[1], vj: mul(s.open[1], s.v3[2]), v4: s.bb[2], jv: s.bb[2] });
  const r = plays.map(own);
  return Object.fromEntries(Object.keys(plays[0]).map((k) => [k, plays[0][k].map((x, a) => Float64Array.from(x, (_, h) => { let [n, d] = [0, 0]; plays.forEach((s, i) => { const w = r[i][k][h] + 1e-9; n += w * s[k][a][h]; d += w; }); return n / d; }))]));
}
/** What each answer is worth when `play` is played and the pots are worth `V`: the opener's in bb a deal, the big blind's in bb over folding each time it is asked. */
function worthOf(P, V, oth, play) {
  const got = G.play(P, V, oth, { rounds: 0, start: play });
  const met = G.HANDS.map((_, h) => { let m = 0; for (let q = 0; q < G.N; q++) m += P.M[h * G.N + q] * play.open[1][q]; return m; });
  return { got, met, open: got.worth.open, bb: got.worth.bb.map((x) => x.map((v, h) => (v * got.base[h]) / met[h] + 1)) };
}
const save = (f, x) => put(f, JSON.parse(JSON.stringify(x, (_, v) => (v instanceof Float64Array ? round4(v) : v))));
const pct = (x) => `${(100 * x).toFixed(1)}%`;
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
  for (const o of WHO) for (const t of SOLVES) {
    // The first list of 3-bets has the hands that matter most; the rest of the values come from the second one's own solves.
    const l = (d) => fs.readdirSync(`${from}/${d}/s`).filter((f) => f.startsWith(`${o}-${t}-`)).map((f) => old(`${from}/${d}/s/${f}`, `${o}-${t}-${f.slice(-10, -4)}`, f.slice(-10, -4)));
    const a = l(t === "c" ? "3p3/a" : "3/a");
    if (t !== "c") { const b = l("3/b"); a.forEach((x) => { const y = b.find((z) => z.board === x.board); [0, 1].forEach((p) => x.v[p].forEach((v, h) => { if (v === null && y.v[p][h] !== null) x.v[p][h] = y.v[p][h], x.n[p][h] = y.n[p][h]; })); }); }
    put(`${dir}/0/${o}-${t}.json`, a);
    console.log(o, t, a.length, "flops; hands with a value", [0, 1].map((p) => a[0].v[p].filter((x) => x !== null).length).join(" and "));
  }
} else if (what === "jobs") {
  const [k, first] = [+rest[0], +rest[1] || 99];
  const P = G.loadPairs(process.env.PAIRS || `${dir}/pairs.bin`);
  const S = solved(k - 1);
  const jobs = [];
  const notes = [];
  for (const o of WHO) {
    const V = fits(P, S[o]);
    const t0 = Date.now();
    const got = G.play(P, V, other(o));
    if (Math.max(...got.gain) > 0.001) throw new Error("the game before the flop is not solved: " + got.gain);
    const now = G.rangesOf(got.play);
    const last = k > 1 ? read(`${dir}/${k - 1}/ranges.json`)[o].used : now;
    // Half of what was solved for last, half of what now follows from it.
    const used = Object.fromEntries(SOLVES.map((t) => [t, now[t].map((r, p) => r.map((x, h) => (x + last[t][p][h]) / 2))]));
    notes.push([o, { used, now, play: got.play }]);
    console.log(`${o}: the game took ${Math.round((Date.now() - t0) / 1000)} s and ${got.rounds} rounds; a player can still gain ${got.gain.map((x) => x.toFixed(5)).join(" and ")} bb`);
    jobs.push(...solves(o, got, used, flops.quarters[QUARTER(k)].slice(0, first)));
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
} else if (what === "settle") {
  const K = +rest[0];
  if (K % 4) throw new Error("only after a whole lap");
  const P = G.loadPairs(process.env.PAIRS || `${dir}/pairs.bin`);
  const [S, before, A, B] = [solved(K), solved(K - 4), solved(K, [0, 2]), solved(K, [1, 3])];
  const out = {}, jobs = [];
  let open = 0;
  for (const o of WHO) {
    const oth = other(o);
    const V = fits(P, S[o]);
    const last = G.play(P, V, oth);
    if (Math.max(...last.gain) > 0.001) throw new Error("not solved: " + last.gain);
    const play = average([...[K - 2, K - 1, K].map((r) => read(`${dir}/${r}/ranges.json`)[o].play), last.play]);
    const ranges = G.rangesOf(play);
    // 1. The final ranges against those that each quarter was solved for.
    const over = Object.fromEntries([["c", 0.9], ["r3", 0.8]].map(([t, least]) => [t, { least, got: [0, 1].map((p) => Math.min(...[K - 3, K - 2, K - 1, K].map((r) => G.overlap(ranges[t][p], read(`${dir}/${r}/ranges.json`)[o].used[t][p])))) }]));
    // 2. How far the lap moved the values, at the same play.
    const [now, then] = [worthOf(P, V, oth, play), worthOf(P, fits(P, before[o]), oth, play)];
    const moved = Object.fromEntries([["open", "open", 1], ["call", "bb", 1], ["3-bet", "bb", 2]].map(([n, k, a]) => {
      let [m, w] = [0, 0];
      G.HANDS.forEach((_, h) => { const top = Math.max(...now[k].map((x) => x[h])); if (top - now[k][a][h] > 1) return; const c = G.CNT[h] * (k === "bb" ? now.met[h] : 1); m += c * Math.abs(now[k][a][h] - then[k][a][h]); w += c; });
      return [n, w ? m / w : 0];
    }));
    const ok = Object.values(over).every((x) => x.got.every((y) => y >= x.least)) && Object.values(moved).every((x) => x < 0.03);
    open += !ok;
    const halves = [A, B].map((x) => { const g = G.play(P, fits(P, x[o]), oth); return { play: g.play, ranges: G.rangesOf(g.play) }; });
    out[o] = { ok, over, moved, play, ranges, halves };
    console.log(`${o}: ${ok ? "settled" : "NOT settled"}. Overlap with what was solved for, least, big blind and opener: ${Object.entries(over).map(([t, x]) => `${t} ${x.got.map(pct).join(" ")} (limit ${pct(x.least)})`).join(", ")}. Moved in bb (limit 0.03): ${Object.entries(moved).map(([n, x]) => `${n} ${x.toFixed(3)}`).join(", ")}`);
    if (ok) jobs.push(...solves(o, now.got, ranges, flops.judge));
  }
  save(`${dir}/${K}/settled.json`, out);
  if (jobs.length) { save(`${dir}/judge/final.json`, Object.fromEntries(Object.entries(out).filter(([, x]) => x.ok))); put(`${dir}/judge/jobs.jsonl`, jobs.map((j) => JSON.stringify(j)).join("\n") + "\n"); }
  if (open) process.exit(3);
} else if (what === "judge") {
  const P = G.loadPairs(process.env.PAIRS || `${dir}/pairs.bin`);
  const final = read(`${dir}/judge/final.json`);
  const rows = fs.readFileSync(rest[0], "utf8").split("\n").filter((l) => l && l[0] !== "#").map((l) => l.split("\t"));
  const marks = rows.slice(1).map((l) => Object.fromEntries(rows[0].map((k, i) => [k, l[i]])));
  const verdict = {};
  for (const o of WHO.filter((x) => final[x])) {
    const { play, ranges, halves } = final[o];
    const oth = other(o);
    const L = Object.fromEntries(SOLVES.map((t) => [t, flops.judge.map((b) => ({ ...read(`${dir}/judge/out/${o}-${t}-${b}.json`), board: b }))]));
    const F = Object.fromEntries(SOLVES.map((t) => [t, [0, 1].map((p) => G.valuesOf(P, L[t], p))]));
    const all = worthOf(P, Object.fromEntries(SOLVES.map((t) => [t, F[t].map((f) => f.all)])), oth, play);
    const n = flops.judge.length;
    // One flop left out at a time, in all three pots together.
    const less = flops.judge.map((_, i) => { const use = flops.judge.map((_, j) => j).filter((j) => j !== i); const w = worthOf(P, Object.fromEntries(SOLVES.map((t) => [t, F[t].map((f) => f.fit(use))])), oth, play); return { open: w.open, bb: w.bb }; });
    const jack = (f) => { const x = less.map(f); const m = x.reduce((a, b) => a + b, 0) / n; return Math.sqrt(((n - 1) / n) * x.reduce((a, b) => a + (b - m) ** 2, 0)); };
    const res = { C1: {}, C2: {} };
    for (const k of ["open", "bb"]) {
      let [lost, wrong, w] = [0, 0, 0];
      const list = [];
      G.HANDS.forEach((name, h) => {
        const v = all[k].map((x) => x[h]);
        const b = v.indexOf(Math.max(...v));
        const c = G.CNT[h] * (k === "bb" ? all.met[h] : 1);
        w += c;
        v.forEach((x, a) => {
          const q = play[k][a][h];
          lost += c * q * (v[b] - x);
          if (a === b || q < 1e-4 || v[b] - x <= 0.05) return;
          const se = Math.hypot(jack((y) => y[k][b][h] - y[k][a][h]), k === "open" ? oth.e[h] : 0);
          if (v[b] - x > 2 * se) { wrong += c * q; list.push([c * q, `${name} ${(k === "open" ? ["fold", "open"] : ["fold", "call", "3-bet"])[a]} ${pct(q)} -${(v[b] - x).toFixed(2)}`]); }
        });
      });
      res.C1[k] = lost / w;
      res.C2[k] = wrong / w;
      list.sort((a, b) => b[0] - a[0]);
      res[`${k} wrong`] = list.slice(0, 12).map((x) => x[1]);
    }
    res.C3 = [0, 1].map((p) => G.overlap(halves[0].ranges.c[p], halves[1].ranges.c[p]));
    let [asked, other_] = [0, 0];
    const against = [];
    for (const m of marks.filter((x) => +x.size === 3 && x.opener.toLowerCase() === o && x.mark !== "close")) {
      const h = G.HANDS.indexOf(m.hand);
      asked += G.CNT[h];
      if (play.bb[m.mark === "call" ? 0 : 1][h] <= 0.5) continue;
      const now = all.bb[1][h] - all.bb[0][h];
      if (Math.abs(now - +m.call_value_bb) <= Math.hypot(+m.error_bb, 2 * jack((y) => y.bb[1][h] - y.bb[0][h]))) continue;
      other_ += G.CNT[h];
      against.push(`${m.hand} (${m.mark} ${m.call_value_bb}, now ${now.toFixed(2)})`);
    }
    const at = (h, a) => play.bb[a][G.HANDS.indexOf(h)];
    res.C4 = { share: other_ / asked, against, plain: [["AA", 2], ["KK", 2], ["72o", 0], ["83o", 0], ["94o", 0]].filter(([h, a]) => at(h, a) <= 0.5).map(([h]) => h) };
    res.passed = { C1: Object.values(res.C1).every((x) => x <= 0.02), C2: Object.values(res.C2).every((x) => x <= 0.03), C3: res.C3.every((x) => x >= 0.85), C4: res.C4.share <= 0.02 && !res.C4.plain.length };
    verdict[o] = res;
    console.log(`${o}: ${Object.values(res.passed).every(Boolean) ? "PASSED" : "NOT PASSED"} ${JSON.stringify(res.passed)}`);
    console.log(`  C1 lost in bb (0.02): open ${res.C1.open.toFixed(4)}, big blind ${res.C1.bb.toFixed(4)}; to a 3-bet and later, all together: opener ${all.got.gain[0].toFixed(4)}, big blind ${all.got.gain[1].toFixed(4)}`);
    console.log(`  C2 clearly wrong (3%): open ${pct(res.C2.open)}, big blind ${pct(res.C2.bb)}`);
    console.log(`  C3 halves (85%): big blind ${pct(res.C3[0])}, opener ${pct(res.C3[1])}`);
    console.log(`  C4 against the older marks (2%): ${pct(res.C4.share)} ${against.join(", ")}; plain hands wrong: ${res.C4.plain.join(" ") || "none"}`);
    console.log(`  opens ${G.combosOf(play.open[1]).toFixed(0)} combos, big blind calls ${G.combosOf(play.bb[1]).toFixed(0)}, 3-bets ${G.combosOf(play.bb[2]).toFixed(0)}`);
    for (const k of ["open", "bb"]) console.log(`  most wrong, ${k}: ${res[`${k} wrong`].join("; ") || "none"}`);
  }
  save(`${dir}/judge/verdict.json`, verdict);
}
