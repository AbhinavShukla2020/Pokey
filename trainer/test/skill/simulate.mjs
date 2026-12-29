// The calibration of the skill test: players of known strength take it, and the result is held against what they really are.
//   node trainer/test/skill/simulate.mjs [TESTS] [FILES of nodes.mjs and charts.mjs]    without files: the stock kept here
import { readPool } from "./pool.mjs";
import { BLIND, EYES, LADDER, LEAKS, take } from "./players.mjs";
import { LEVELS, compare, findingsOf, levelOf, nextStep, readSlot } from "../../web/js/skill-test.js";

const sum = (l) => l.reduce((a, b) => a + b, 0);
const code = { fold: "f", check: "x", call: "c", raise: "r" };
/** So many rules of thumb there are, for before and after the flop together. */
const KINDS = 15;
/** One test taken: the answers in the form skill-test.js reads. */
export const answers = (t) => t.map((x) => ({ ...readSlot(x.slot), ok: x.ok, did: x.did, went: x.did === "call" || x.did === "raise", lost: x.ok ? 0 : Math.max(0, x.hand.cost[x.hand.kinds.indexOf(x.did)]), h: {} }));
const doc = (t) => ({ v: 1, end: 1, hands: t.map((x) => ({ slot: x.slot, g: x.ok ? "best" : "mistake", s: 0, a: 0, acts: [code[x.did]] })) });

/** {player: {tests, plain, hard: long-run shares, sd: of the two, truth: true places by rule, low, high: how often each, holds: how often the range has the truth, over, under}} */
export function calibrate(pool, players, n, seed = 1) {
  const out = {};
  for (const [name, play] of Object.entries(players)) {
    const tests = Array.from({ length: n }, (_, i) => take(pool, play, seed * 1e5 + i, i % KINDS));
    const list = tests.map(answers);
    const share = (l, s) => ((x) => x.filter((y) => y.ok).length / x.length)(l.filter((y) => y.sort === s));
    const of = (s) => { const v = list.map((l) => share(l, s)); const m = sum(v) / n; return [m, Math.sqrt(sum(v.map((x) => (x - m) ** 2)) / (n - 1))]; };
    const [plain, hard] = [of("plain"), of("hard")];
    // The truth by the same limits, from all tests of players with the same rule together.
    const truth = Array.from({ length: KINDS }, (_, k) => {
      const [p, q] = ["plain", "hard"].map((x) => ((l) => l.filter((y) => y.ok).length / Math.max(1, l.length))(list.filter((_, i) => i % KINDS === k).flat().filter((y) => y.sort === x)));
      return p < 0.65 ? 0 : Math.min(p < 0.8 ? 1 : 9, LEVELS.findIndex((l) => q < l.to));
    });
    const got = list.map((l) => levelOf(l));
    const rate = (f) => got.filter((g, i) => f(g, truth[i % KINDS])).length / n;
    out[name] = { tests, list, plain, hard, truth, got, holds: rate((g, t) => g.low <= t && t <= g.high), over: rate((g, t) => g.low > t), under: rate((g, t) => g.high < t), wide: sum(got.map((g) => g.high - g.low + 1)) / n };
  }
  return out;
}
/** How often the second player's test counts as better than the first one's, by the rule of compare(). Never the same hands: test i against test i + KINDS, a player with the same rule. */
export const apart = (a, b, by = KINDS) => ((n) => ({ better: n("better"), worse: n("worse") }))((w) => a.tests.filter((t, i) => compare(doc(b.tests[(i + by) % b.tests.length]), doc(t)) === w).length / a.tests.length);
/** How often the ranges of two players do not overlap at all. */
export const clear = (a, b) => a.got.filter((g, i) => g.high < b.got[(i + KINDS) % b.got.length].low).length / a.got.length;

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [n = 400, ...files] = process.argv.slice(2);
  const pool = readPool(files.length ? files : [new URL("./stock.jsonl.gz", import.meta.url).pathname]);
  const pct = (x) => `${Math.round(100 * x)}%`.padStart(5);
  const all = calibrate(pool, { ...BLIND, ...LADDER, ...EYES, ...LEAKS }, +n);
  const twin = calibrate(pool, { ...LADDER, ...EYES }, +n, 2);
  console.log(`${n} tests each\n${"".padEnd(28)}plain ±sd    deceiving ±sd | true levels | low end at 0-4            | high end at 0-4           | holds  over under levels | same player again called better, worse`);
  for (const [name, r] of Object.entries(all)) {
    const at = (k) => [0, 1, 2, 3, 4].map((l) => pct(r.got.filter((g) => g[k] === l).length / n)).join("");
    const again = twin[name] && apart(r, twin[name], 0);
    console.log(`${name.padEnd(28)}${pct(r.plain[0])} ±${(100 * r.plain[1]).toFixed(0).padStart(2)}  ${pct(r.hard[0])} ±${(100 * r.hard[1]).toFixed(0).padStart(2)}  |  ${[...new Set(r.truth)].sort().join(",").padEnd(9)}|${at("low")} |${at("high")} |${pct(r.holds)}${pct(r.over)}${pct(r.under)}  ${r.wide.toFixed(1)}   |${again ? pct(again.better) + pct(again.worse) : ""}`);
  }
  for (const set of [LADDER, EYES]) {
    console.log("\nTwo players told apart: the later test called better | ranges do not even touch");
    const names = Object.keys(set);
    for (let gap = 1; gap < names.length; gap++) for (let i = 0; i + gap < names.length; i++) console.log(`  ${names[i]} -> ${names[i + gap]}: ${pct(apart(all[names[i]], all[names[i + gap]]).better)} | ${pct(clear(all[names[i]], all[names[i + gap]]))}`);
  }
  console.log("\nWhat stands out: called a leaning (calls, folds, bets, checks) | a weak street");
  for (const [name, r] of Object.entries(all)) {
    const f = r.list.map((l) => findingsOf(l));
    console.log(`  ${name.padEnd(28)}${["calls", "folds", "bets", "checks"].map((w) => pct(f.filter((x) => x.way === w).length / n)).join("")} |${[0, 1, 2, 3].map((s) => pct(f.filter((x) => x.weak === s).length / n)).join("")}`);
  }
}
