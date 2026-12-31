// The whole of a hand the player really played, in one paragraph: where it was won or lost by a decision, which one mattered most and why, and the rule for the
// next time. The words are those of a hand played on in Practice (lessonOf in hand-line.js). Here is only what counts as judged in such a hand.
//
//   ownStory(hand, spots, pre)    the decisions for lessonOf: `spots` of a HandSolve, `pre` what judge() of own-hands.js says about those before the flop
//   ownLesson(hand, spots, opt)   {id, head, text, rule, low, cost} or null; opt: {pre, won}. Null too while a decision still waits for its answer
//   reasoned(spots)               works out the reasons that are missing, where the whole solution is there (async)
//
// A flop that no stored flop answers has no verdict, also after this device has solved it (own-flop.js), and an estimate has none either. Such a decision is
// named as not judged, and that is all that is said about it.
import { entry, lessonOf, lowGame } from "./hand-line.js";
import { classOf } from "./cards.js";
import { counts, kindOf } from "./model.js";
import { unsure } from "./hand-solve.js";
import { reason } from "./hand-results.js";

/** Would the charts hardly ever have this hand there? Then the grade is a guess, and the page says so. */
const odd = (hand, d) => {
  const v = d?.view;
  const reach = !d?.street && v?.seats?.[v.seat]?.reach;
  return !!reach && reach[classOf(...hand.cards)] < 0.02;
};
const judged = (x) => x.state === "done" && !!x.g && counts(x.g) && !unsure(x) && x.chosen !== null && x.chosen !== undefined;

export function ownStory(hand, spots, pre = null) {
  const low = lowGame(hand);
  return spots.map((x) => {
    const p = !x.street && pre?.find((q) => q.i === x.at);
    const y = p ? { state: p.grade ? "done" : "none", d: p.decision, chosen: p.chosen, g: p.grade, said: p.said } : x;
    const guess = judged(y) && odd(hand, y.d);
    const act = x.step.act;
    return entry({
      street: x.street, did: kindOf(act), bet: act.t === "b", d: y.d || null, i: y.chosen, g: y.g, sure: judged(y) && !guess, near: !!y.g?.tied && !unsure(y), rough: guess, facing: x.step.toCall > 0,
      gist: y.said?.about || {}, said: y.said, low: low ? y.said?.low : null,
    });
  });
}
export function ownLesson(hand, spots, { pre = null, won = 0 } = {}) {
  if (spots.some((x) => (x.state === "wait" && !(pre && !x.street)) || x.thinking)) return null;
  return lessonOf(ownStory(hand, spots, pre), { won });
}
export async function reasoned(spots) {
  for (const x of spots) if (x.said === undefined && judged(x) && x.d.view) x.said = await reason(x.d, x.chosen, x.g).catch(() => null);
}
