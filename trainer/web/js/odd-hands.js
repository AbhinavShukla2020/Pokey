// Which stored answers are about an exception among the hands solved ahead: a hand played otherwise than most of its kind at that very decision (isException in habits.js). They say nothing about
// how somebody plays at a table. New answers carry the mark themselves (`od`). Those stored before 31 December 2026 do not, and are looked up here by their cards and the way to the decision.
import { nameOf } from "./late-ready.js";
import { ODD } from "./odd-list.js";

/** The name of a decision and hand in any suits, without the seats: "0.1.1.0.0.1|4837332618:0504". */
export const placeName = (name) => name.split("|").slice(-2).join("|");
let odd;
const known = new Map();
/** a: a stored answer with `k`, `b` and `c`. */
export function isOdd(a) {
  if (a.od) return true;
  if (!(a.s > 1) || !(a.b?.length > 3) || a.c?.length !== 2 || typeof a.k !== "string" || a.k.startsWith("mw|")) return false;
  const path = a.k.split("|")[1]?.split(".").filter((x) => /^\d+$/.test(x));
  if (!path?.length) return false;
  odd ??= new Map(Object.entries(ODD).map(([k, l]) => [k, new Set(l.split(" "))]));
  const here = odd.get(path.join("."));
  if (!here) return false;
  const key = `${a.k}|${a.b}|${a.c}`;
  if (!known.has(key)) known.set(key, here.has(placeName(nameOf("", a.b, path, a.c)).split("|")[1]));
  return known.get(key);
}
