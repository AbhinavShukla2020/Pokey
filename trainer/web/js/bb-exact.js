// The big blind against one raise to 2.5 bb from the lojack, hijack, cutoff or button, 100 bb, everybody else out: what a call earns over a
// fold was worked out for single hands on 24 flops (data/bb-exact.json, made by trainer/bb-exact.mjs). For fold against call that has the last
// word over the chart, in the way close-opens.js does it first in, and close-opens.js is what the app asks: openOf(), closeness() and the
// sentences there answer for these hands too. This file has the list, the sorting and the words.
//
//   3-bets were not measured. Where the chart mostly 3-bets, that stays the play to learn, and here `side` is "raise": openOf() says nothing
//   of such a hand, and only a fold of it is graded by the measured call (grade() in model.js). A 3-bet elsewhere is judged as before (defend.js).
//   Hands the chart folds nearly always were not measured either: no record.
//
//   loadBB()        loads the list, or none where the charts are others
//   recordOf(q)     the record of a decision, a stored answer or a card: {k, bb, side: "call" | "fold" | "raise", how, turned, was, share, value, error, own, mark}
//                   `was`: how much of folding and calling is a call on the chart; `share`: how often the chart takes its own of the two;
//                   `own`: what the charts' own, weaker play after the flop makes of the call
//   recordsFor(line, stacks)  the same for all 169 classes (null where there is none), or null
import { className, classOf } from "./cards.js";
import { readPreKey } from "./model.js";
import { asSix } from "./trust.js";

export const TIED = 0.02; // bb: below this no side is called better
const KNOWN = 0.2; // bb: with a larger error nothing is said about which side is better
const SEATS = ["UTG", "HJ", "CO", "BTN"];

/** What the app makes of one measured hand. */
export function sortBB([mark, value, error, own, f, c, r, note]) {
  const chart = c > f ? "call" : "fold";
  const main = r > f && r > c ? "raise" : chart;
  const out = (side, how) => ({ bb: true, side: main === "raise" ? main : side, how, turned: main !== "raise" && side !== chart, was: f + c ? c / (f + c) : 0, share: Math.max(f, c) / 100, value, error, own, mark, weak: false });
  if (note === "either") return out(chart, "even");
  if (mark !== "close") return out(mark, note === "borderline" ? "lean" : "clear");
  // A close value is no reason to go against the chart. With it, it is worth a word from half of its error on.
  if (value > 0 === (chart === "call") && Math.abs(value) >= Math.max(TIED, error / 2)) return out(chart, "lean");
  return out(chart, error > KNOWN ? "rough" : "even");
}

let list = null; // {stack, to, by: {seat: [record or null per class]}}
let asked;
export const loadBB = () => (asked ??= fetch(new URL("../data/bb-exact.json", import.meta.url))
  .then((r) => (r.ok ? r.json() : null))
  .then(async (m) => {
    if (!m?.marks || m.charts !== (await (await import("./seats.js")).openPrint())) return (list = null);
    const by = Object.fromEntries(SEATS.map((s) => [s, Array.from({ length: 169 }, (_, k) => { const x = m.marks[s][className(k)]; return x ? { k, seat: s, ...sortBB(x) } : null; })]));
    return (list = { ...m, by });
  })
  .catch(() => ((asked = undefined), (list = null))));

/** Whose raise the big blind faces, if that was measured: at seven and eight seats once the extra ones have folded, which is the same hand. */
export function recordsFor(line, players, stacks) {
  const l = list && Array.isArray(line) ? asSix(line.map(String), players) : null;
  if (l?.length !== 5 || stacks.some((x) => Math.abs((x ?? 100) - list.stack) > 0.5)) return null;
  const up = l.findIndex((t) => t !== "f");
  if (up < 0 || up > 3 || !/^r[\d.]+$/.test(l[up]) || Math.abs(+l[up].slice(1) - list.to) > 0.1 || l.slice(up + 1).some((t) => t !== "f")) return null;
  return list.by[SEATS[up]];
}
/** Is the big blind to answer the small blind's own raise at 100 bb? That range is partly chance, so nobody is graded there. */
export function againstSmallBlind(line, players, stack) {
  const l = Array.isArray(line) ? asSix(line.map(String), players) : null;
  return l?.length === 5 && stack === 100 && l.slice(0, 4).every((t) => t === "f") && /^r/.test(l[4]);
}
export function recordOf(q) {
  const key = list && readPreKey(q?.key ?? q?.k);
  if (!key) return null;
  const by = recordsFor(Array.isArray(q.line) ? q.line : key.line, key.players, key.stacks || [key.stack]);
  const cards = q.hero?.cards ?? q.c;
  const acts = q.acts?.map((a) => (typeof a === "string" ? a[0] : a.t));
  return by && cards?.length === 2 && acts?.includes("f") && acts.includes("c") ? by[classOf(...cards)] : null;
}

/* ---------- words ---------- */

const ING = { call: "calling", fold: "folding" };
const other = (o) => (o.side === "call" ? "fold" : "call");
const cap = (t) => t[0].toUpperCase() + t.slice(1);
/** From here on the chart has one play to learn; between, it does both. */
export const bothWays = (o, least) => o.was > least && o.was < 1 - least;
export const doesBB = (o) => `${(o.turned ? other(o) : o.side)}s this ${Math.round(100 * o.share)}% of the time`.replace("100% of the time", "every time");
export const turnedBB = (o) => (o.turned ? `Our chart ${doesBB(o)}, but a more exact check found the ${o.side} ${o.how === "lean" ? "slightly " : ""}better.` : "");
export function sayBB(o) {
  if (o.how === "lean" && o.turned) return `${cap(ING[other(o)])} is too close to call wrong here.`; // turnedBB() names the better side
  if (o.how === "lean") return `${cap(ING[o.side])} is probably a little better here, but ${ING[other(o)]} is too close to call wrong.`;
  if (o.how === "even") return bothWays(o, 0.005) ? "Either way is fine here: as far as we can measure, calling and folding come out about the same." : `This one is close: our chart never ${other(o)}s it, but as far as we can measure, ${ING[other(o)]} comes out about the same.`;
  if (o.how === "rough") return `Not sure: our chart ${o.side}s this hand${bothWays(o, 0.005) ? " more often" : ""}, but we could not measure it exactly enough to call the ${other(o)} wrong.`;
  return "";
}
/** Does the call pay only with good play after the flop? With the charts' own play it would earn next to nothing or lose. */
export const needsPlay = (o) => !!o && o.side === "call" && o.how !== "even" && o.how !== "rough" && o.own < 0.05 && o.value - o.own >= 0.05;
