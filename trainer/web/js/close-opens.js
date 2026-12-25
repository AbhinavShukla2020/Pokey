// First in, the grade only says how often the chart opens a hand, not what it costs to do otherwise. For some hands that was measured:
// opening and folding come out so near each other that nobody can call either a mistake. data/close-opens.json has them, made by
// trainer/close-opens.mjs, with the name of the charts they hold for: with other charts there are none.
// grade() gives such a choice no grade: it counts neither for nor against the player. That is the only use of the list, a reason for caution:
// a hand that is not listed is not proven to be clear. Answers stored with a grade keep it, and only the words beside it take care.
//
//   closeOpens()        loads the list; weigh() in preflop-why.js waits for it, so it is there before an answer is told
//   closeness(q, i)     {v: "close" | "maybe", say} for a choice against the chart, or null. `q`: a decision, a stored answer or a card's record.
//                       "maybe": the chart never does what the player did, so it is "probably a mistake" in spite of the measurement
//   tooClose(q, i)      is it "close"?
//   evenHands(pf, line, conf)  the same for a whole chart: Map of class -> "even" (next to nothing between opening and folding) or "near"
//   evenSay(k, how)     the sentence for such a hand
//   againstChart(n)     the sentence for `n` of them in a look back
import { classOf, className } from "./cards.js";
import { isAggro, readAct, readPreKey } from "./model.js";

let list = null;
let asked;
export const closeOpens = () => (asked ??= fetch(new URL("../data/close-opens.json", import.meta.url))
  .then((r) => (r.ok ? r.json() : null))
  .then(async (m) => (list = m?.marks && m.charts === (await (await import("./seats.js")).openPrint()) ? m : null))
  .catch(() => ((asked = undefined), (list = null))));

const NEXT_TO_NOTHING = 0.05; // bb: what the measurement itself calls a tie
/** What was measured for whoever is first in here, by hand, with the places of the raise and the fold among the actions; or null. */
function measured(players, line, stacks, acts) {
  if (!list || line.some((t) => t !== "f") || stacks.some((x) => Math.abs(x - list.stack) > 0.5)) return null;
  const behind = players - 1 - line.length;
  if (!list.seats[players]?.includes(behind)) return null;
  // Only a raise of the measured size against a fold.
  const up = acts.findIndex(isAggro);
  const out = acts.findIndex((a) => a.t === "f");
  if (acts.length !== 2 || up < 0 || out < 0 || Math.abs((acts[up].to ?? 0) - list.to) > 0.01) return null;
  return { up, by: list.marks[behind] || {} };
}
export function closeness(q, i) {
  const key = readPreKey(q?.key ?? q?.k);
  const acts = q?.acts?.map((a) => (typeof a === "string" ? readAct(a) : a));
  if (!list || !key || !acts?.[i] || (q.ev ?? q.e)) return null;
  if (q.opened) return null; // the player made another size than the chart's
  const m = measured(key.players, Array.isArray(q.line) ? q.line : key.line, key.stacks || [key.stack], acts);
  if (!m) return null;
  const { up } = m;
  const cards = q.hero?.cards ?? q.c;
  const value = m.by[className(classOf(...cards))];
  const play = q.freq ?? q.fr ?? q.f?.map((x) => x / 100);
  if (value === undefined || !play || play[i] >= 0.5) return null;
  if (Math.round(play[i] * 100) === 0) return { v: "maybe", say: "" };
  const did = i === up ? "opening" : "folding";
  const loss = i === up ? -value : value;
  return { v: "close", say: `The chart mostly ${i === up ? "folds" : "opens"} this hand, but it is close${loss <= NEXT_TO_NOTHING ? `: as far as we can measure, ${did} it costs next to nothing` : `, too close to call the ${i === up ? "raise" : "fold"} wrong`}.` };
}
/** A hand the chart itself always opens or never does is left out, as above: there the chart and the measurement do not agree. */
export function evenHands(pf, line, { players, stack }) {
  const m = pf.over || !pf.grid ? null : measured(players, line, [stack], pf.acts);
  const out = new Map();
  if (m) pf.grid.forEach((q, k) => {
    const value = m.by[className(k)];
    if (value !== undefined && q && q.every((x) => Math.round(x * 100) > 0)) out.set(k, Math.abs(value) <= NEXT_TO_NOTHING ? "even" : "near");
  });
  return out;
}
export const evenSay = (k, how) => (how === "even" ? `Either way is fine with ${className(k)}: as far as we can measure, opening and folding it come out about the same. The percentages are no rule to learn.`
  : `${className(k)} is close: neither opening nor folding it can be called wrong. The percentages are no rule to learn.`);
export const tooClose = (q, i) => closeness(q, i)?.v === "close";
/** What a look back says of `n` such choices, after the mistakes. */
export const againstChart = (n) => (!n ? "" : ` ${n === 1 ? "One choice before the flop was" : `${n} choices before the flop were`} against the chart, but too close to call wrong.`);
/** The same where a grade is at hand: for a choice left ungraded for that reason, and one graded wrong before that was so. */
export const nearly = (g, q, i) => (g && (g.tied || (g.grade !== "unsure" && g.score < 100)) ? closeness(q, i) : null);
