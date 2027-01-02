// Single hands before the flop that are neither graded nor dealt, in spots that have grades: first in, and the big blind against one raise. Pure, no page.
//
// Our grades there stand on hands solved one by one with our own ranges. Held against how our solver plays after other trainings, 58 of the marks were contradicted too often (1 January 2027, bot/eval/ONE-RAISE-SOURCES.md,
// "A cut that only takes away"). The whole hand goes, not only that mark, and for every size of the raise: a question with one answer that nobody can judge is a poor question. This only takes away; it proves nothing of the rest.
// Of the hands first in from UTG, HJ and CO more went the same day, the second line of each: every one with a mark that any of six other sources turns once the players behind fold, call and 3-bet as they do
// there, however little (bot/eval/CALL-SOURCES.md, "The cut", made by call-sources/cut-opens.py). That these sources agree on what is left is no proof of it either: it stays "kept, not passed". BTN waits for its solves.
// Eight single hands more that evening, named one by one and not by a rule: two other programs, or one of them, play clearly against our mark there (bot/eval/TSOLVER-PRE.md): A6o, J9o and Q4s first in from CO,
// 53s from BTN; in the big blind ATo against UTG, 43s against HJ, A6o and 63s against BTN. Q9o against BTN a little later: our chart folds it, two other programs call nearly always.
// Hands where our own count puts a play ahead that our chart never makes are left out in the same way, found in the lists themselves: isOut() in bb-exact.js, which is what the app asks.
//
//   isApart(line, n, k)  -> is the hand of class `k` (cards.js) one of them, for the player who acts after `line` at a table of `n`?
//   doubted(o)           -> what is left of its record (bb-exact.js, close-opens.js): not sure, and no word against the chart
import { className } from "./cards.js";
import { asSix } from "./trust.js";

const SEATS = ["UTG", "HJ", "CO", "BTN"];
/** By the seat that raises first: that seat's own hands, and the big blind's against it. */
export const APART = Object.freeze({
  first: {
    UTG: "Q9s QTs K5s K7s A3s"
      + " 42s 52s 54o 63s 65o 73s 74s 75o 75s 76o 77 84s 85s 86o 88 95s 96s 97o 99 A2o A2s A3o A4s A5o A6o A6s A7o A7s A8o A8s A9o A9s AJo ATo J2s J4s J5s J6s J7s J8s J9o J9s JTs K2s K3o K4o K4s K5o K6s K8s K9o K9s KJo KJs KQo KTo Q5o Q5s Q6s Q7o Q7s Q8o Q8s Q9o QJo QJs QTo T4s T5s T6s T7s T8o T8s T9o T9s",
    HJ: "A4o 55 K8s K9s"
      + " 22 33 44 66 75s 77 87s 88 97s 99 A2s A3o A3s A4s A5o A5s A6s A7s A8o A8s A9o A9s ATo J8s J9s JTo K3s K5s K6s K7s KTo Q3s Q8s Q9s QJo QJs T7s T8s T9s",
    CO: "22 33 98s J8s K3s K5s"
      + " 54s 77 86s 87s 88 96s 97s 99 A2s A3o A3s A4s A5o A6s A7o A9o A9s ATo J3s J5s J9s JTo K6s K7s K8o K8s K9s KJo KTo Q5s Q6s Q7s Q9o QJo QTo QTs T8s"
      + " A6o J9o Q4s",
    BTN: "64s T8s J4s J5s Q3s 53s",
  },
  bb: {
    UTG: "75s 87s 97s 98s T8s J9s QQ K9s A5s ATo", HJ: "75s 76s 86s J8s Q9s K4s K5s K7s 43s", CO: "53s 75s 85s 86s 96s Q8s A6s", BTN: "74s 98o 96s J5s J7s J8s Q2s Q4s Q6s KJs A5s A6o 63s Q9o",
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
