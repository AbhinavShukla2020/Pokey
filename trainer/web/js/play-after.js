// What a session at the table comes down to: the decisions that cost most, and the one kind of decision to practise. Pure but for the drills it looks up.
//
//   taught(hands) -> {top: [{r, x, cost}], drill: {id, name, n, of, sure} or null}   hands: [{no, g, net}] as in play.js
//   drillSay(drill)   how far those few hands go as a proof
//
// The dearest first: after the flop by the solver's loss, before it by the measured price of the play (table-cost.js). What has no price comes after
// and is marked by cost null, never by a guess. The drill is for the kind of mistake that costs most at a table: how often it comes up counts as well,
// not only what it cost tonight. One session is a handful of hands of each kind, so nothing is a habit here before it is more than slips explain (reasons.js).
import { GRADES, counts } from "./model.js";
import { HABIT, LUCK, luck } from "./reasons.js";
import { averaged, flatten } from "./leaks.js";
import { priceOf, tableCost } from "./table-cost.js";
import { potOf } from "./patterns.js";
import { toAttempt } from "./playbot.js";
import { drillOf } from "./play-review.js";

const wrong = (x) => GRADES[x.grade].score < 100;

export async function taught(hands, find = drillOf) {
  const all = [];
  for (const r of hands) for (const x of r.g.notes) {
    if (x.state !== "graded" || x.hint || !counts(x.grade)) continue;
    const [a] = flatten([{ hands: [toAttempt(x, r.g.id)] }]);
    if (a) all.push({ r, x, a, cost: !wrong(x) ? 0 : typeof x.loss === "number" ? x.loss : priceOf(a, potOf(a))?.loss || null });
  }
  const bad = all.filter((q) => wrong(q.x)).sort((p, q) => (q.cost ?? -1) - (p.cost ?? -1) || GRADES[p.x.grade].score - GRADES[q.x.grade].score);
  const by = new Map();
  const drills = new Map();
  for (const q of bad.length ? all : []) {
    const d = await find(q.x).catch(() => null);
    if (d) by.set(d.id, { ...d, l: [...(by.get(d.id)?.l || []), q] }), drills.set(q, d.id);
  }
  const cost = tableCost(all.map((q) => q.a), averaged, potOf);
  const kinds = [...by.values()].map(({ id, name, l }) => {
    const off = l.filter((q) => wrong(q.x));
    return { id, name, n: off.length, of: l.length, sure: off.length >= HABIT && luck(off.length, l.length) < LUCK, per: cost.of(off.map((q) => q.a)).per100 || 0, at: Math.min(...off.map((q) => bad.indexOf(q))) };
  }).filter((k) => k.n).sort((p, q) => q.per - p.per || p.at - q.at);
  const { per, at, ...drill } = kinds[0] || {};
  // Those with a price stand by it. Of the others two of the same kind teach the same thing, so each kind comes once before any comes twice.
  const alike = (q) => `${q.x.street}|${drills.get(q) || q.x.d.title}|${q.a.kind}`;
  const seen = new Set();
  const [once, twice] = [[], []];
  for (const q of bad) (q.cost === null && seen.has(alike(q)) ? twice : once).push(q), seen.add(alike(q));
  return { top: [...once, ...twice].slice(0, 3).map(({ r, x, cost: c }) => ({ r, x, cost: c })), drill: kinds.length ? drill : null };
}

export const drillSay = ({ n, of, sure }) => `${of === 1 ? "You had one judged decision of this kind, and it was wrong." : `${n} of your ${of} judged decisions of this kind ${n === 1 ? "was" : "were"} wrong.`} ${sure ? "That is too often to be a slip now and then." : "So few hands prove no habit. It is only the best place to start."}`;
