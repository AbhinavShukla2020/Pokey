// Which question before the flop comes next, where TSolver's charts are the standard (trust.js). Pure: no page, no chart, no grade. It is given every question there is, with its marks (pre-sheet.js), so nothing without a grade can come.
//
//   sorted(pages)           -> every question, with what it is good for (KINDS)
//   nextPre(pages, opt)     -> {page, k, kind}, or null where there is nothing to ask
//
// Dealt as cards fall nearly every hand is a plain fold, and whoever goes by looks is right 83 to 99% of the time first in (bot/eval/TSOLVER-STANDARD.md). So a question is looked for, in this order:
// its kind, by level; the spot, by how many such questions wait there, so that a seat with four of them does not ask the same four all day; the answer, so that no play is right most of the time; then the hand.
import { COMBOS, classCombos, rank, suit } from "./cards.js";

/** trap: playing by looks is wrong. edge: some simple player is wrong, or a hand next to it on the chart (two steps for a fold, of which there are few worth asking) is played the other way. plain: all others. */
export const KINDS = ["trap", "edge", "plain"];
/** How much of each, by level. */
const MIX = { 1: [0.2, 0.5, 0.3], 2: [0.48, 0.48, 0.04], 3: [0.56, 0.44, 0], hard: [0.52, 0.48, 0] };
/** After how many other questions one may come again. Those that teach the most come back first; first in there are few of them, and sooner they would be learned by heart. */
const REST = { first: { trap: 100, edge: 110, plain: 200 }, facing: { trap: 60, edge: 80, plain: 200 } };
/** A hand whose wrong play is only a small slip (`slip` in lookOf) fools players as well, but missing it costs next to nothing: it comes this much less often. */
const SLIP = 0.3;
/** And at an edge, one that no simple player gets wrong. */
const CALM = 0.1;
/** How often each play should be the answer: first in, and facing a raise. */
const EVEN = { first: { fold: 0.52, raise: 0.48 }, facing: { fold: 0.48, call: 0.32, raise: 0.2 } };
/** No spot is left out, however few such questions it has, and none is asked more than this many times as often as another. */
const WIDEST = 6;

const sum = (l) => l.reduce((a, b) => a + b, 0);
const drawn = (l, w, rnd) => { let x = rnd() * sum(w); return l[w.findIndex((y) => (x -= y) < 0)] ?? l[w.findLastIndex((y) => y > 0)]; };
/** Is there something about a hand that could make anybody play it? 72 offsuit beside 82 is at an edge as well, and no question. */
const somewhat = (k) => { const [a, b] = COMBOS[classCombos(k)[0]]; const [x, y] = [rank(a), rank(b)].sort((p, q) => q - p); return x === y || suit(a) === suit(b) || (x - y <= 2 && y >= 3) || x === 12 || (x >= 8 && y >= 5); };
/** The hands up to `far` steps away on the chart, in one row or column. */
const beside = (k, far = 1) => Array.from({ length: far }, (_, i) => i + 1).flatMap((i) => [k % 13 >= i && k - i, k % 13 < 13 - i && k + i, k >= 13 * i && k - 13 * i, k < 169 - 13 * i && k + 13 * i]).filter((x) => x !== false);
const stays = (l) => l.best !== "fold";

const known = new WeakMap(); // the pages stay the same for as long as the charts do
const sortedOf = (page) => page.hands.flatMap((l, k) => {
  if (!l?.clear) return [];
  const near = somewhat(k) && beside(k, stays(l) ? 1 : 2).some((x) => page.hands[x]?.clear && stays(page.hands[x]) !== stays(l));
  return [{ page, k, l, kind: !l.plain ? "trap" : !l.trivial || near ? "edge" : "plain" }];
});
export const sorted = (pages) => pages.flatMap((p) => known.get(p) || (known.set(p, sortedOf(p)), known.get(p)));

/**
 * opt: {level 1 to 3, hard: the setting Hard, once: none comes twice (then null once all have come), tend: the play this player makes too often, past: names of the questions that came, the latest last, name(page, k), pos: {seat: how much more of it}, like(page, k): any other weight, rnd}.
 */
export function nextPre(given, { level = 2, hard = false, once = false, tend, past = [], name = (p, k) => `${p.key}:${k}`, pos = {}, like = () => 1, rnd = Math.random } = {}) {
  // Hard leaves out what costs next to nothing, and what fools nobody but for folds: nearly every hard hand is one to play, and without those folds always going on would be right.
  // And it asks nothing from a seat that has no hard hand.
  let all = sorted(given).filter((q) => !hard || (!q.l.slip && (!q.l.trivial || q.l.best === "fold")));
  const pages = hard ? given.filter((p) => all.some((q) => q.page === p && q.kind === "trap")) : given;
  all = all.filter((q) => pages.includes(q.page));
  if (!all.length) return null;
  const ago = new Map(past.map((s, i) => [s, past.length - 1 - i])); // the last time counts
  const first = pages.every((p) => !p.to);
  const even = EVEN[first ? "first" : "facing"];
  const mix = MIX[hard ? "hard" : Math.min(3, Math.max(1, Math.round(level)))];
  const rest = REST[first ? "first" : "facing"];
  // All that has rested. Where a kind is used up, it is another kind's turn: nothing comes sooner for that, unless every question has been asked.
  const since = (q) => ago.get(name(q.page, q.k)) ?? Infinity;
  let free = all.filter((q) => since(q) >= (once ? Infinity : rest[q.kind]) && like(q.page, q.k) > 0);
  if (once && !free.some((q) => q.kind === "trap")) return null; // the look-alikes alone would all be folds
  if (!free.length) free = [...all].sort((a, b) => since(b) - since(a)).slice(0, Math.ceil(all.length / 2));
  const of = (kind) => free.filter((q) => q.kind === kind);
  const have = KINDS.map((k) => of(k).length);
  const weight = mix.map((w, i) => (have[i] ? w : 0));
  const kind = sum(weight) ? drawn(KINDS, weight, rnd) : KINDS[have.findIndex((x) => x > 0)];
  let l = of(kind);
  // The spot: by how many questions worth asking it has in all, not only of those left.
  const spots = [...new Set(l.map((q) => q.page))];
  const rested = (p) => sum(l.filter((q) => q.page === p).map((q) => (q.l.slip ? SLIP : 1)));
  const worth = new Map(pages.map((p) => [p, sum(all.filter((q) => q.page === p && q.kind === "trap").map((q) => (q.l.slip ? SLIP : 1)))]));
  const top = Math.max(1, ...worth.values());
  const page = drawn(spots, spots.map((p) => Math.min(Math.max(worth.get(p), top / WIDEST), 4 * rested(p)) * (pos[p.seat] ?? 1)), rnd);
  // What is no trap may be a plain hand too, where its kind has none left with the answer that is due.
  l = l.filter((q) => q.page === page).concat(kind === "edge" ? free.filter((q) => q.kind === "plain" && q.page === page && somewhat(q.k)) : []);
  // The answer: what the traps lean to (nearly all are hands to play), the others make up for.
  const answers = [...new Set(l.map((q) => q.l.best))];
  const traps = all.filter((q) => q.kind === "trap" && q.page === page);
  const lean = (b) => (traps.length ? traps.filter((q) => q.l.best === b).length / traps.length : 0);
  const want = (b) => (kind === "trap" && mix[0] ? Math.max(even[b] ?? 0.2, lean(b)) : Math.max(0.08, ((even[b] ?? 0.2) - mix[0] * (traps.length ? lean(b) : 0)) / (1 - mix[0])));
  const best = drawn(answers, answers.map((b) => want(b) * (b === tend ? 0.6 : 1)), rnd);
  l = l.filter((q) => q.l.best === best);
  if (l.some((q) => q.kind === kind)) l = l.filter((q) => q.kind === kind);
  const q = drawn(l, l.map((x) => like(x.page, x.k) * (x.l.slip ? SLIP : 1) * (x.l.trivial ? CALM : 1)), rnd);
  return q && { page: q.page, k: q.k, kind: q.kind };
}
