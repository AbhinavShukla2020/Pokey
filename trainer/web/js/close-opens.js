// First in, the chart only says how often it opens a hand, not what that is worth. For four seats (lojack, hijack, cutoff, button, at six,
// seven and eight players, 100 bb, a raise to 2.5 bb) every hand was measured more exactly, and there the measurement has the last word:
// data/close-opens.json has it, made by trainer/close-opens.mjs, with the name of the charts it holds for. With other charts there is none.
// This is the one source for all of the app: which play is recommended, how it is graded and what is said about it.
//
//   clear   marked "open" or "fold": that is the play, and the other one is graded by the value it gives up
//   lean    close, but measured well: the side of the value is a little better, and the other one costs next to nothing
//   even    close, measured well, and no side comes out ahead: either way is fine
//   rough   measured too roughly to say, mostly pairs. That is no tie: the chart's own play is the one to learn
// The big blind against one raise is sorted in the same way, call against fold, in bb-exact.js. Everything below answers for both: a record
// with `bb` is one of those. Its 3-bets were not measured, so they are neither the recommended side nor the other one (roleOf()).
//
// Of the last three neither side is ever called wrong: such a choice has no grade and counts neither for nor against the player.
//
//   closeOpens()        loads the list. engine.js waits for it before it hands out one of these charts, weigh() in preflop-why.js as well
//   corrected(pf, line) the chart with the recommended play in place of its own for the hands where the two differ. `pf.measured` has
//                       the record of openOf() for every hand, `pf.chart` the untouched chart; a chart without them was not measured
//
// The row of such a hand is [0, 1] or [1, 0]. That names a play and is NO share: nobody has found that it is raised 100% of the time. It
// serves to pick the main play and to grade. So the row carries `words`, one per action, and whatever shows shares shows those instead:
//   saidShare(freq, i)  "93%", or the word
//   mixSaid(names, freq) "Fold 93%, Raise 7%", or "Fold (close), Raise (a little better)"
//   inWords(q, freq)    the shares of a decision or a stored answer (which keeps numbers only) with their words, if they need any
//   withNever(freq)     the same with one action more, that the solver never takes
//   barOf(freq, i)      how far a bar is filled: not at all where there is no share
// Shares of a whole range count the untouched chart (preflopMix in model.js).
//
//   openOf(q)           {k, side: "raise" | "fold", how, turned, was, value, error, weak} for a decision, a stored answer or a card's record, or
//                       null. `was`: how often the chart itself raises; `turned`: the chart mostly does the other thing
//   openSay(o)          the sentence for such a hand, "" for a clear one the chart plays the same way
//   turnedSay(o)        what is said wherever the recommended play is not the chart's own, else ""
//   closeness(q, i)     {v: "close", rough, right, say} for a choice that would be graded wrong only because the chart seldom makes it, or null.
//                       `right`: it is even the recommended one, and an older chart called it wrong
//   tooClose(q, i)      is there one?
//   tiedBy(q, i)        what a grade keeps of that as `tied`: false, true, or "rough"
//   outrun(q, i)        the play our value has ahead of this one: then this one is not called right
//   unplayed(q, i)      a play that our own chart does not make: not called right either
//   nearWord(q, i)      the same in a few words for a list, or ""
//   againstChart(n)     the sentence for `n` of them in a look back
import { className, classOf } from "./cards.js";
import { isAggro, kindOf, readAct, readPreKey } from "./model.js";
import { NEVER, TIED, aheadOf, bothWays, unmeasured, loadBB, recordOf, recordsFor, sayBB, sayOpen, setOpen, splitSay, threeBetOf, turnedBB, turnedWords, upFor, oftenOff } from "./bb-exact.js";
import { doubted, isApart } from "./apart.js";
import { aloneIn, tsolverPre } from "./trust.js";
import { pct } from "./util.js";
import { ask } from "./files.js";

const KNOWN = 0.05; // bb: an error above this is too much to say anything
/** What the app makes of one measured hand. `was`: how often the chart raises it. */
export function sortOut([mark, value, error, weak], was) {
  const up = was > 0.5;
  const out = (side, how) => ({ side: side ? "raise" : "fold", how, turned: side !== up, was, value, error, weak: !!weak });
  if (mark !== "close") return out(mark === "open", "clear");
  if (!(error <= KNOWN)) return out(up, "rough");
  // Inside its own error a value is no reason to go against the chart.
  if (Math.abs(value) < TIED || (Math.abs(value) <= error && value > 0 !== up)) return out(up, "even");
  return out(value > 0, "lean");
}

let list = null; // {stack, to, seats, by: {behind: [record per class]}}
let asked;
/** Loads both lists. Resolves to that of the opens. */
export const isListed = () => !!list; // are the values here?
export const closeOpens = () => Promise.all([opens(), loadBB()]).then(([l]) => l);
const opens = () => (asked ??= ask(new URL("../data/close-opens.json", import.meta.url))
  .then((r) => (r.ok ? r.json() : null))
  .then(async (m) => {
    if (!m?.marks) return (list = null);
    const { openCharts, openPrint } = await import("./seats.js");
    if (m.charts !== (await openPrint())) return (list = null);
    const by = {};
    for (const { n, line, usual } of await openCharts()) {
      const behind = n - 1 - line.length;
      if (by[behind] || !m.marks[behind]) continue;
      const up = usual.acts.findIndex(isAggro);
      by[behind] = usual.grid.map((q, k) => ({ k, ...sortOut(m.marks[behind][className(k)], q[up]) }));
    }
    return (list = { ...m, by });
  })
  .catch(() => ((asked = undefined), (list = null))));

/** As the records stand today: a hand that is left out is not sure (apart.js), and at a seat where nothing is graded (aloneIn in trust.js) none is called well checked. */
const toldAt = (by, line, n) => by && ((closed) => by.map((o, k) => (isApart(line, n, k) ? doubted(o) : closed && o?.how === "clear" ? { ...o, how: "lean" } : o)))(aloneIn(line, n));
const seatOf = (players, line, stacks) => toldAt(!list || line.some((t) => t !== "f") || stacks.some((x) => Math.abs(x - list.stack) > 0.5) || !list.seats[players]?.includes(players - 1 - line.length) ? null : list.by[players - 1 - line.length], line, players);
/** Only a raise of the measured size against a fold. */
const measuredActs = (acts) => acts?.length === 2 && acts.some((a) => a.t === "f") && acts.some((a) => isAggro(a) && Math.abs((a.to ?? 0) - list.to) <= 0.01);
export const openOf = (q) => (tsolverPre() ? null : ownOpen(q)); // another chart is the standard: ours has no say, but for what a play is worth (ownValue in bb-exact.js)
function ownOpen(q) {
  const key = list && readPreKey(q?.key ?? q?.k);
  if (!key) return bbOf(q);
  const by = seatOf(key.players, Array.isArray(q.line) ? q.line : key.line, key.stacks || [key.stack]);
  const cards = q.hero?.cards ?? q.c;
  return by && cards?.length === 2 && measuredActs(q.acts?.map((a) => (typeof a === "string" ? readAct(a) : a))) ? by[classOf(...cards)] : bbOf(q);
}
setOpen(ownOpen);
/** Of a hand the chart mostly 3-bets there is nothing to say: that play was not measured. */
const bbOf = (q) => { const o = recordOf(q); return o && o.side !== "raise" ? o : null; };
/** What an action is to a record: "best" the recommended side, "other" the one it was measured against, null neither. */
export const roleOf = (o, act) => { const k = kindOf(act); return k === o.side ? "best" : o.bb && k === "raise" ? null : "other"; };

export function corrected(pf, line) {
  if (line.some((t) => t !== "f")) return answers(pf, line);
  const by = pf.grid && !pf.over && seatOf(pf.seats.length, line, pf.seats.map((s) => s.stack + s.bet));
  if (!by || !measuredActs(pf.acts)) return pf;
  return { ...pf, measured: by, chart: pf.grid, grid: pf.grid.map((q, k) => (q && by[k]?.turned ? turnedRow(by[k], pf.acts) : q)) };
}

/** How sure a play is that is not the chart's own, for the line under a verdict. */
export const certainty = (q) => { const o = openOf(q); return o?.from ? "As far as we can tell" : o?.how === "lean" ? "Probably, not certain" : "Well checked"; };
export const UNCHECKED = "not checked";
/** What a turned row says of its 3-bet: only counted roughly, or not at all. */
const ROUGHLY = [UNCHECKED, "worse", "not sure", "good too"];
/** Was the play at `i` itself measured, so that the words of the row speak of it? */
export const checked = (freq, i) => !!freq.words && !ROUGHLY.includes(freq.words[i]);
/** The big blind's answers: here the grid also has hands that were not measured or that the chart 3-bets, and `measured` has null for them. `stays`: of those it 3-bets, the ones whose call was
 * measured clearly better than a fold, so that folding them is wrong whatever the 3-bet is worth (as grade() in model.js has it). */
function answers(pf, line) {
  const by = pf.grid && !pf.over && recordsFor(line, pf.seats.length, pf.seats.map((s) => s.stack + s.bet));
  if (!by) return pf;
  return { ...pf, ups: oftenOff(line, pf.seats.length, pf.seats.map((s) => s.stack + s.bet)), measured: by.map((o) => (o && o.side !== "raise" ? o : null)), stays: by.map((o) => o?.side === "raise" && o.mark === "call" && !o.weakly && o.value >= 0.05), chart: pf.grid, grid: pf.grid.map((q, k) => (q && by[k]?.turned ? turnedRow(by[k], pf.acts, q) : q)) };
}

/** The recommended play of a turned hand in the place of its row `was`. A 3-bet, which was not measured, keeps the share it has on the chart. */
export function turnedRow(o, acts, was) {
  const ups = o.bb ? acts.map((a, i) => (isAggro(a) && !o.from ? was[i] : 0)) : []; // where the 3-bet itself was the chart's play it is not the one to learn, so it has no share either
  const rest = 1 - ups.reduce((n, x) => n + x, 0);
  return Object.assign(acts.map((a, i) => ({ best: rest, other: 0 })[roleOf(o, a)] ?? ups[i]), { words: wordsOf(o, acts) });
}
const wordsOf = (o, acts) => acts.map((a) => ({ best: o.how === "lean" ? "a little better" : "better", other: o.how === "lean" ? "close" : "" })[roleOf(o, a)] ?? upWord(o));
const upWord = (o) => { const t = upFor(o.seat, o.k, o.to); return t ? (t.wrong ? "worse" : t.good ? "good too" : "not sure") : UNCHECKED; };
export function inWords(q, freq = q.freq) {
  const o = freq.words ? null : openOf(q);
  return o?.turned ? Object.assign([...freq], { words: wordsOf(o, q.acts.map((a) => (typeof a === "string" ? readAct(a) : a))) }) : freq;
}
export const saidShare = (freq, i, share = pct) => (freq.words ? freq.words[i] : share(freq[i]));
export const mixSaid = (names, freq, share = pct) => names.map((n, i) => (!freq.words ? `${n} ${share(freq[i])}` : freq.words[i] ? `${n} (${freq.words[i]})` : n)).join(", ");
/** The same with one more action behind, which the solver never takes. */
export const withNever = (freq) => Object.assign([...freq, 0], freq.words && { words: [...freq.words, ""] });
export const barOf = (freq, i) => (freq.words ? 0 : freq[i]);

/** What is said wherever the recommended play is not the chart's own, else "". */
export const turnedSay = (o) => (o?.bb ? turnedBB(o) : o?.turned ? turnedWords(o.side, o.side === "raise" ? "fold" : "raise", { lean: o.how === "lean" }) : "");
const ING = { raise: "raising", fold: "folding", call: "calling" };
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const otherOf = (o) => (o.side === "raise" ? "fold" : "raise");
const PURE = 0.005; // the chart has one play
const CLEAR = 0.8; // from this share on it has one play to learn
/** May the hand be taken off the list of things to learn? Only where the chart does both as well. */
export const eitherWay = (o) => o.how === "even" && bothWays(o, PURE);
export const unsure = (o) => o.how === "rough" && bothWays(o, 1 - CLEAR);
export function openSay(o) {
  if (o.bb) return sayBB(o);
  if (splitSay(o)) return splitSay(o);
  const [me, other] = [ING[o.side], ING[otherOf(o)]];
  if (o.how === "lean") return `${cap(me)} is probably a little better here, and ${other} costs next to nothing.`;
  if (eitherWay(o)) return "Either way is fine here: raising and folding come out about the same.";
  if (o.how === "even") return `This one is close: a ${o.side} is the usual play, but ${other} costs next to nothing.`;
  if (unsure(o)) return `Not sure: a ${o.side} is the more usual play, but which of the two is better is not known.`;
  if (o.how === "rough") return `The ${o.side} is the play to learn here, but that is not sure enough to call the ${otherOf(o)} wrong.`;
  return "";
}
export function closeness(q, i) {
  const none = unmeasured(q, i);
  if (none) return { v: "close", rough: true, right: false, say: none };
  const up = threeBetOf(q, i);
  if (up) return up.wrong || up.good ? null : { v: "close", rough: true, right: false, say: sayOpen(up, recordOf(q)) };
  const o = q?.opened || (q?.ev ?? q?.e) ? null : openOf(q); // `opened`: the player made another size than the chart's
  const act = o && (typeof q.acts[i] === "string" ? readAct(q.acts[i]) : q.acts[i]);
  if (!act || !roleOf(o, act)) return null;
  const play = q.freq ?? q.fr ?? q.f?.map((x) => x / 100);
  const right = roleOf(o, act) === "best";
  if (right) return o.turned && play && play[i] < 0.5 ? { v: "close", rough: false, right, say: o.how === "clear" ? `${cap(ING[o.side])} is right here.` : openSay(o) } : null;
  return o.how === "clear" ? null : { v: "close", rough: o.how === "rough" || !!aheadOf(o), right, say: openSay(o) };
}
const AHEAD = 0.05; // bb: so much behind by our own count and a play is not called right, however often the chart makes it
/**
 * The play that our measured value has ahead of the one at `i`, by more than that: "raise", "fold" or "call", else "". Raise against fold first in, call against fold
 * where that was measured. Inside its error such a value proves nothing, but then nor is it shown that the play is right. It only ever takes a grade away (grade() in model.js).
 */
export function outrun(q, i) {
  if (q?.ev ?? q?.e) return ""; // values for every action are better than this
  const o = recordOf(q) || openOf(q);
  const k = o && q.acts?.[i] && kindOf(typeof q.acts[i] === "string" ? readAct(q.acts[i]) : q.acts[i]);
  const on = o?.bb ? "call" : "raise"; // the value is that of this play over a fold
  return k === on && o.value < -AHEAD ? "fold" : k === "fold" && o.value > AHEAD ? on : "";
}
/**
 * Is the play at `i` one that our own chart does not make (NEVER)? Then it is not called right, whatever else speaks for it: most often that was the rough count of defend.js, which cannot tell it from the
 * chart's own play, and that is no proof that it is as good. It only ever takes a grade away. Before the flop, from a decision or a stored answer.
 */
export function unplayed(q, i) {
  if (q?.street || q?.s || (q?.ev ?? q?.e) || !q?.acts?.[i]) return false; // values for every action are better than this
  if (globalThis.pokeyApart === "in") return false; // tests of the lists look at what the lists say, as in apart.js
  const kinds = q.acts.map((a) => kindOf(typeof a === "string" ? readAct(a) : a));
  const cards = q.hero?.cards ?? q.c;
  const row = (cards?.length === 2 && q.view?.chart?.[classOf(...cards)]) || null;
  const all = row || q.freq || q.fr || q.f?.map((x) => x / 100);
  if (!all) return false;
  let share = all.reduce((n, x, j) => n + (kinds[j] === kinds[i] ? x || 0 : 0), 0);
  const o = row ? null : openOf(q);
  // The row of a turned hand has the recommended play in the chart's place: what the chart does is in the record.
  if (o?.turned && kinds[i] === o.side) share = o.from ? (1 - o.share) * (o.side === "call" ? o.was : 1 - o.was) : o.bb ? share * (o.side === "call" ? o.was : 1 - o.was) : o.side === "raise" ? o.was : 1 - o.was;
  return share < NEVER;
}
export const tooClose = (q, i) => closeness(q, i)?.v === "close";
export const tiedBy = (q, i) => { const c = closeness(q, i); return !!c && !c.right && (c.rough ? "rough" : true); };
export const nearWord = (q, i) => { const c = closeness(q, i); return !c ? "" : c.right ? "the better play" : c.rough ? "not measured well enough to call wrong" : "too close to call wrong"; };
/** What a look back says of `n` such choices, after the mistakes. */
export const againstChart = (n) => (!n ? "" : ` ${n === 1 ? "One choice before the flop was" : `${n} choices before the flop were`} against the chart, but too close to call wrong.`);
/** The same where a grade is at hand: for a choice left ungraded for that reason, and one graded wrong before that was so. */
export const nearly = (g, q, i) => (g && (g.tied || (g.grade !== "unsure" && g.score < 100)) ? closeness(q, i) : null);
