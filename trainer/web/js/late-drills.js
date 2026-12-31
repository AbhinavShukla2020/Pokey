// Turn and river drills by the decision they are about: call or fold, bluff, bet again or give up, value bet thinly. Pure, no page.
// They deal only turns and rivers after stored flops of the sure pots (trust.js), like every drill there, and of those only hands whose answer is certain:
// today's rules (grade() in model.js) call the play right and another kind of play wrong. No limit of a grade is touched here.
//
//   LATE_DRILLS                          [{id, name, weight, street, blurb, plan, picks, even}], made into drills by drills.js; `onHard(l)`: which of the hands solved ahead are dealt on Hard
//   picks(v, list, looks, raiser)        which hands of one decision a drill is about: [true or false]. `list`: [[combo, {freq, ev}]], `looks`: lookOf() of each
//   beaten(v, combos)                    river: the share of what the other player holds that each hand beats, ties half
import { COMBOS, read } from "./cards.js";
import { strength } from "./dealer.js";

export function beaten(v, combos) {
  const foe = [];
  let all = 0;
  v.reach[1 - v.player].forEach((w, c) => {
    if (!(w > 0) || COMBOS[c].some((x) => v.board.includes(x))) return;
    foe.push([strength([...COMBOS[c], ...v.board]), w]);
    all += w;
  });
  foe.sort((a, b) => a[0] - b[0]);
  const under = new Map();
  let run = 0;
  const at = (s) => {
    if (under.has(s)) return under.get(s);
    let [lo, hi] = [0, foe.length];
    while (lo < hi) ((m) => (foe[m][0] < s ? (lo = m + 1) : (hi = m)))((lo + hi) >> 1);
    let same = 0;
    for (let i = lo; i < foe.length && foe[i][0] === s; i++) same += foe[i][1];
    const x = all ? (sums[lo] + same / 2) / all : 0;
    under.set(s, x);
    return x;
  };
  const sums = [0, ...foe.map(([, w]) => (run += w))];
  return combos.map((c) => at(strength([...COMBOS[c], ...v.board])));
}

/** One of these is the answer, and the other one is graded wrong: a hand where only a raise is wrong asks nothing about calling or folding. */
const kinds = (...k) => (l) => l.clear && k.includes(l.best) && k.every((x) => x === l.best || l.marks[x] === false);
/** Hands of the river by how much they beat, from `lo` to `hi`. */
const between = (lo, hi, ok) => (v, list, looks) => ((b) => list.map((_, i) => b[i] >= lo && b[i] <= hi && ok(looks[i])))(beaten(v, list.map(([c]) => c)));
const own = { own: { check: 0.5, raise: 0.5 }, facing: { fold: 0.5, call: 0.5 } };

/** Medium hands. */
const THIN = between(0.5, 0.88, kinds("check", "raise"));
/** River: of the hands solved ahead, nearly all that act first are checks (19 of 21) and most that act last are bets, so whoever knew only that was right on 71%. On Hard just some of those
 * checks are dealt, each on another flop: then it is 64%. The others stay in every other drill and at the other levels. */
const CHECKS = 6;
export function fewerChecks(l) {
  const flops = new Set();
  return l.filter((x) => x.p || x.best !== "check" || (flops.size < CHECKS && !flops.has(x.f) && flops.add(x.f)));
}
export const LATE_DRILLS = [
  { id: "river-catch", name: "River: call or fold", weight: 1.1, street: 3, blurb: "They bet, and your hand beats only some of what they hold. Which worse hands would bet like this? These rivers are picked because habits fail: at the table, top pair is a call more often than here.",
    plan: { street: [3], facing: "bet" }, even: own,
    // Never the hands that want to raise, nor those that beat nothing or most of what is bet: there is nothing to ask there.
    picks: between(0.05, 0.7, kinds("fold", "call")) },
  { id: "river-bluff", name: "River: which hands to bluff", weight: 1, street: 3, blurb: "Your hand will seldom win when the cards are shown. Bluff with it, or give up?",
    plan: { street: [3], facing: "check" }, even: own, picks: between(0, 0.4, kinds("check", "raise")) },
  { id: "turn-again", name: "Turn: bet again or give up", weight: 1.1, street: 2, blurb: "Your flop bet got called and you hold less than top pair. Fire again, or stop here?",
    plan: { street: [2], facing: "check", barrel: true }, even: own, picks: (v, list, looks) => list.map(([c], i) => kinds("check", "raise")(looks[i]) && ((r) => r.group < 4 && r.cat !== "top pair")(read(COMBOS[c], v.board))) },
  // `packed`: only hands solved ahead, never looked for here, and no such drill where the list has none. A missed thin bet seldom costs the 12% that a river needs (RIVER_WRONG): a search dealt 3 of 8.
  { id: "river-thin", name: "River: bet a medium hand for value", weight: 0.9, street: 3, blurb: "You are probably ahead, but not by much. Will enough worse hands pay a bet?",
    plan: { street: [3], facing: "check" }, even: own, picks: THIN, packed: true, onHard: fewerChecks },
  // Only hands solved ahead, whose best size is in the list (late-pack.mjs): that is how small, middle and big ones come equally often. `sizes`: the bet is given, the size is the question.
  { id: "how-much", name: "How much to bet", weight: 1, street: 2, blurb: "You bet this hand on the turn. Which size? Only hands where one size is clearly best.",
    plan: { street: [2], facing: "check" }, sizes: true, packed: true },
];
