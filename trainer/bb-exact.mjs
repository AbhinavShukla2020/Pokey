// What a call of the big blind is worth against one open: writes web/data/bb-exact.json from the measured marks, for js/bb-exact.js.
//   node trainer/bb-exact.mjs [MARKS.tsv] [FOOTINGS.tsv]      without names: bot/eval/bb-live-marks.tsv and bot/eval/threebet-footings.tsv
// Those are for 2.5 bb; bot/eval/bb-sizes-marks.tsv and bb-sizes-footings.tsv have 2 and 3 bb (BB-SIZES.md there).
// The marks and how they were made: bot/eval/PREFLOP-EXACT.md on branch preflop-exact. They belong to charts, so every share in them must be that of the charts
// that are here; else this stops, and test/core/bb-exact.test.mjs fails until marks for these charts are made.
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { install, stopWorkers } from "./test/core/shim.mjs";
import { famOf } from "../bot/eval/ranges-3bb/lib.mjs";

/** Seat of the opener at six seats -> the line to the big blind. */
export const linesTo = (to) => Object.fromEntries(["UTG", "HJ", "CO", "BTN"].map((s, i) => [s, [...Array(i).fill("f"), `r${to}`, ...Array(4 - i).fill("f")]]));
export const LINES = linesTo(2.5);
/** Marks that hold only just and that nothing backs up: too close to go against a chart that never calls. */
export const EITHER = { UTG: ["96s", "85s"] };

/**
 * What the few bet sizes behind these values do to a call, by family (famOf in bot/eval/ranges-3bb/lib.mjs), in bb: the value with those sizes less the stored
 * value with three sizes on every street. Measured on two boards only, BTN's pot, Jh7s4s and 8c5s3h (bot/eval/RANGES-3BB-EXACT.md, menu a), so no value is changed
 * by it. But a doubt keeps no mark: see leant().
 */
export const LEAN = { "22-66": -0.512, "77-99": -0.443, "TT-AA": 0.293, "A2s-A5s": -0.154, "A6s-A9s": -0.031, "suited big": 0.108, "suited conn": -0.062, "other suited": -0.037, "A2o-A9o": -0.052, "offsuit big": 0.091, "other offsuit": 0.058 };
/** A mark that would not clear its error, or 0.05 bb, with that taken out of the value is close. It only ever takes a mark away. */
export function leant(marks) {
  return Object.fromEntries(Object.entries(marks).map(([s, l]) => [s, Object.fromEntries(Object.entries(l).map(([h, m]) => {
    if (m.mark !== "call" && m.mark !== "fold") return [h, m];
    const left = (m.mark === "call" ? 1 : -1) * (m.value - LEAN[famOf(h)]);
    return [h, left > Math.max(m.error, 0.05) ? m : { ...m, mark: "close", clear: "" }];
  }))]));
}
/** {opener: {hand: {mark, value, error, own, shares: [fold, call, 3-bet] in per cent, clear: "clear" | "borderline" | ""}}} */
export function readMarks(text) {
  const [head, ...rows] = text.split("\n").filter((l) => l.trim() && !l.startsWith("#")).map((l) => l.split("\t"));
  const out = {};
  for (const r of rows) {
    const x = Object.fromEntries(head.map((n, i) => [n, r[i] ?? ""]));
    (out[x.opener] ??= {})[x.hand] = { mark: x.mark, value: +x.call_value_bb, error: +x.error_bb, own: +x.chart_own_call_bb, up: +x.threebet_own_bb, upError: +x.threebet_error_bb, shares: [+x.chart_fold, +x.chart_call, +x.chart_3bet], clear: x.how_clear, recommend: x.recommend };
  }
  return out;
}
/** One hand as the app keeps it: [mark, value, error, what the charts' own play makes of the call, fold %, call %, 3-bet %, "borderline" | "either"]. */
export const packed = (opener, hand, m) => [m.mark, m.value, m.error, m.own, ...m.shares, ...(EITHER[opener]?.includes(hand) ? ["either"] : m.clear === "borderline" ? ["borderline"] : [])];
/** The chart 3-bets a hand seldom below this. Seldom and other 3-bets are judged by different rules (CONTRACT.md). */
export const SELDOM = 0.1;
/** A 3-bet as the app keeps it: [its value, its error, the call with the charts' own play, the call's exact value, the call's error, chart's 3-bet %]. */
export const packedUp = (m, share) => [m.up, m.upError, m.own, m.value, m.error, share < SELDOM ? Math.min(9.9, Math.round(1000 * share) / 10) : Math.round(1000 * share) / 10];
/** The 3-bets of solved pots, {opener: {hand: [value with the best answer to a 4-bet, its error, that of its distance from the call, the same three never calling one, the call, the called pot, flops]}}. */
export function readPots(text) {
  const [head, ...rows] = text.split("\n").filter((l) => l.trim() && !l.startsWith("#")).map((l) => l.split("\t"));
  const out = {};
  for (const r of rows) {
    const x = Object.fromEntries(head.map((n, i) => [n, r[i]]));
    (out[x.opener] ??= {})[x.hand] = ["with", "with_fold", "with_call", "never", "never_fold", "never_call", "call", "called_pot", "flops", ...(+x.turns ? ["turns"] : [])].map((n) => +x[n]);
  }
  return out;
}
/** The rows of one size in the two files of 2 and 3 bb, as the functions above read them. */
export const ofSize = (text, to) => { const l = text.split("\n").filter((x) => x && !x.startsWith("#")); return [l[0], ...l.slice(1).filter((x) => x.startsWith(`${to}\t`))].map((x) => x.slice(x.indexOf("\t") + 1)).join("\n"); };
/** The chart does the other thing, and the value is under so many times its error: then that is the better side, but the chart's is not wrong. The same line as for 2.5 bb. */
const FIRM = 1.4;
/** A size as the app keeps it. `ups` leave out what `marks` has: [a 3-bet over a fold with the charts' own play, its error, how often the chart 3-bets in %]. */
export function sized(to, marks, pots, shares) {
  const each = (l, f) => Object.fromEntries(Object.entries(l).map(([s, x]) => [s, Object.fromEntries(Object.entries(x).map(([h, m]) => [h, f(m, s, h)]))]));
  const note = (m) => (m.mark !== "close" && m.shares[2] <= Math.max(m.shares[0], m.shares[1]) && (m.mark === "call") !== m.shares[1] > m.shares[0] && Math.abs(m.value) < FIRM * m.error ? "borderline" : "");
  return { to, marks: each(marks, (m, s, h) => packed("", h, { ...m, clear: note(m) })), ups: each(marks, (m, s, h) => { const u = packedUp(m, shares[s][h]); return [u[0], u[1], u[5]]; }), pots };
}
/** The hands whose shares are not those of `ask`, a function like engine.chartPreflop. */
export async function misfits(marks, ask, { className }, to = 2.5) {
  const out = [];
  for (const [seat, line] of Object.entries(linesTo(to))) {
    const pf = await ask(line, { players: 6, stack: 100 });
    pf.grid.forEach((q, k) => {
      const now = [0, 0, 0];
      q.forEach((x, i) => (now[pf.acts[i].t === "f" ? 0 : pf.acts[i].t === "c" ? 1 : 2] += 100 * x));
      const m = marks[seat][className(k)];
      if (!m || now.some((x, i) => Math.abs(x - m.shares[i]) > 1.01)) out.push(`${className(k)} against ${seat}`);
    });
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  install();
  globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
  const [{ openPrint }, { chartPreflop }, cards] = await Promise.all(["seats", "engine", "cards"].map((f) => import(`./web/js/${f}.js`)));
  const marks = leant(readMarks(fs.readFileSync(process.argv[2] || new URL("../bot/eval/bb-live-marks.tsv", import.meta.url), "utf8")));
  const pots = readPots(fs.readFileSync(process.argv[3] || new URL("../bot/eval/threebet-footings.tsv", import.meta.url), "utf8"));
  const bad = await misfits(marks, chartPreflop, cards);
  const ups = {};
  const shares = {};
  for (const [seat, line] of Object.entries(LINES)) {
    const pf = await chartPreflop(line, { players: 6, stack: 100 });
    const j = pf.acts.findIndex((a) => a.t === "r" && !a.allin);
    shares[seat] = Object.fromEntries(pf.grid.map((q, k) => [cards.className(k), q[j]]));
    ups[seat] = Object.fromEntries(Object.entries(shares[seat]).map(([h, x]) => [h, packedUp(marks[seat][h], x)]));
  }
  // The chart answers these sizes like 2.5 bb, so its shares are the same: misfits() sees to that.
  const [more, morePots] = ["marks", "footings"].map((x) => fs.readFileSync(new URL(`../bot/eval/bb-sizes-${x}.tsv`, import.meta.url), "utf8"));
  const sizes = [];
  for (const to of [2, 3]) {
    const m = leant(readMarks(ofSize(more, to)));
    bad.push(...(await misfits(m, chartPreflop, cards, to)).map((x) => `${x} to ${to} bb`));
    sizes.push(sized(to, m, readPots(ofSize(morePots, to)), shares));
  }
  if (bad.length) console.error(`These marks were made for other charts (${bad.slice(0, 5).join(", ")}). Nothing written.`), (process.exitCode = 1);
  else {
    const out = {
      charts: await openPrint(), stack: 100, to: 2.5,
      source: "The big blind against one raise to 2.5 bb, 100 bb, everybody else out: opener -> hand -> [mark, value, error, own, fold %, call %, 3-bet %, note]. Value: what a call earns over a fold, in bb, with near-perfect play after the flop on 24 flops and a rake of 5% up to 4 bb. Error: two standard errors already. Own: the same with the charts' own play after the flop. Mark call or fold: the value is larger than its error and than 0.05 bb. Close: everything else, and never a reason to call a play wrong. Note borderline: the chart does the other thing and the value is under 1.4 times its error. Note either: the same, against a chart that hardly ever calls. Hands the chart folds nearly always were not measured and are left out. ups: every hand: [a 3-bet over a fold with the charts' own play, its error, a call over a fold with the same play, the call's value as above, its error, how often the chart 3-bets in %]. That error is two standard errors and half a big blind for each flop the 3-bet leads to. pots: [a 3-bet over a fold from solved pots where a 4-bet gets the best answer, its error, the error of its distance from the call, the same three where the big blind never calls a 4-bet, the call over a fold, the 3-bet once it is called, flops]. sizes: the same for raises to 2 and 3 bb, with a 3-bet to four times that. There every hand was measured. An error there also has how far the value moves with a raiser who opens an eighth more hands (2 bb) or fewer (3 bb), and with a big blind who calls what this list says; a mark that does not stay the same with both is close. Note borderline as above. ups there: [a 3-bet over a fold with the charts' own play, its error, how often the chart 3-bets in %]. pots there: a last number 1 where the judgement of the 3-bet is another one with that raiser, so that there is none",
      marks: Object.fromEntries(Object.entries(marks).map(([s, l]) => [s, Object.fromEntries(Object.entries(l).filter(([, m]) => m.mark !== "not solved").map(([h, m]) => [h, packed(s, h, m)]))])),
      ups,
      pots,
      sizes,
      lean: { what: "How far the few bet sizes behind these values move a call, in bb by family of hands, on two boards. A mark whose value less this does not clear its error, or 0.05 bb, is close (leant in trainer/bb-exact.mjs).", by: LEAN },
    };
    fs.writeFileSync(new URL("./web/data/bb-exact.json", import.meta.url), JSON.stringify(out) + "\n");
    console.log([out, ...sizes].flatMap((z) => Object.entries(z.marks).map(([s, m]) => `${z.to} bb, ${s}: ${["call", "close", "fold"].map((x) => `${Object.values(m).filter((r) => r[0] === x).length} ${x}`).join(", ")}`)).join("\n"));
  }
  await stopWorkers();
}
