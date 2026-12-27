// A whole range played by the player at one decision on a stored flop, and what it gives up against the solver. No page, no Claude.
//
//   lineup(d)                 the hands the player can hold there: how often each is dealt, what each action is worth and how it is graded
//   judge(l, paint)           what a painted range loses, hand by hand. `paint[combo]` is an action, or -1: left blank, which plays `l.rest`
//   findings(l, result)       the kinds of hands where most of it went, biggest first
//
// The score is value lost. How often the solver does something is never compared: grade() in model.js decides about every single hand, as in
// Practice, so a hand where two actions are worth the same is right either way, and one the solution cannot settle counts neither way.
import { sum } from "./util.js";
import { COMBOS, read } from "./cards.js";
import { counts, grade, isAggro, kindOf } from "./model.js";

/** What a hand has here, strongest first: [id, name on a button, its name after "too many"]. Every hand belongs to exactly one. */
export const KINDS = [
  ["big", "Straight, flush or full house", "very strong hands"], ["set", "Sets", "sets"], ["two", "Two pair or trips", "two pair and trips"], ["over", "Overpairs", "overpairs"], ["top", "Top pair, good kicker", "top pairs with a good kicker"],
  ["topweak", "Top pair, weak kicker", "top pairs with a weak kicker"], ["mid", "Middle pairs", "middle pairs"], ["low", "Low pairs", "low pairs"],
  ["flush", "Flush draws", "flush draws"], ["straight", "Open-ended draws", "open-ended draws"], ["gut", "Gutshots", "gutshots"],
  ["high", "Ace high and overcards", "bare high cards"], ["air", "Nothing", "hands with nothing"],
];
export const manyOf = (id) => KINDS.find(([k]) => k === id)[2];
const DRAW = { "flush draw": "flush", "straight draw": "straight", gutshot: "gut" };
/** The kind of a hand on a flop: its pair or better, else its best draw, else its high cards. */
export function kindOn(cards, board) {
  const r = read(cards, board);
  if (r.cat === "set") return "set";
  if (r.group >= 6) return "big";
  if (r.group === 5) return "two";
  if (r.cat === "overpair") return "over";
  if (r.cat === "top pair") return r.group === 4 ? "top" : "topweak";
  if (r.group === 3) return "mid";
  if (r.group === 2 && /pair/.test(r.cat)) return "low";
  const d = ["flush draw", "straight draw", "gutshot"].find((k) => r.draws.some((x) => x.k === k));
  return d ? DRAW[d] : r.group >= 1 ? "high" : "air";
}

/** How often each hand of the player to act is dealt: its weight times what is left of the other range once its two cards are gone. */
export function dealt(v) {
  const [mine, foe] = [v.reach[v.player], v.reach[1 - v.player]];
  const by = new Float64Array(52);
  let all = 0;
  foe.forEach((x, c) => x && ((all += x), (by[COMBOS[c][0]] += x), (by[COMBOS[c][1]] += x)));
  return Float64Array.from(mine, (w, c) => (w ? w * Math.max(0, all - by[COMBOS[c][0]] - by[COMBOS[c][1]] + foe[c]) : 0));
}

/** The same decision (drills.js) with another hand in it, for grade() and the reasons. */
export function withHand(d, c) {
  const q = d.view.at(c);
  const t = sum(q.freq) || 1;
  return { ...d, hero: { ...d.hero, cards: [...COMBOS[c]].reverse() }, freq: q.freq.map((x) => x / t), ev: q.ev, proxy: null, eq: undefined, meet: undefined, hard: undefined };
}

/**
 * {d, acts, pot, rest, hands: [{c, w, kind, freq, ev, marks: [per action {loss, wrong, open}]}]}: `w` adds up to 1.
 * `wrong`: graded as an error. `open`: the solution cannot tell, so it counts neither way. `rest` is what a hand left blank does: check, or fold.
 */
export function lineup(d) {
  const v = d.view;
  if (v?.source !== "library" || v.street !== 1) throw new Error("Only a stored flop can be used here.");
  const w = dealt(v);
  const hands = [];
  for (const [c, q] of v.hands) {
    if (!(w[c] > 0) || q.ev.some((x) => !Number.isFinite(x)) || COMBOS[c].some((x) => v.board.includes(x))) continue;
    const one = withHand(d, c);
    hands.push({ c, w: w[c], kind: kindOn(COMBOS[c], v.board), freq: one.freq, ev: q.ev, marks: v.acts.map((_, i) => {
      const g = grade(one, i);
      return { loss: g.score < 100 ? g.loss : 0, wrong: g.score < 100, open: !counts(g) };
    }) });
  }
  const all = sum(hands.map((x) => x.w));
  if (!all) throw new Error("The solver never gets here.");
  hands.forEach((x) => (x.w /= all));
  return { d, acts: v.acts, pot: v.pot, board: v.board, rest: v.acts.findIndex((a) => a.t === "x" || a.t === "f"), hands };
}

/** {lost (share of the pot, for each hand dealt), right, wrong, open (shares of the hands dealt), mix, hands: [{...hand, i, loss, wrong, open}]} */
export function judge(l, paint) {
  const out = { lost: 0, right: 0, wrong: 0, open: 0, mix: l.acts.map(() => 0), solver: l.acts.map(() => 0), hands: [] };
  for (const x of l.hands) {
    const i = paint[x.c] >= 0 ? paint[x.c] : l.rest;
    const m = x.marks[i];
    if (!m) throw new Error("There is no such action here.");
    out.lost += (x.w * m.loss) / l.pot;
    out[m.open ? "open" : m.wrong ? "wrong" : "right"] += x.w;
    out.mix[i] += x.w;
    x.freq.forEach((f, j) => (out.solver[j] += x.w * f));
    out.hands.push({ ...x, i, ...m });
  }
  return out;
}
/** What it would have lost to do one thing with every hand: the best of those, {i, lost}. A range that loses more has not beaten playing blind. */
export function blind(l) {
  return l.acts.map((_, i) => ({ i, lost: sum(l.hands.map((x) => x.w * x.marks[i].loss)) / l.pot })).reduce((a, b) => (b.lost < a.lost ? b : a));
}

/** Is there something to learn? Not where one action with every hand is as good as anything: at equilibrium that holds for many first bets. */
export const telling = (l) => blind(l).lost >= (l.d.toCall > 0 ? 0.001 : 0.0005);

/** Where the money goes: how good a range is, by the share of the pot it gives up for each hand. Lines drawn by what whole ranges painted by rules of thumb lose (test/range/sizes.mjs). */
const SAYS = [["ok", "That is how to play this range."], ["ok", "Good, with a few leaks."], ["warn", "Not good enough."], ["bad", "This range is wrong where it matters."], ["bad", "This range is badly wrong."]];
/** Where each of them ends. Before any bet most hands lose little whatever they do, so there the lines are drawn closer. */
const ENDS = { bet: [0.002, 0.006, 0.015, 0.035], none: [0.0002, 0.0006, 0.0015, 0.004] };
/** {n: 0 (as good as the solver) to 4, tone, say} */
export function levelOf(l, lost) {
  const at = ENDS[l.d.toCall > 0 ? "bet" : "none"].findIndex((x) => lost < x);
  const n = at < 0 ? 4 : at;
  return { n, tone: SAYS[n][0], say: SAYS[n][1] };
}

/** The best action of another kind, or of another size where only the size was wrong. */
const should = (x) => x.ev.reduce((m, e, j) => (e > x.ev[m] ? j : m), 0);
/** A finding has to be a real part of the loss, and to cost something by itself. */
const PART = 0.12;
const LEAST = 0.00005;
/**
 * The biggest errors by kind of hand: [{kind, from, to, size, lost, part, share, always, hands}].
 *   from, to    "fold", "check", "call" or "raise" (a bet counts as one), and "on" for a hand that should not have been folded; size: "bigger" or "smaller" where the kind was right
 *   lost        share of the pot given up there; part: of all that was lost
 *   share       of the hands of this kind that the player played that way, how many were errors; always: nearly all of them
 */
export function findings(l, r, most = 3) {
  const by = new Map();
  for (const x of r.hands) if (x.wrong) {
    const j = should(x);
    const from = kindOf(l.acts[x.i]);
    // A fold gives up whatever playing on is worth, by a call or a raise alike.
    const to = from === "fold" ? "on" : kindOf(l.acts[j]);
    const size = from === to ? (l.acts[j].to > l.acts[x.i].to ? "bigger" : "smaller") : "";
    const key = [x.kind, from, to, size].join();
    if (!by.has(key)) by.set(key, { kind: x.kind, from, to, size, lost: 0, w: 0, hands: [] });
    const f = by.get(key);
    f.lost += (x.w * x.loss) / l.pot;
    f.w += x.w;
    f.hands.push(x);
  }
  return [...by.values()].filter((f) => f.lost >= LEAST && f.lost >= PART * r.lost).sort((a, b) => b.lost - a.lost).slice(0, most).map((f) => {
    const did = sum(r.hands.filter((x) => x.kind === f.kind && kindOf(l.acts[x.i]) === f.from).map((x) => x.w));
    const share = f.w / did;
    return { ...f, part: f.lost / r.lost, share, always: share >= 0.8, hands: f.hands.sort((a, b) => b.w * b.loss - a.w * a.loss) };
  });
}

/** The decisions of one stored flop that a range can be painted for: [{steps, side, facing: null or the bet, size}]. After a bet the solver seldom makes there is none (`RARE`). */
export function spotsOf(e, rare) {
  const out = [];
  [[e.root, []], [e.reply, [0]]].forEach(([n, steps], p) => {
    if (!n) return;
    out.push({ steps, side: p, facing: null, mix: n.mix, acts: n.acts });
    if (p && !(e.root.mix[0] >= rare)) return void out.pop();
    n.acts.forEach((a, i) => isAggro(a) && n.mix[i] >= rare && (!p || e.root.mix[0] >= rare) && out.push({ steps: [...steps, i], side: 1 - p, facing: a, often: n.mix[i] }));
  });
  return out;
}
