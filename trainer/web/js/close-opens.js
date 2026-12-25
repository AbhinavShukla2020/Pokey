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
export function closeness(q, i) {
  const key = readPreKey(q?.key ?? q?.k);
  const acts = q?.acts?.map((a) => (typeof a === "string" ? readAct(a) : a));
  if (!list || !key || !acts?.[i] || (q.ev ?? q.e)) return null;
  const line = Array.isArray(q.line) ? q.line : key.line;
  const stacks = key.stacks || [key.stack];
  if (line.some((t) => t !== "f") || stacks.some((x) => Math.abs(x - list.stack) > 0.5)) return null;
  const behind = key.players - 1 - line.length;
  if (!list.seats[key.players]?.includes(behind)) return null;
  if (q.opened) return null; // the player made another size than the chart's
  // Only a raise of the measured size against a fold.
  const up = acts.findIndex(isAggro);
  const out = acts.findIndex((a) => a.t === "f");
  if (acts.length !== 2 || up < 0 || out < 0 || Math.abs((acts[up].to ?? 0) - list.to) > 0.01) return null;
  const cards = q.hero?.cards ?? q.c;
  const value = list.marks[behind]?.[className(classOf(...cards))];
  const play = q.freq ?? q.fr ?? q.f?.map((x) => x / 100);
  if (value === undefined || !play || play[i] >= 0.5) return null;
  if (Math.round(play[i] * 100) === 0) return { v: "maybe", say: "" };
  const did = i === up ? "opening" : "folding";
  const loss = i === up ? -value : value;
  return { v: "close", say: `The chart mostly ${i === up ? "folds" : "opens"} this hand, but it is close${loss <= NEXT_TO_NOTHING ? `: as far as we can measure, ${did} it costs next to nothing` : `, too close to call the ${i === up ? "raise" : "fold"} wrong`}.` };
}
export const tooClose = (q, i) => closeness(q, i)?.v === "close";
/** What a look back says of `n` such choices, after the mistakes. */
export const againstChart = (n) => (!n ? "" : ` ${n === 1 ? "One choice before the flop was" : `${n} choices before the flop were`} against the chart, but too close to call wrong.`);
/** The same where a grade is at hand: for a choice left ungraded for that reason, and one graded wrong before that was so. */
export const nearly = (g, q, i) => (g && (g.tied || (g.grade !== "unsure" && g.score < 100)) ? closeness(q, i) : null);
