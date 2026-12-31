// What a kind of mistake costs at the table, in bb per 100 hands dealt. Pure functions.
//
// Practice chooses what it deals, so the bb lost in it say little about a table: twenty river drills hold more rivers than a thousand hands do,
// and the drills leave out hands that play themselves. The rule, the same before and after the flop:
//
//   1. What one mistake costs is measured, or it is not counted. After the flop: the solver's loss (`l`). Before it: the measured value of a call
//      over a fold, or of a first raise over a fold (close-opens.js, bb-exact.js), where that is clear. A 3-bet, a 4-bet, an open of another size and
//      every spot without a list have no price: they are left out of both sides of the division below, and `open` says how many.
//   2. How often it comes up is measured too: RATES has the decisions of one player per 100 hands dealt at a table of six where everybody plays
//      the charts and the solver (trainer/table-rates.mjs), by kind of spot and by how much hangs on the choice: the distance between the best
//      play and the best other kind of play, in shares of the pot. A spot without a rate (three or more players, limped pots) is not counted.
//   3. The cost of a finding is the sum over kinds of spot of: how often that kind comes up, times what the finding gave up per answer there.
//      A kind with fewer than LEAST answers is divided by LEAST, so a single unlucky hand does not lead the list.
//   4. Only answers that may be graded, and hard hands apart: they are in neither side of the division, as in every average (averaged() in leaks.js).
//
// It is an estimate and serves to put findings in order. A live table with more callers has more flops and fewer blinds stolen than RATES knows.
import { openOf } from "./close-opens.js";
import { recordOf } from "./bb-exact.js";
import { kindOf } from "./model.js";
import { RATES } from "./table-rates.js";

const LEAST = 10;
/** The same lines that part a small mistake from a bigger one in grade(). */
const STEPS = [0.025, 0.08, 0.2];
const step = (gap) => STEPS.filter((x) => gap >= x).length;
/** How far the best play is ahead of the best one of another kind, in bb. */
export function gapOf(acts, ev) {
  const by = {};
  acts.forEach((a, i) => { const k = kindOf(a); by[k] = Math.max(by[k] ?? -Infinity, ev[i]); });
  const l = Object.values(by).sort((a, b) => b - a);
  return l.length > 1 ? l[0] - l[1] : 0;
}
/** After the flop: the kind of spot. pot: "raised", "3bet" or "4bet". */
export const lateCell = (street, facing, pot, gap, size) => `${street}${facing ? "f" : "o"}|${pot}|${step(gap / Math.max(size, 1))}`;
const spotOf = (o) => (!o.bb ? "open" : o.three ? "vs3bet" : "bb");
/** Before the flop: {cell, value, side} of a decision whose two plays were measured, else null. */
export function measured(h) {
  const o = openOf(h) || recordOf(h);
  if (!o) return null;
  const side = o.side === "raise" && o.bb ? (o.mark === "call" ? "call" : null) : o.side; // a hand the chart 3-bets: only that a fold gives up the call is known
  return side && { cell: `0${spotOf(o)}|${step(Math.abs(o.value) / Math.max(h.pot || 0, 5))}`, value: Math.abs(o.value), side, clear: o.bb && o.side === "raise" ? true : o.how === "clear", up: o.bb && o.side === "raise" };
}
/** {cell, loss} of an answer in the form of leaks.js, or null where its price or how often it comes up is not known. `pot`: the kind of pot (patterns.js). */
export function priceOf(h, pot) {
  if (!h.s) {
    const m = h.opened ? null : measured(h);
    if (!m) return null;
    const other = m.up ? h.kind === "fold" : h.kind !== m.side;
    if (m.up && !other) return null;
    if (other && kindOf(h.x[h.a]) === "raise" && m.side !== "fold") return null; // a 3-bet in place of a call
    if (other && h.kind === "raise" && !/^0open/.test(m.cell)) return null; // and one in place of a fold
    if (!h.lost) return { cell: m.cell, loss: 0 };
    return other && m.clear ? { cell: m.cell, loss: m.value } : null;
  }
  if (!Array.isArray(h.e) || h.e.length !== h.x.length || (h.lost && typeof h.l !== "number")) return null;
  const cell = lateCell(h.s, h.x.some((a) => a.t === "f"), pot, gapOf(h.x, h.e), h.pot || 1);
  return RATES[cell] ? { cell, loss: h.lost ? h.l : 0 } : null;
}
/**
 * Prices for a list of answers: of(falls) -> {per100, n, hard, open}, or per100 null where none of them has a price. `n`: mistakes with a price,
 * `hard`: hard hands among them, `open`: those without a price. before: {n, of} answers before the flop that have one.
 * `plain`: averaged() of leaks.js; `potOf`: the kind of pot.
 */
export function tableCost(all, plain, potOf) {
  const price = new Map(all.map((h) => [h, priceOf(h, potOf(h))]));
  const known = all.filter((h) => price.get(h));
  const base = new Set(plain(known));
  const count = {};
  for (const h of base) count[price.get(h).cell] = (count[price.get(h).cell] || 0) + 1;
  const pre = all.filter((h) => !h.s);
  return {
    before: { n: pre.filter((h) => price.get(h)).length, of: pre.length },
    of(falls) {
      const l = falls.filter((h) => price.get(h));
      const mine = l.filter((h) => base.has(h));
      const per100 = mine.reduce((t, h) => ((p) => t + (RATES[p.cell] * p.loss) / Math.max(LEAST, count[p.cell]))(price.get(h)), 0);
      return { per100: mine.length ? Math.round(100 * per100) / 100 : null, n: mine.length, hard: l.length - mine.length, open: falls.length - l.length };
    },
  };
}
