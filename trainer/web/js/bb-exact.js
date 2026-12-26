// The big blind against one raise to 2.5 bb from the lojack, hijack, cutoff or button, 100 bb, everybody else out: what a call earns over a
// fold was worked out for single hands on 24 flops (data/bb-exact.json, made by trainer/bb-exact.mjs). For fold against call that has the last
// word over the chart, in the way close-opens.js does it first in, and close-opens.js is what the app asks: openOf(), closeness() and the
// sentences there answer for these hands too. This file has the list, the sorting and the words.
//
//   3-bets were not measured like that. There is a rougher count for them: threeBetOf().
//   Where the chart mostly 3-bets, that stays the play to learn unless that count speaks against it, and here `side` is "raise": openOf() says nothing
//   of such a hand, and only a fold of it is graded by the measured call (grade() in model.js). Where it does speak against it, the measured side of
//   fold and call is the play (`from: "raise"`), or, if none was measured, the whole spot is in doubt (noPlay()).
//   Hands the chart folds nearly always were not measured either: no record.
//
//   threeBetOf(q, i) a 3-bet that the count decides about, or null: {often, wrong, value, error, own, call, trail, behind: {fold, call}, share}.
//                   `often`: the chart makes it at least one time in ten; then it is here only if it is behind, and is never `wrong`. A seldom one is
//                   `wrong` when behind the fold or the call by more than that can be off. All others get no grade (closeness() in close-opens.js)
//   loadBB()        loads the list, or none where the charts are others
//   recordOf(q)     the record of a decision, a stored answer or a card: {k, bb, side: "call" | "fold" | "raise", how, turned, was, share, value, error, own, mark}
//                   `from`: "raise" where the chart's own play is a 3-bet that the count speaks against; `share` is then how often it makes that.
//                   `was`: how much of folding and calling is a call on the chart; `share`: how often the chart takes its own of the two;
//                   `own`: what the charts' own, weaker play after the flop makes of the call
//   recordsFor(line, stacks)  the same for all 169 classes (null where there is none), or null
import { className, classOf } from "./cards.js";
import { readPreKey } from "./model.js";
import { asSix } from "./trust.js";

export const TIED = 0.02; // bb: below this no side is called better
const OFTEN = 10; // %: from here on the chart makes a 3-bet often enough that a rough count alone does not call it wrong
const LEAST = 0.05; // bb: less than this is never a mistake
const KNOWN = 0.2; // bb: with a larger error nothing is said about which side is better
const UP = 10; // bb: the size of the 3-bet that was counted
const SEATS = ["UTG", "HJ", "CO", "BTN"];

/** What the app makes of one measured hand. */
export function sortBB([mark, value, error, own, f, c, r, note]) {
  const chart = c > f ? "call" : "fold";
  const main = r > f && r > c ? "raise" : chart;
  const out = (side, how) => ({ bb: true, side: main === "raise" ? main : side, how, turned: main !== "raise" && side !== chart, was: f + c ? c / (f + c) : 0, share: Math.max(f, c) / 100, value, error, own, mark, weak: false, ...(note && { weakly: true }) });
  if (note === "either") return out(chart, "even");
  if (mark !== "close") return out(mark, note === "borderline" ? "lean" : "clear");
  // A close value is no reason to go against the chart. With it, it is worth a word from half of its error on.
  if (value > 0 === (chart === "call") && Math.abs(value) >= Math.max(TIED, error / 2)) return out(chart, "lean");
  return out(chart, error > KNOWN ? "rough" : "even");
}

/** The record of a hand whose 3-bet is the chart's own play and falls behind: the measured one of fold and call takes its place. */
export const settle = (o, up) => (o.side === "raise" && up?.often && (o.mark === "call" || o.mark === "fold") && !o.weakly ? { ...o, side: o.mark, how: "clear", turned: true, from: "raise", share: up.share / 100 } : o);
/**
 * What the app makes of one 3-bet, or null where the chart makes it often enough and the count does not speak against it. Values over folding, everybody playing the charts; the rule is in CONTRACT.md.
 * A call never counts for more than its exact value: where the charts' play makes too much of it, a 3-bet is not blamed for that.
 */
export function sortUp([value, error, own, exact, callError, share]) {
  const call = Math.min(own, exact);
  const beyond = (gap, e) => gap > Math.max(e, LEAST);
  const behind = { fold: beyond(-value, error), call: beyond(call - value, Math.hypot(error, callError)) };
  const off = behind.fold || behind.call;
  const often = share >= OFTEN;
  return often && !off ? null : { often, wrong: off && !often, value, error, own, call, trail: Math.max(0, call) - value, behind, share };
}
let list = null; // {stack, to, by: {seat: [record or null per class]}}
let asked;
export const loadBB = () => (asked ??= fetch(new URL("../data/bb-exact.json", import.meta.url))
  .then((r) => (r.ok ? r.json() : null))
  .then(async (m) => {
    if (!m?.marks || m.charts !== (await (await import("./seats.js")).openPrint())) return (list = null);
    const ups = Object.fromEntries(SEATS.map((s) => [s, Array.from({ length: 169 }, (_, k) => { const x = m.ups?.[s]?.[className(k)]; return x ? sortUp(x) : null; })]));
    const by = Object.fromEntries(SEATS.map((s) => [s, Array.from({ length: 169 }, (_, k) => { const x = m.marks[s][className(k)]; return x ? { k, seat: s, ...settle(sortBB(x), ups[s][k]) } : null; })]));
    return (list = { ...m, by, ups });
  })
  .catch(() => ((asked = undefined), (list = null))));

/** Whose raise the big blind faces, if that was measured: at seven and eight seats once the extra ones have folded, which is the same hand. */
export const recordsFor = (line, players, stacks) => { const s = raiserOf(line, players, stacks); return s && list.by[s]; };
/** What was counted for the 3-bet of hand `k` against that seat, or null. */
export const upFor = (seat, k) => list?.ups[seat]?.[k] ?? null;
/** The 3-bets of all 169 classes that the chart makes often and the count speaks against (else null), or null. */
export const oftenOff = (line, players, stacks) => { const s = raiserOf(line, players, stacks); return s && list.ups[s].map((t) => (t?.often ? t : null)); };
/** Is the recommended play, at `main`, a 3-bet that the count speaks against? Then nobody knows the best one. */
export const noPlay = (q, main) => !!threeBetOf(q, main)?.often;
function raiserOf(line, players, stacks) {
  const l = list && Array.isArray(line) ? asSix(line.map(String), players) : null;
  if (l?.length !== 5 || stacks.some((x) => Math.abs((x ?? 100) - list.stack) > 0.5)) return null;
  const up = l.findIndex((t) => t !== "f");
  if (up < 0 || up > 3 || !/^r[\d.]+$/.test(l[up]) || Math.abs(+l[up].slice(1) - list.to) > 0.1 || l.slice(up + 1).some((t) => t !== "f")) return null;
  return SEATS[up];
}
/** Is the big blind to answer the small blind's own raise at 100 bb? That range is partly chance, so nobody is graded there. */
export function againstSmallBlind(line, players, stack) {
  const l = Array.isArray(line) ? asSix(line.map(String), players) : null;
  return l?.length === 5 && stack === 100 && l.slice(0, 4).every((t) => t === "f") && /^r/.test(l[4]);
}
export function recordOf(q) {
  const [seat, k] = placeOf(q);
  return seat ? list.by[seat][k] : null;
}
/** Only for the size that was counted, and where nothing better is known (values for every action); `opened`: the player made another one. */
export function threeBetOf(q, i) {
  const a = q?.acts?.[i];
  const to = typeof a === "string" ? /^r([\d.]+)$/.exec(a)?.[1] : a?.t === "r" && !a.allin ? a.to : 0;
  if (Math.abs((to || 0) - UP) > 0.1 || q.opened || (q.ev ?? q.e)) return null;
  const [seat, k] = placeOf(q);
  return seat ? upFor(seat, k) : null;
}
function placeOf(q) {
  const key = list && readPreKey(q?.key ?? q?.k);
  if (!key) return [];
  const seat = raiserOf(Array.isArray(q.line) ? q.line : key.line, key.players, key.stacks || [key.stack]);
  const cards = q.hero?.cards ?? q.c;
  const acts = q.acts?.map((a) => (typeof a === "string" ? a[0] : a.t));
  return seat && cards?.length === 2 && acts?.includes("f") && acts.includes("c") ? [seat, classOf(...cards)] : [];
}

/* ---------- words ---------- */

const ING = { call: "calling", fold: "folding" };
const other = (o) => (o.side === "call" ? "fold" : "call");
const cap = (t) => t[0].toUpperCase() + t.slice(1);
/** From here on the chart has one play to learn; between, it does both. */
export const bothWays = (o, least) => o.was > least && o.was < 1 - least;
export const doesBB = (o) => `${(o.from ? "3-bet" : o.turned ? other(o) : o.side)}s this ${Math.round(100 * o.share)}% of the time`.replace("100% of the time", "every time");
export const turnedBB = (o) => (o.from ? `Our chart ${doesBB(o)}, but by a rough count of our own a ${o.side} does better.` : o.turned ? `Our chart ${doesBB(o)}, but a more exact check found the ${o.side} ${o.how === "lean" ? "slightly " : ""}better.` : "");
export function sayBB(o) {
  if (o.how === "lean" && o.turned) return `${cap(ING[other(o)])} is too close to call wrong here.`; // turnedBB() names the better side
  if (o.how === "lean") return `${cap(ING[o.side])} is probably a little better here, but ${ING[other(o)]} is too close to call wrong.`;
  if (o.how === "even") return bothWays(o, 0.005) ? "Either way is fine here: as far as we can measure, calling and folding come out about the same." : `This one is close: our chart never ${other(o)}s it, but as far as we can measure, ${ING[other(o)]} comes out about the same.`;
  if (o.how === "rough") return `Not sure: our chart ${o.side}s this hand${bothWays(o, 0.005) ? " more often" : ""}, but we could not measure it exactly enough to call the ${other(o)} wrong.`;
  return "";
}
/** Does the call pay only with good play after the flop? With the charts' own play it would earn next to nothing or lose. */
export const needsPlay = (o) => !!o && o.side === "call" && o.how !== "even" && o.how !== "rough" && o.own < 0.05 && o.value - o.own >= 0.05;
/** The first words on a 3-bet that nobody can call right or wrong. */
export const sayUp = (t) => t.often ? `Our chart ${t.share >= 50 ? "mostly 3-bets this hand" : "3-bets this hand now and then"}, but by a rough count of our own that falls behind, so we call it neither right nor wrong.` : `Our chart ${t.share < 0.5 ? "never" : "seldom"} 3-bets this hand, but we could not check a 3-bet well enough to call it wrong.`;
/** Its figures, for "The numbers". */
export function upWords(t) {
  const gap = (x) => (Math.abs(x) < 0.005 ? "as much as" : `about ${Math.abs(x).toFixed(2)} bb ${x > 0 ? "more" : "less"} than`);
  const call = t.call > 0 || (t.behind.call && !t.behind.fold);
  return `A 3-bet was only counted roughly, with everybody playing our charts: it is worth ${gap(t.value)} a fold, give or take ${t.error.toFixed(2)} bb${call ? `, and ${gap(t.value - t.call)} a call${t.own <= t.call ? " played the same way" : ""}` : ""}. ${t.often ? "It falls behind by more than that can be off. But the count takes for granted that the raiser answers as on our charts, and our chart makes this 3-bet, so we call it neither right nor wrong." : t.wrong ? "It falls behind by more than that can be off." : "That is too rough to call it wrong."}`;
}
