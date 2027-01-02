// What a mistake costs, painted on the chart of a two-player pot after the flop: pick a play, and every hand shows what choosing it would give up. No page.
//   costGate(v, o)        "" where costs may be shown at all, else why not; o: {sure: is the pot one Practice may grade (trust.js), tree}
//   plays(v)              the plays that can be priced apart: [index]. Where sizes have no grade, all bets are one, under the size made most
//   costOf(d, i)          one hand, a decision as in Practice: {step: 0 nothing, 1 small, 2 clear, 3 big, loss, share, kind} or {step: null, why}
//   costs(v, o)           (combo, i) -> the same, worked out once; o as above and names
//   costCell(list)        [[weight, cost]] of one square -> {fill, pale, title}
//   costSay(v, i, at)     the whole range in words, and its shares
//   costHand(v, k, i, at) one hand: [{cards, cost, best}], `best`: the play it was priced against, never an all-in of many pots that is not settled (deepOnes in model.js). Suits that come out the same together
// The step is the grade Practice would give, never a rule of its own: where grade() has none, there is no colour. One thing is stricter here: a bet or raise that the whole range
// makes under RARELY of the time has no price either. How others answer a bet that nobody makes is hardly fixed by a solution (three-flops.mjs has the same line).
import { sum } from "./util.js";
import { CLASS, COMBOS, prettyAll } from "./cards.js";
import { AGREE_SAY, RARE_SAYS, TURN_SAYS, HINT_SAY, shutFlop, shutSay, counts, deepOnes, grade, isAggro, kindOf, mainOf, offLine, roughSizes, turnDoubt, agreeSay, isLate, laterOff } from "./model.js";
import { limitOf, postDecision } from "./study-say.js";

export const RARELY = 0.03;
/** A hand that has almost never come this far: Practice does not ask about it, and its values are the least exact. */
const SELDOM = 0.06;
/** [name, what it means]: the steps of the paint, the lightest first. */
export const STEPS = [["Nothing", "as good as the best play, as far as we can tell"], ["Small", "a slip"], ["Clear", "a real mistake"], ["Big", "the kind that loses money fast"]];
const STEP = { best: 0, good: 0, inaccuracy: 1, mistake: 2, blunder: 3 };
export const NOT_SURE = "Not sure";

export function costGate(v, { sure, tree } = {}) {
  if (tree?.lock || tree?.lean || v.unpriced) return "One side's play was set by hand here, so what a mistake costs cannot be told.";
  if (shutFlop(v)) return shutSay(v);
  if (laterOff(v)) return !isLate(v) && turnDoubt({ street: v.street, view: v }) ? TURN_SAYS : agreeSay(v);
  if (!sure || limitOf(v, tree)) return "We are not sure enough of this pot to say what a mistake costs in it.";
  if (v.hint) return HINT_SAY;
  if (v.rare === undefined || offLine({ street: v.street, view: v })) return RARE_SAYS;
  return turnDoubt({ street: v.street, view: v }) ? TURN_SAYS : "";
}
/** Without a size of their own to be graded, all bets are one play. */
const alike = (d, i) => d.acts.map((_, j) => j).filter((j) => (roughSizes(d) ? kindOf(d.acts[j]) === kindOf(d.acts[i]) : j === i));
export function plays(v) {
  const d = { street: v.street, view: v, acts: v.acts };
  return v.acts.map((_, i) => i).filter((i) => alike(d, i).every((j) => v.mix[j] < v.mix[i] || (v.mix[j] === v.mix[i] && j >= i)));
}
export function costOf(d, i) {
  const no = (why) => ({ step: null, why });
  if (isAggro(d.acts[i]) && !(sum(alike(d, i).map((j) => d.view.mix[j])) >= RARELY)) return no("The solver hardly ever makes this play here with any hand, so what it would cost is not known.");
  const g = grade(d, i);
  if (!counts(g)) return no(g.anySize || g.under ? "Which size is best here cannot be told well enough." : g.deep ? "An all-in of more than two and a half pots is not settled." : g.split || g.ranges === true ? AGREE_SAY
    : "The gap is too small for our solution to tell.");
  const step = STEP[g.grade];
  if (step === undefined || (step && !(g.loss > 0))) return no("What it costs is not known.");
  return { step, loss: g.loss, share: g.share, kind: isAggro(d.acts[i]) && roughSizes(d) };
}
export function costs(v, o) {
  const shut = costGate(v, o), seen = new Map(), top = Math.max(...v.reach[v.player]);
  return (c, i) => {
    if (shut) return { step: null, why: shut };
    const id = c * 16 + i;
    if (!seen.has(id)) seen.set(id, !v.at(c) ? { step: null, why: "This hand was not solved here." } : v.reach[v.player][c] <= top * SELDOM ? { step: null, why: "This hand almost never gets here, so its price is not reliable." }
      : costOf(postDecision({ v, names: o.names, tree: o.tree, steps: [] }, c), i));
    return seen.get(id);
  };
}

/** Shares by step, the last for the hands without one. */
function shares(list) {
  const n = [0, 0, 0, 0, 0];
  for (const [w, x] of list) n[x.step ?? 4] += w;
  const all = sum(n);
  return all ? n.map((x) => x / all) : n;
}
const said = (x) => (x < 0.01 ? "under 1%" : `${Math.round(x * 100)}%`);
export function costCell(list) {
  const n = shares(list), order = [3, 2, 1, 0, 4].filter((s) => n[s] > 0.004);
  let at = 0;
  // The dearest part stands on the left. What has no price is see-through, and the hatching lies under everything.
  const stops = order.map((s) => `${s === 4 ? "transparent" : `var(--cost-${s})`} ${at.toFixed(1)}% ${(at += n[s] * 100).toFixed(1)}%`);
  const word = (s) => (s === 4 ? "not sure" : `costs ${STEPS[s][0].toLowerCase()}`);
  return { fill: `linear-gradient(90deg, ${stops.join(",")}), var(--cost-none)`, pale: n[1] + n[2] + n[3] < 0.5, title: order.length === 1 ? word(order[0]) : order.map((s) => `${word(s)} ${said(n[s])}`).join(", ") };
}

const DOING = { fold: "Folding", check: "Checking", call: "Calling" };
/** The play as the start of a sentence. Where sizes have no grade it names none. */
export const doing = (v, i, label) => DOING[kindOf(v.acts[i])] || (roughSizes({ street: v.street, view: v }) ? (v.acts[i].t === "b" ? "Betting" : "Raising") : label);
/** The range as a whole: {n: shares by step, text}. `label`: the play in words, for a bet or raise. */
export function costSay(v, i, at, label) {
  const reach = v.reach[v.player], list = [];
  for (const c of v.hands.keys()) if (reach[c] > 0) list.push([reach[c], at(c, i)]);
  const n = shares(list), what = doing(v, i, label);
  if (n[4] > 0.995) return { n, text: list[0]?.[1].why && list.every(([, x]) => x.why === list[0][1].why) ? list[0][1].why : `What ${what.toLowerCase()} costs cannot be told here for any hand.` };
  const wrong = n[1] + n[2] + n[3], known = 1 - n[4];
  const verdict = wrong < 0.05 * known ? (n[4] < 0.05 ? "is hardly ever a mistake here" : `costs nothing with ${said(n[0])} of the hands${wrong >= 0.004 ? ` and is a mistake with ${said(wrong)}` : ""}`) : n[0] < 0.05 * known ? "is a mistake with nearly every hand we can price" : `is a mistake with ${said(wrong)} of the hands${n[3] >= 0.01 ? `, a big one with ${said(n[3])}` : ""}`;
  return { n, text: `${what} ${verdict}.${n[4] >= 0.01 ? ` With ${said(n[4])} we are not sure, so nothing is said there.` : ""}` };
}
/** What a mistake is held against: the best play there, without the all-ins that grade() sets aside too. */
export function betterThan(v, c) {
  const ev = v.at(c).ev, seat = { bet: v.bets[v.player] };
  const deep = deepOnes({ street: v.street, acts: v.acts, ev, pot: v.pot, toCall: v.toCall, seats: [seat, { bet: v.bets[1 - v.player] }] });
  return v.acts.map((_, j) => j).filter((j) => !deep.includes(j)).reduce((a, b) => (ev[b] > ev[a] ? b : a));
}
export function costHand(v, k, i, at) {
  const reach = v.reach[v.player], by = new Map();
  for (const c of v.hands.keys()) {
    if (CLASS[c] !== k || !(reach[c] > 0)) continue;
    const x = at(c, i), q = v.at(c), best = betterThan(v, c), top = mainOf({ acts: v.acts, freq: q.freq });
    const id = x.step === null ? x.why : `${x.step}|${x.step ? best : top}`;
    const e = by.get(id) || { cards: [], cost: x, best: x.step ? best : top, w: 0, loss: 0, share: 0 };
    e.cards.push(prettyAll([...COMBOS[c]].reverse()));
    e.w += reach[c];
    if (x.step) (e.loss += reach[c] * x.loss), (e.share += reach[c] * x.share);
    by.set(id, e);
  }
  return [...by.values()].map((e) => ({ ...e, loss: e.loss / e.w, share: e.share / e.w })).sort((a, b) => (b.cost.step ?? -1) - (a.cost.step ?? -1));
}
