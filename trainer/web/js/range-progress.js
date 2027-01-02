// The ranges played in "Play the whole range" (range-practice.js): what is kept of each, and what they say together. No page.
//
//   kept()          [{t, k: flop and place, l: share of the pot given up, r: share of hands right, v: 0 (as the solver) to 4, none for a turn (not measured there), s: street, o: kinds of hands that were off, ms}]
//   rangeTimes()    when each was played: each counts as one spot of its day
//   rangeSay(list)  {head, text, kinds} for Progress, or null where nothing was played
import * as store from "./store.js";
import { manyOf } from "./range-score.js";
import { shutKey } from "./menu.js";

const KEPT = 200;
export const kept = () => store.get("meta", "range-paint")?.list || [];
export const keep = (one) => store.put("meta", "range-paint", { kind: "range-paint", list: [...kept(), { t: Date.now(), ...one }].slice(-KEPT) });
export const rangeTimes = () => kept().map((x) => x.t);

/** So many are compared with as many before them; a kind of hand is named when it was off in so many of the last ten. */
const PART = 6;
const OFTEN = 3;
/** Levels apart, on average, before anything is called better or worse: less than that is what the flops alone do. */
const APART = 0.8;
export function rangeSay(list = kept()) {
  if (!list.length) return null;
  const rated = list.filter((x) => Number.isInteger(x.v) && !shutKey(x.k)); // not one of a pot that has no grades any more (menu.js)
  const mean = (l) => l.reduce((t, x) => t + x.v, 0) / l.length;
  const n = `${list.length} whole ${list.length === 1 ? "range" : "ranges"} played.`;
  const count = {};
  rated.slice(-10).forEach((x) => (x.o || []).forEach((k) => (count[k] = (count[k] || 0) + 1)));
  const kinds = Object.entries(count).filter(([, c]) => c >= OFTEN).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => k);
  const off = kinds.length ? ` Most often off: ${kinds.map(manyOf).join(" and ")}.` : "";
  if (rated.length < 2 * PART) return { head: "Whole ranges", text: `${n}${off} After ${2 * PART} you see here whether they get better.`, kinds };
  const by = mean(rated.slice(-2 * PART, -PART)) - mean(rated.slice(-PART));
  return { head: "Whole ranges", text: `${n} Your last ${PART} were ${by >= APART ? "clearly better than" : by <= -APART ? "worse than" : "about as good as"} the ${PART} before.${off}`, kinds };
}
