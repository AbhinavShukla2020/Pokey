// The big blind against one raise to 2, 2.5 or 3 bb from the lojack, hijack, cutoff or button, 100 bb, everybody else out: what a call earns over a
// fold was worked out for single hands on 24 flops, for each size by itself (data/bb-exact.json, made by trainer/bb-exact.mjs). For fold against call that has the last
// word over the chart, in the way close-opens.js does it first in, and close-opens.js is what the app asks: openOf(), closeness() and the
// sentences there answer for these hands too. This file has the list, the sorting and the words.
//
//   3-bets are judged by solved pots ("3-bets there, judged by solved pots" in CONTRACT.md), on two footings: with the best answer to a 4-bet,
//   and never calling one. Where the chart mostly 3-bets, that stays the play to learn unless it falls behind on both, and here `side` is
//   "raise": openOf() says nothing of such a hand, and only a fold of it is graded by the measured call (grade() in model.js). Where it does fall
//   behind, and does so with more folds too, the measured side of fold and call is the play (`from: "raise"`), or, if none was measured, the whole
//   spot is in doubt (noPlay()). A hand without a solved pot is never called wrong for the rough count of its 3-bet.
//   Hands the chart folds nearly always have no record of their call against 2.5 bb. Against 2 and 3 bb every hand has one.
//   The chart answers 2 and 3 bb as it answers 2.5 bb. So there more records go against it, and the sentences say that it does not tell the sizes apart.
//
//   threeBetOf(q, i) a 3-bet that this decides about, or null where chart and share do: {often, wrong, good, value, error, call, trail, behind: {fold, call}, share, feet}.
//                   `often`: the chart makes it at least one time in ten; then it is here only if it is behind, and is never `wrong`. A seldom one is
//                   `wrong` when it is behind on both footings and `good` when it is ahead on both. All others get no grade (closeness() in close-opens.js)
//   isCounted(q, i) is it a 3-bet of that kind at all? Then no rough count calls it wrong
//   solvedOf(q)     the same for whatever 3-bet of the hand was solved, also where the chart decides
//   levelOf(q)      a hand whose 3-bet and call are too close to tell apart, neither of them wrong: the sentence on it, or ""
//   loadBB()        loads the list, or none where the charts are others
//   sizeless(q)     does the big blind face a raise of a size that has no list, or whose list is not there?
//   recordOf(q)     the record of a decision, a stored answer or a card: {k, bb, to, side: "call" | "fold" | "raise", how, turned, was, share, value, error, own, mark}
//                   `from`: "raise" where the chart's own play is a 3-bet that the count speaks against; `share` is then how often it makes that.
//                   `was`: how much of folding and calling is a call on the chart; `share`: how often the chart takes its own of the two;
//                   `own`: what the charts' own, weaker play after the flop makes of the call
//   The opener against a 3-bet (data/vs-threebet.json, made by trainer/vs-threebet.mjs; how: bot/eval/VS-THREEBET.md) is answered here in the same way: a call against a fold, by solved
//   3-bet pots. Those records have `three`: {foe, to, up: how often the chart 4-bets in %}. A 4-bet was not measured, so it is neither right nor wrong (unmeasured()).
//   mayDeal(q)      may Practice ask this? None of the single hands left out (isOut()). Of the hands facing a 3-bet only those with a clear mark that the chart seldom 4-bets, in the pots that have clear ones of both kinds
//   unmeasured(q, i) the sentence for a play facing a 3-bet that nobody can call right or wrong, or ""
//   recordsFor(line, stacks)  the same for all 169 classes (null where there is none), or null
import { className, classOf } from "./cards.js";
import { readPreKey } from "./model.js";
import { doubted, isApart } from "./apart.js";
import { asSix, otherSize, threesOn, tsolverPre, usualRaise } from "./trust.js";
import { standing } from "./tsolver.js";
import { ask } from "./files.js";

export const TIED = 0.02; // bb: below this no side is called better
const OFTEN = 10; // %: from here on the chart makes a 3-bet often enough that it is not called wrong against it
const MORE = 0.05; // so many more or fewer folds of the opener must leave a verdict standing that goes against the chart
const LEAST = 0.05; // bb: less than this is never a mistake
const KNOWN = 0.2; // bb: with a larger error nothing is said about which side is better
const SEATS = ["UTG", "HJ", "CO", "BTN"];
export const NEVER = 0.03; // a play our chart makes less often than this it does not make: nothing else calls it right (unplayed() in close-opens.js)
/**
 * Does our own count put a play ahead, by more than its error, that our chart does not make? Then one of the two is wrong, and the hand has no grade and is not dealt (isOut()).
 * `row`: how often the chart folds, calls and 3-bets in %. A call that only beats the fold, where the chart 3-bets, is no such play. `up`: the count of the 3-bet.
 */
export function against(o, [f, c, r], up) {
  const less = (x) => x < 100 * NEVER;
  const call = o && (o.side !== "raise" || o.from) && Math.abs(o.value) > o.error ? (o.value > 0 ? less(c) : less(f)) : false;
  return !!call || (!!up?.good && less(r ?? up.share));
}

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
export const settle = (o, up) => (o.side === "raise" && up?.often && up.behind.any && up.firm && (o.mark === "call" || o.mark === "fold") && !o.weakly ? { ...o, side: o.mark, how: "clear", turned: true, from: "raise", share: up.share / 100 } : o);
/**
 * What is known of one 3-bet. `rough`: with everybody playing the charts. `pot`: from solved pots, in bb over folding: [value with the best answer to a
 * 4-bet, its error, the error of its distance from the call, the same three if the big blind never calls a 4-bet, the call, what the 3-bet is worth once it
 * is called, flops], or nothing. The rule is in CONTRACT.md.
 */
export function sortUp([value, error, own, exact, , share], pot, to = 2.5) {
  const often = share >= OFTEN;
  const none = { often, share, rough: value, wrong: false, good: false, ahead: false, firm: false };
  if (!pot) return { ...none, solved: false, value, error, own, call: Math.min(own, exact), trail: 0, behind: { fold: false, call: false, any: false }, feet: [] };
  // `turns`: with a raiser who opens a few hands more or fewer the verdict is another one, so there is none.
  const [v1, f1, c1, v2, f2, c2, call, called, flops, turns] = pot;
  const feet = [{ v: v1, f: f1, c: c1 }, { v: v2, f: f2, c: c2 }];
  const beyond = (gap, e) => gap > Math.max(e, LEAST);
  // `more`: the opener folds so much more often, and those hands come from the ones that call.
  const at = (x, more) => x.v + more * (to + 1.5 - called);
  const under = (x, more = 0) => ({ fold: beyond(-at(x, more), x.f), call: beyond(call - at(x, more), x.c) });
  const isBehind = (more) => feet.every((x) => { const u = under(x, more); return u.fold || u.call; });
  const isAhead = (more) => feet.every((x) => beyond(at(x, more), x.f) && beyond(at(x, more) - call, x.c));
  const any = !turns && isBehind(0);
  const ahead = !turns && [0, MORE, -MORE].every(isAhead);
  return { ...none, solved: true, leads: isAhead(0), pays: beyond(v1, f1) && beyond(v1 - call, c1), wrong: any && !often, good: ahead && !often, ahead, firm: any && isBehind(MORE), value: v1, error: f1, call, trail: Math.max(0, Math.max(0, call) - Math.max(v1, v2)), flops, feet, behind: { fold: feet.every((x) => under(x).fold), call: feet.every((x) => under(x).call), any } };
}
/** Is a 3-bet judged by this and not by the chart? Seldom ones are, and those that fall behind, but not where it is the play to learn and only just does. */
const judges = (up, main) => !up.often || (up.behind.any && (!main || up.firm));
/** One of the other sizes as the file keeps it, with what its `ups` leave out: [value, error, how often the chart 3-bets in %]. */
export const whole = (z) => ({ ...z, ups: Object.fromEntries(Object.entries(z.ups).map(([s, l]) => [s, Object.fromEntries(Object.entries(l).map(([h, [v, e, share]]) => { const [, call, off, own] = z.marks[s][h]; return [h, [v, e, own, call, off, share]]; }))])) });
let threes = null; // [{line, foe, to, deal, by: [record or null per class]}]
let list = null; // {stack, sizes: [{to, up, by: {seat: [record or null per class]}, ups, known}]}
let asked;
export const loadBB = () => Promise.all([loadBlind(), loadThrees()]).then(([l]) => l);
let askedThrees;
const loadThrees = () => (askedThrees ??= ask(new URL("../data/vs-threebet.json", import.meta.url))
  .then((r) => (r.ok ? r.json() : null))
  .then(async (m) => {
    if (!m?.pots || m.charts !== (await (await import("./seats.js")).openPrint())) return (threes = null);
    return (threes = m.pots.map((p) => ({ ...p, by: Array.from({ length: 169 }, (_, k) => { const x = p.marks[className(k)]; return x ? { k, seat: p.id, to: 2.5, ...sortBB(x), three: { foe: p.foe, to: p.to, up: x[6] } } : null; }) })));
  })
  .catch(() => ((askedThrees = undefined), (threes = null))));
/** The measured pot that a line leads to, for the opener to answer. */
function threeAt(line, players, stacks) {
  const l = threesOn() && threes && Array.isArray(line) ? asSix(line.map(String), players) : null;
  if (!l || stacks.some((x) => Math.abs((x ?? 100) - 100) > 0.5)) return null;
  return threes.find((p) => p.line.length === l.length && p.line.every((t, i) => t === l[i] || (t[0] === "r" && /^r[\d.]+$/.test(l[i]) && Math.abs(l[i].slice(1) - t.slice(1)) <= 0.1))) || null;
}
const NOBODY = Array(169).fill(null);
const loadBlind = () => (asked ??= ask(new URL("../data/bb-exact.json", import.meta.url))
  .then((r) => (r.ok ? r.json() : null))
  .then(async (m) => {
    if (!m?.marks || m.charts !== (await (await import("./seats.js")).openPrint())) return (list = null);
    const each = (f) => Object.fromEntries(SEATS.map((s) => [s, Array.from({ length: 169 }, (_, k) => f(s, className(k), k))]));
    const sorted = ({ to, marks, ups: rough, pots }) => {
      const known = each((s, h) => { const x = rough?.[s]?.[h]; return x ? sortUp(x, pots?.[s]?.[h], to) : null; });
      const by = each((s, h, k) => { const x = marks[s][h]; return x ? { k, seat: s, to, ...settle(sortBB(x), known[s][k]) } : null; });
      const ups = each((s, h, k) => { const t = known[s][k]; return t && judges(t, by[s][k]?.side === "raise") ? t : null; });
      const out = each((s, h, k) => { const [, , , , f = 100, c = 0, r] = marks[s][h] || []; return against(by[s][k], [f, c, r], known[s][k]); });
      return { to, up: 4 * to, by, ups, known, out };
    };
    return (list = { ...m, sizes: [m, ...(m.sizes || []).map(whole)].map(sorted) });
  })
  .catch(() => ((asked = undefined), (list = null))));

/** Is the hand of class `k` left out at this decision: on the list of apart.js, or by our own count against our chart? */
export const isOut = (line, players, k, stacks = [100]) => !tsolverPre() && (isApart(line, players, k) || countedOut(line, players, k, stacks));
function countedOut(line, players, k, stacks) {
  const x = globalThis.pokeyApart === "in" ? null : raiserOf(line, players, stacks);
  return !!x?.size.out[x.seat][k];
}
/** Whose raise the big blind faces, if that was measured: at seven and eight seats once the extra ones have folded, which is the same hand. */
export const recordsFor = (line, players, stacks) => { const x = raiserOf(line, players, stacks); return x ? x.size.by[x.seat].map((o, k) => (isOut(line, players, k, stacks) ? doubted(o) : o)) : threeAt(line, players, stacks)?.by ?? null; };
/** What was counted for the 3-bet of hand `k` against a raise of that seat to `to` bb, or null. */
export const upFor = (seat, k, to) => list?.sizes.find((z) => z.to === to)?.ups[seat]?.[k] ?? null;
/** The 3-bets of all 169 classes that the chart makes often and the count speaks against (else null), or null. */
export const oftenOff = (line, players, stacks) => { const x = raiserOf(line, players, stacks); return x && x.size.ups[x.seat].map((t, k) => (t?.often && !isOut(line, players, k, stacks) ? t : null)); };
/** Is the recommended play, at `main`, a 3-bet that the count speaks against? Then nobody knows the best one. */
export const noPlay = (q, main) => !!threeBetOf(q, main)?.often;
function raiserOf(line, players, stacks) {
  const l = list && Array.isArray(line) ? asSix(line.map(String), players) : null;
  if (l?.length !== 5 || stacks.some((x) => Math.abs((x ?? 100) - list.stack) > 0.5)) return null;
  const up = l.findIndex((t) => t !== "f");
  if (up < 0 || up > 3 || !/^r[\d.]+$/.test(l[up]) || l.slice(up + 1).some((t) => t !== "f")) return null;
  const size = list.sizes.find((z) => Math.abs(+l[up].slice(1) - z.to) < 0.1 + 1e-9);
  return size ? { seat: SEATS[up], size } : null;
}
/** The big blind against one raise of a usual size that has no list (otherSize() in trust.js), or whose list was made for other charts: the chart answers it like 2.5 bb, so nothing is graded. */
export function sizeless(line, players, stack) {
  const to = usualRaise(line, players, stack);
  return to !== null && (otherSize(line, players, stack) !== null || (Math.abs(to - 2.5) > 0.1 && !raiserOf(line, players, [stack])));
}
/** Is the big blind to answer the small blind's own raise at 100 bb? That range is partly chance, so nobody is graded there. */
export function againstSmallBlind(line, players, stack) {
  const l = Array.isArray(line) ? asSix(line.map(String), players) : null;
  return l?.length === 5 && stack === 100 && l.slice(0, 4).every((t) => t === "f") && /^r/.test(l[4]);
}
export function recordOf(q) {
  return tsolverPre() ? null : ownRecord(q); // another chart is the standard: what ours are worth against a fold is asked by model.js alone (ownRecord)
}
/** The same whatever the standard. */
export function ownRecord(q) {
  const { seat, size, k, out } = placeOf(q) ?? {};
  return seat ? (out ? doubted(size.by[seat][k]) : size.by[seat][k]) : null;
}
/** What our own solved pots say: {kind, value} of the play held against a fold. First in from close-opens.js, which sets `ofOpen`. */
export const ownValue = (q) => { const o = ownRecord(q) ?? ofOpen(q); return o && { kind: o.bb ? "call" : "raise", value: o.value }; };
let ofOpen = () => null;
export const setOpen = (f) => void (ofOpen = f);
/** Only for the size that was counted, and where nothing better is known (values for every action); `opened`: the player made another one. */
export function threeBetOf(q, i) {
  if (tsolverPre()) return null;
  const { seat, size, k } = upPlace(q, i) ?? {};
  return seat ? size.ups[seat][k] : null;
}
/** For a size of its own list: [what a call, what a 3-bet earns over a fold with everybody playing the charts], as data/defend.json has it for 2.5 bb. */
export function roughWorth(q) {
  const { seat, size, k } = placeOf(q) ?? {};
  const t = seat && size.to !== list.to && size.known[seat][k];
  return t ? [size.by[seat][k].own, t.rough] : null;
}
/** Is it a 3-bet of the kind judged here, whatever is known of it? */
export const isCounted = (q, i) => !!upPlace(q, i);
export function solvedOf(q) {
  const { seat, size, k } = upPlace(q, q?.acts?.findIndex((_, i) => upPlace(q, i))) ?? {};
  const t = seat && size.known[seat][k];
  return t?.solved ? t : null;
}
/** The chart 3-bets the hand often, a call of it is right as well, and the solved pots do not put one of the two in front. */
export function levelOf(q) {
  const [t, o] = [solvedOf(q), recordOf(q)];
  if (!t?.often || t.ahead || o?.side !== "raise" || o.mark !== "call" || o.weakly) return "";
  const hangs = (a, b) => `${a} probably does a little better than ${b} here, but that hangs on how often the raiser folds, so neither is wrong.`;
  return t.behind.any ? hangs("A call", "a 3-bet") : t.leads ? hangs("A 3-bet", "a call") : t.pays ? "A 3-bet is better than a call here only if you also play well against a 4-bet, so neither is wrong." : "A 3-bet and a call are too close to tell apart here, so neither is wrong.";
}
export function mayDeal(q) {
  if (tsolverPre()) { // a question has a right play and a wrong one
    const x = standing(q);
    const l = x ? x.at.kinds.map((kind) => x.at.mark(x.k, kind, ownValue(q)).v) : [];
    return l.includes(1) && l.includes(-1);
  }
  const at = readPreKey(q?.key ?? q?.k);
  const line = Array.isArray(q?.line) ? q.line : at?.line;
  const cards = q?.hero?.cards ?? q?.c;
  if (line && cards?.length === 2 && isOut(line, at?.players ?? q.seats?.length ?? 6, classOf(...cards), at?.stacks || [at?.stack ?? 100])) return false;
  if (!line || line.filter((t) => /^[rRa]/.test(t)).length < 2) return true;
  if (!threesOn()) return false;
  const { pot, k } = placeOf(q) ?? {};
  const o = pot?.deal && pot.by[k];
  return !!o && o.how === "clear" && o.three.up < OFTEN;
}
export function unmeasured(q, i) {
  if (q?.ev ?? q?.e) return ""; // values for every action are better than this
  const { pot, k } = placeOf(q) ?? {};
  const act = pot && q.acts?.[i];
  if (!act) return "";
  const o = pot.by[k];
  const t = typeof act === "string" ? act[0] : act.t;
  const than = o?.mark === "call" || o?.mark === "fold" ? ` Between the other two, a ${o.mark} is better.` : "";
  if (t !== "f" && t !== "c" && plainly(o) && o.three.up < OFTEN) return `${plainly(o)} How a 4-bet compares is not known, so it does not count.`;
  if (t !== "f" && t !== "c") return `We have not checked a 4-bet here, so it is neither right nor wrong.${than}`;
  // The chart mostly 4-bets it: nobody knows whether that beats a call. Only the worse one of call and fold can be wrong.
  return o?.side === "raise" && o.mark !== (t === "c" ? "fold" : "call") ? `Our chart mostly 4-bets this hand, but we have not checked that, so this is neither right nor wrong.${than}` : "";
}
function upPlace(q, i) {
  const a = q?.acts?.[i];
  const to = typeof a === "string" ? /^r([\d.]+)$/.exec(a)?.[1] : a?.t === "r" && !a.allin ? a.to : 0;
  if (!to || q.opened || (q.ev ?? q.e)) return null;
  const x = placeOf(q);
  return x && !x.out && Math.abs(to - x.size.up) <= 0.1 ? x : null;
}
function placeOf(q) {
  const key = list && readPreKey(q?.key ?? q?.k);
  if (!key) return null;
  const at = [Array.isArray(q.line) ? q.line : key.line, key.players, key.stacks || [key.stack]];
  const p = threeAt(...at);
  const x = p ? { seat: p.id, pot: p, size: { to: 2.5, by: { [p.id]: p.by }, ups: { [p.id]: NOBODY }, known: { [p.id]: NOBODY } } } : raiserOf(...at);
  const cards = q.hero?.cards ?? q.c;
  const acts = q.acts?.map((a) => (typeof a === "string" ? a[0] : a.t));
  return x && cards?.length === 2 && acts?.includes("f") && acts.includes("c") ? { ...x, k: classOf(...cards), out: isOut(at[0], at[1], classOf(...cards), at[2]) } : null;
}

/* ---------- words ---------- */

const ING = { call: "calling", fold: "folding" };
const other = (o) => (o.side === "call" ? "fold" : "call");
const cap = (t) => t[0].toUpperCase() + t.slice(1);
/** From here on the chart has one play to learn; between, it does both. */
export const bothWays = (o, least) => o.was > least && o.was < 1 - least;
/**
 * Where the play to learn is not the chart's own: what to do and how sure that is. Nothing of how it was found out, and no share of the chart's: the player has to choose, not to weigh two
 * sources. `chart`: what the chart does. `at`: against what, where that is not plain.
 */
export const turnedWords = (side, chart, { lean = false, rough = false, at = "" } = {}) => `A ${side} ${rough ? "does better" : lean ? "is probably a little better" : "is better"} here${at}${rough ? " as far as we can tell" : lean ? "" : ", and that is well checked"}, even if a chart shows a ${chart}.`;
/** Such a sentence among others. */
export const TURNED_SAY = /^A (?:fold|call|raise|3-bet) (?:is|does) (?:probably a little )?better here\b.*, even if a chart shows an? \S+\.$/;
/** The chart answers every raise up to 3 bb alike, so away from 2.5 bb the size is named. */
export const turnedBB = (o) => !o.turned ? "" : turnedWords(o.side, o.from ? "3-bet" : other(o), { lean: o.how === "lean", rough: !!o.from, at: o.three ? " against this 3-bet" : o.to !== 2.5 ? ` against a raise to ${o.to} bb` : "" });
/** The play our own value has ahead of the chart's `o.side` by more than it takes for a mistake, where that is not sure enough to go against the chart. Else "". */
export const aheadOf = (o) => {
  const ahead = o.apart || o.how === "clear" || Math.abs(o.value) <= LEAST ? "" : o.value < 0 ? "fold" : o.bb ? "call" : "raise";
  return ahead === o.side ? "" : ahead;
};
export const splitSay = (o) => (aheadOf(o) ? `Not sure: a ${o.side} is the usual play, but our own count puts a ${aheadOf(o)} ahead.` : "");
export function sayBB(o) {
  if (splitSay(o)) return splitSay(o);
  if (o.how === "lean" && o.turned) return `${cap(ING[other(o)])} is too close to call wrong here.`; // turnedBB() names the better side
  if (o.how === "lean" || (o.how === "even" && !o.apart && Math.abs(o.value) > LEAST && bothWays(o, 0.005))) return `${cap(ING[o.side])} is probably a little better here, but ${ING[other(o)]} is too close to call wrong.`;
  if (o.how === "even") return bothWays(o, 0.005) ? "Either way is fine here: calling and folding come out about the same." : `This one is close: a ${o.side} is the usual play, but ${ING[other(o)]} comes out about the same.`;
  if (o.how === "rough") return `Not sure: a ${o.side} is the ${bothWays(o, 0.005) ? "more " : ""}usual play, but that is no proof that a ${other(o)} is wrong here.`;
  return "";
}
/** Does the call pay only with good play after the flop? With the charts' own play it would earn next to nothing or lose. */
export const needsPlay = (o) => !!o && o.side === "call" && o.how !== "even" && o.how !== "rough" && o.own < 0.05 && o.value - o.own >= 0.05;
/** Call against fold, where the check settled it and the chart does not mostly raise: that much is sure, whatever is known of a raise. */
const plainly = (o) => (o?.how === "clear" && !o.from && ING[o.side] ? `${cap(ING[o.side])} is right here.` : "");
/** The first words on a 3-bet that nobody can call wrong; with the record `o` of the hand first what is right. */
export const sayOpen = (t, o) => (t.often || t.good || !plainly(o) ? sayUp(t) : `${plainly(o)} ${t.solved ? "Nothing shows that a 3-bet is worse" : "How a 3-bet compares is not known well enough"}, so it does not count.`);
/** The raise that stays open where call against fold is settled, or "". */
export const openRaise = (q, i) => { const o = recordOf(q); return !plainly(o) || q.ev || q.e || noRaise(q.acts?.[i]) ? "" : o.three ? (o.three.up < OFTEN ? "4-bet" : "") : ((t) => (t && !t.often && !t.good && !t.wrong ? "3-bet" : ""))(threeBetOf(q, i)); };
const noRaise = (a) => !a || ["f", "c"].includes(typeof a === "string" ? a[0] : a.t);
/** The first words on a 3-bet that nobody can call wrong. */
export const sayUp = (t) => t.often ? "A 3-bet probably earns less here, but that is not sure enough to call it wrong."
  : t.good ? "A 3-bet is a good play here too, even if a chart leaves it out."
  : t.solved ? "A 3-bet may be fine here too: nothing shows that it is wrong."
  : "How good a 3-bet is here is not known well enough to call it wrong.";
const gap = (x) => (Math.abs(x) < 0.005 ? "as much as" : `about ${Math.abs(x).toFixed(2)} bb ${x > 0 ? "more" : "less"} than`);
const LEADS = "It comes out ahead, but only while the raiser folds about as often as on our charts.";
/** Its figures, for "The numbers". `more`: good play after the flop was spoken of before. */
export function upWords(t, more = false) {
  if (!t.solved) return `A 3-bet was only counted roughly, with everybody playing our charts: it is worth ${gap(t.value)} a fold, give or take ${t.error.toFixed(2)} bb${t.call > 0 ? `, and ${gap(t.value - t.call)} a call` : ""}. That count is too rough to call it wrong.`;
  const [a, b] = t.feet;
  const rival = t.call > 0 ? [t.call, "a call", "c"] : [0, "a fold", "f"];
  const than = (x) => `${gap(x.v - rival[0])} ${rival[1]}, give or take ${x[rival[2]].toFixed(2)} bb`;
  const end = t.often ? (t.behind.any ? "It falls behind by more than that can be off. But our chart makes this 3-bet, so we do not call it wrong." : t.ahead ? "It comes out ahead." : t.leads ? LEADS : "That does not settle which is better.") : t.wrong ? "It falls behind by more than that can be off." : t.good ? "It comes out ahead by more than that can be off." : t.leads ? LEADS : "That is not enough to call it right or wrong.";
  return `By pots we solved on ${t.flops} flops, a 3-bet is worth ${than(a)}${Math.abs(a.v - b.v) >= 0.005 ? `, if you give a 4-bet the best answer. If you never call a 4-bet, it is worth ${than(b)}` : ""}. ${more ? "That also takes a raiser for granted who answers as on our charts." : "That takes good play after the flop for granted, and a raiser who answers as on our charts."} ${end}`;
}
