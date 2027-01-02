// Which question before the flop comes next, where TSolver's charts are the standard (trust.js). Pure: no page, no chart, no grade. It is given every question there is, with its marks (pre-sheet.js), so nothing without a grade can come.
//
//   sorted(pages)           -> every question, with what it is good for (KINDS)
//   nextPre(pages, opt)     -> {page, k, kind, ago: which of those that could have come were had before}, or null where there is nothing to ask; {through: true} where none may come twice and one simple habit would get most of what is left right
//
// Dealt as cards fall nearly every hand is a plain fold, and whoever goes by looks is right 83 to 99% of the time first in (bot/eval/TSOLVER-STANDARD.md). So a question is looked for, in this order:
// its kind, by level; then the hand, by how many such questions wait in its spot, so that a seat with four of them does not ask the same four all day, by its answer, so that no play is right most of the time,
// and by what ways to play by the cards alone (PRE_HABITS) got right lately: one that gets through meets the hands it gets wrong.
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
const somewhat = (k) => { const [a, b] = COMBOS[classCombos(k)[0]]; const [x, y] = [rank(a), rank(b)].sort((p, q) => q - p); return x === y || suit(a) === suit(b) || (x - y <= 2 && y >= 3) || x >= 11 || (x >= 8 && y >= 5); }; // a bad king too: some play every king
/** The hands up to `far` steps away on the chart, in one row or column. */
const beside = (k, far = 1) => Array.from({ length: far }, (_, i) => i + 1).flatMap((i) => [k % 13 >= i && k - i, k % 13 < 13 - i && k + i, k >= 13 * i && k - 13 * i, k < 169 - 13 * i && k + 13 * i]).filter((x) => x !== false);
const stays = (l) => l.best !== "fold";

/** Ways to play by the two cards alone, the same from every seat: which hands somebody likes, and what they do with those. First in there is no call. */
const LIKES = {
  "any two": () => true,
  "a pair or suited": (h) => h.pair || h.suited,
  "a pair or an ace": (h) => h.pair || h.x === 12,
  "two high cards, a pair or an ace": (h) => h.pair || h.x === 12 || h.y >= 8,
  "any nice hand": (h) => h.pair || h.suited || (h.x - h.y <= 2 && h.y >= 3) || h.x === 12 || (h.x >= 8 && h.y >= 5),
  "a king or better": (h) => h.pair || h.x >= 11,
  "what looks good": (h) => h.pair || (h.x === 12 && (h.suited || h.y >= 7)) || (h.suited ? h.y >= 8 || (h.x - h.y === 1 && h.y >= 3) : h.y >= 8 && h.x >= 10),
  "strong hands": (h) => (h.pair ? h.x >= 5 : h.x === 12 ? h.y >= (h.suited ? 8 : 9) : h.x === 11 && h.y === 10),
};
const best = (h) => (h.pair ? h.x >= 8 : h.x === 12 && h.y >= 10);
const seen = (c) => { const [x, y] = c.map(rank).sort((a, b) => b - a); return { x, y, pair: x === y, suited: suit(c[0]) === suit(c[1]) }; };
const UPS = { first: [["raises", () => "raise"]], facing: [["calls", () => "call"], ["calls, and raises the best,", (h) => (best(h) ? "raise" : "call")], ["raises", () => "raise"]] };
const habitsOf = (ups) => [{ id: "always folds", play: () => "fold" }, ...ups.flatMap(([how, up]) => Object.entries(LIKES).map(([id, f]) => ({ id: `${how} ${id}`, play: (c) => ((h) => (f(h) ? up(h) : "fold"))(seen(c)) })))];
/** And those who do not look at their cards at all but at the seat (who opens, or whose raise it is): from the button, or the last two seats, they go on, else they fold. */
const bySeat = (up) => [["BTN"], ["BTN", "CO"]].map((late) => ({ id: `${up}s by the seat: ${late.join(" and ")}`, play: (_, seat) => (late.includes(seat) ? up : "fold") }));
const HABITS = { first: [...habitsOf(UPS.first), ...bySeat("raise")], facing: [...habitsOf(UPS.facing), ...bySeat("call")] };
/** `marks`: the plays on offer. Each of them: {id, play(cards, seat)}. */
export const PRE_HABITS = (marks) => HABITS["call" in marks ? "facing" : "first"];
/** For each of them whether it is right with this hand: true, false, or null without a grade. (Last in `by` stands whether the hand is an easy one, which is held back like a habit.) */
const rightBy = (k, marks, seat) => ((c) => PRE_HABITS(marks).map((h) => marks[h.play(c, seat)] ?? null))(COMBOS[classCombos(k)[0]]);
/** How often one of them may be right at the most, by level; over how many questions that is looked at; and how hard one that is right more often is pushed back. */
const MOST = { 1: 0.66, 2: 0.53, 3: 0.5, hard: 0.5 };
/** And how many may be hands that no simple player gets wrong. Without this limit plain folds would make up for everything. */
const CALMEST = { 1: 0.45, 2: 0.3, 3: 0.25, hard: 0.25 };
const LATELY = 60;
const PUSH = 7;

const held = (by, push) => by.reduce((a, r, h) => a + (r ? push[h] : 0), 0);
/** `push`: how much less what each habit gets right has to come, so that none of them is right more often than `most` says for it over these questions (`w`: how often each comes otherwise). Hands that the same habits get right count as one. `over`: by how much one still is. */
function evened(l, w, most) {
  const kinds = new Map();
  l.forEach((q, i) => { const key = q.by.join(); const x = kinds.get(key) || kinds.set(key, { by: q.by, w: 0 }).get(key); x.w += w[i]; });
  const t = [...kinds.values()];
  const push = l[0].by.map(() => 0);
  let over = 0;
  for (let go = 0; go < STEPS; go++) {
    const now = t.map((x) => x.w * Math.exp(-held(x.by, push)));
    over = 0;
    push.forEach((x, h) => {
      let [yes, n] = [0, 0];
      t.forEach((y, i) => y.by[h] !== null && ((n += now[i]), y.by[h] && (yes += now[i])));
      const much = (n ? yes / n : 0) - most[h];
      over = Math.max(over, much);
      push[h] = Math.min(FAR, Math.max(0, x + 0.8 * much));
    });
    if (over < 0.005) break;
  }
  return { push, over };
}
const STEPS = 200;
/** No habit is pushed back further than this, or a few hands that fool one would come all the time. */
const FAR = 4;
/** Against a raise Hard is over where a habit was right more often than this in its last so many questions, and the hands that are left cannot mend it. First in there are so few hard hands that all of them come. */
const THROUGH = 0.66;
const RUN = 60;

/**
 * How tempting a fold is: how many of these ways to choose hands would play it, where folding is the only right answer and playing it costs something. 0 for all others. On Hard such folds stand beside the hard hands to play,
 * of which nearly all are raises or calls: an ace with a small card in the big blind, a weak king or any two of a suit first in.
 * "No small slips on Hard" has this one exception: first in, a fold that the chart never opens (A4o or K9o UTG). Opening it costs little each time, but it is what people get wrong there, and without these whoever raises every king got
 * two in three of the questions right (bot/eval/CHOOSING.md). It stays a small slip and is never called a mistake.
 */
const TEMPTED = Object.entries(LIKES).filter(([id]) => id !== "any two").map(([, f]) => f);
const temptOf = (k, l, first) => (l.best !== "fold" || (l.slip && !(first && l.never)) || Object.entries(l.marks).some(([kind, v]) => kind !== "fold" && v !== false) ? 0 : ((h) => TEMPTED.filter((f) => f(h)).length)(seen(COMBOS[classCombos(k)[0]])));
/** How much more one that more people like comes. */
const LURE = [CALM, 0.4, 0.7, 1];
/** The folds of the exception above are the ones that people do open, so they come this much sooner. */
const MISTAKEN = 3;
/** And on Hard a hand that came before with the same answer, from another seat or against another raise, for each time it did. */
const SAME = 0.25;
/** And on Hard one that is neither: first in hardly ever, or the 27 hard ones would be spread so thin that the other raises let a habit through. */
const BESIDE = { first: 0.02, facing: 0.2 };

const known = new WeakMap(); // the pages stay the same for as long as the charts do
const sortedOf = (page) => page.hands.flatMap((l, k) => {
  if (!l?.clear) return [];
  const near = somewhat(k) && beside(k, stays(l) ? 1 : 2).some((x) => page.hands[x]?.clear && stays(page.hands[x]) !== stays(l));
  const kind = !l.plain ? "trap" : !l.trivial || near ? "edge" : "plain";
  const [by, tempt] = [rightBy(k, l.marks, page.seat), temptOf(k, l, !page.to)];
  const q = { page, k, l, by: [...by, !!l.trivial], kind, tempt };
  return [Object.assign(q, { onHard: { ...q, by: [...by, !!l.trivial && !tempt], kind: tempt ? "fold" : kind } })];
});
export const sorted = (pages) => pages.flatMap((p) => known.get(p) || (known.set(p, sortedOf(p)), known.get(p)));

/**
 * opt: {level 1 to 3, hard: the setting Hard, once: none comes twice (then null once all have come), tend: the play this player makes too often, past: names of the questions that came, the latest last, name(page, k), pos: {seat: how much more of it}, like(page, k): any other weight, rnd}.
 */
export function nextPre(given, { level = 2, hard = false, once = false, tend, past = [], name = (p, k) => `${p.key}:${k}`, pos = {}, like = () => 1, rnd = Math.random } = {}) {
  // Hard leaves out what costs next to nothing (but for the one exception at `temptOf`), and what fools nobody but for folds: nearly every hard hand is one to play, and without those folds always going on would be right.
  const all = hard ? sorted(given).filter((q) => (!q.l.slip || q.tempt) && (!q.l.trivial || q.l.best === "fold")).map((q) => q.onHard) : sorted(given);
  const pages = given;
  if (!all.length) return null;
  const ago = new Map(past.map((s, i) => [s, past.length - 1 - i])); // the last time counts
  const first = pages.every((p) => !p.to);
  const even = EVEN[first ? "first" : "facing"];
  const mix = MIX[hard ? "hard" : Math.min(3, Math.max(1, Math.round(level)))];
  const rest = REST[first ? "first" : "facing"];
  // All that has rested. Where a kind is used up, it is another kind's turn: nothing comes sooner for that, unless every question has been asked.
  const since = (q) => ago.get(name(q.page, q.k)) ?? Infinity;
  let free = all.filter((q) => since(q) >= (once ? Infinity : rest[q.kind] ?? rest.edge) && like(q.page, q.k) > 0);
  if (once && !free.some((q) => q.kind === "trap")) return null; // the look-alikes alone would all be folds
  if (!free.length) free = [...all].sort((a, b) => since(b) - since(a)).slice(0, Math.ceil(all.length / 2));
  const have = KINDS.map((k) => free.filter((q) => q.kind === k).length);
  // What is no trap may be a plain hand too: an edge has few hands with some of the answers.
  const share = (q) => { const i = KINDS.indexOf(q.kind); return mix.some((w, j) => w && have[j]) ? mix[i] || (i === 2 && somewhat(q.k) ? CALM * mix[1] : 0) : 1; };
  const l = free.filter((q) => (hard && q.tempt) || share(q) > 0);
  // The spot: by how many questions worth asking it has in all, not only of those left.
  const slip = (q) => (q.l.slip && !hard ? SLIP : 1);
  const tally = (list, f, w) => list.reduce((m, x, i) => m.set(f(x), (m.get(f(x)) || 0) + (w ? w(x, i) : 1)), new Map());
  const rested = tally(l, (q) => q.page, slip);
  const worth = tally(all.filter((q) => q.kind === "trap"), (q) => q.page, slip);
  const top = Math.max(1, ...worth.values());
  const ofPage = (p) => Math.min(Math.max(worth.get(p) || 0, top / WIDEST), 4 * rested.get(p)) * (pos[p.seat] ?? 1);
  // The answer: what the traps lean to (nearly all are hands to play), the others make up for.
  const traps = all.filter((q) => q.kind === "trap");
  const lean = (b) => (traps.length ? traps.filter((q) => q.l.best === b).length / traps.length : 0);
  const want = (q) => (q.kind === "trap" && mix[0] ? Math.max(even[q.l.best] ?? 0.2, lean(q.l.best)) : Math.max(0.08, ((even[q.l.best] ?? 0.2) - mix[0] * lean(q.l.best)) / (1 - mix[0]))) * (q.l.best === tend ? 0.6 : 1);
  // All at once: a kind, a spot and an answer have their share however many hands stand behind them.
  // The same two cards against another raise, with the same answer as before: whoever remembers them need not look at who raised.
  const names = new Map(all.map((q) => [name(q.page, q.k), q]));
  const had = tally(past.map((s) => names.get(s)).filter(Boolean), (q) => `${q.k}:${stays(q.l)}`);
  // On Hard the hard hands to play and the tempting folds come before the others, and as often as each other.
  const own = l.map((q) => like(q.page, q.k) * slip(q) * (hard ? SAME ** (had.get(`${q.k}:${stays(q.l)}`) || 0) : 1) * (!hard ? (q.l.trivial ? CALM : 1) : q.tempt ? LURE[Math.min(3, q.tempt)] * (q.l.slip ? MISTAKEN : 1) : q.l.trivial ? CALM : q.kind === "trap" ? 1 : BESIDE[first ? "first" : "facing"]));
  const [inKind, inPage, inBest] = [(q) => q.kind, (q) => q.page, (q) => q.l.best].map((f) => tally(l, f, (_, i) => own[i]));
  const w = l.map((q, i) => (hard ? (own[i] * ofPage(q.page) * (even[q.l.best] ?? 0.2) * (q.l.best === tend ? 0.6 : 1)) / (inPage.get(q.page) * inBest.get(q.l.best)) : (own[i] * share(q) * ofPage(q.page) * want(q)) / (inKind.get(q.kind) * inPage.get(q.page) * inBest.get(q.l.best))));
  // And those that fool the ways to play by the cards alone come before the others: by what there is to ask now, and by what each got right lately.
  const lv = hard ? "hard" : Math.min(3, Math.max(1, Math.round(level)));
  const most = l[0].by.map((_, h) => (h === l[0].by.length - 1 ? CALMEST : MOST)[lv]);
  const came = past.map((s) => names.get(s)).filter(Boolean).slice(-LATELY);
  const { push, over } = evened(l, w, most);
  if (once && !first && came.length >= RUN && over > 0.03 && PRE_HABITS(l[0].l.marks).some((_, h) => { const m = came.slice(-RUN).map((q) => q.by[h]).filter((r) => r !== null); return m.length > RUN / 2 && m.filter(Boolean).length / m.length > THROUGH; })) return { through: true };
  // Four more at the most it may be count with them, so that the first few do not say too much.
  push.forEach((_, h) => { const m = came.map((q) => q.by[h]).filter((r) => r !== null); push[h] += PUSH * Math.max(0, (m.filter(Boolean).length + 4 * most[h]) / (m.length + 4) - most[h] + 0.02); });
  const q = drawn(l, l.map((x, i) => w[i] * Math.exp(-held(x.by, push))), rnd);
  return q && { page: q.page, k: q.k, kind: q.kind, ago: l.map((x) => name(x.page, x.k)).filter((s) => ago.has(s)) };
}
