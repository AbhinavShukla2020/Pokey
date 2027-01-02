// Single hands before the flop that are neither graded nor dealt, in spots that have grades: first in, and the big blind against one raise. Pure, no page.
//
// Our grades there stand on hands solved one by one with our own ranges. Held against how our solver plays after other trainings, 58 of the marks were contradicted too often (1 January 2027, bot/eval/ONE-RAISE-SOURCES.md,
// "A cut that only takes away"). The whole hand goes, not only that mark, and for every size of the raise: a question with one answer that nobody can judge is a poor question. This only takes away; it proves nothing of the rest.
//
//   isApart(line, n, k)  -> is the hand of class `k` (cards.js) one of them, for the player who acts after `line` at a table of `n`?
//   doubted(o)           -> what is left of its record (bb-exact.js, close-opens.js): not sure, and no word against the chart
import { className } from "./cards.js";
import { asSix } from "./trust.js";

const SEATS = ["UTG", "HJ", "CO", "BTN"];
/** By the seat that raises first: that seat's own hands, and the big blind's against it. */
export const APART = Object.freeze({
  first: {
    UTG: "Q9s QTs K5s K7s A3s", HJ: "A4o 55 K8s K9s", CO: "22 33 98s J8s K3s K5s", BTN: "64s T8s J4s J5s Q3s",
  },
  bb: {
    UTG: "75s 87s 97s 98s T8s J9s QQ K9s A5s", HJ: "75s 76s 86s J8s Q9s K4s K5s K7s", CO: "53s 75s 85s 86s 96s Q8s A6s", BTN: "74s 98o 96s J5s J7s J8s Q2s Q4s Q6s KJs A5s",
  },
});
const sets = Object.fromEntries(Object.entries(APART).map(([what, by]) => [what, Object.fromEntries(Object.entries(by).map(([s, l]) => [s, new Set(l.split(" "))]))]));
export function isApart(line, n, k) {
  const l = Array.isArray(line) ? asSix(line.map(String), n) : null;
  if (!l || !(k >= 0) || l.length > 5 || globalThis.pokeyApart === "in") return false; // tests of the lists themselves look at every hand in them
  const up = l.findIndex((t) => t !== "f");
  if (up < 0) return !!sets.first[SEATS[l.length]]?.has(className(k));
  return l.length === 5 && /^[rR]/.test(l[up]) && l.slice(up + 1).every((t) => t === "f") && !!sets.bb[SEATS[up]]?.has(className(k));
}
/** The other of the two plays that a record holds against each other. */
const OTHER = { call: "fold", raise: "fold" };
export const doubted = (o) => (!o || o.from ? null : { ...o, apart: true, how: "rough", turned: false, side: !o.turned ? o.side : o.side === "fold" ? (o.bb ? "call" : "raise") : OTHER[o.side] });
