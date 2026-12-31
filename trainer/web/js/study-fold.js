// Study's pages and the answers in Practice say what counts and keep the rest one tap away: a closed row with a plain heading for every other block of text.
//
//   fold(id, title, el)     el in a row that opens. A row opened stays open from one decision, and one flop, to the next until the app is closed.
//                           It has no row while el is hidden or empty (css/study.css), so a block that finds nothing to say leaves no heading behind.
//                           start: open until the player closes it (where there is room for it)
//   show(row)               opens it for this once, for words that come by themselves
//   leadOf(text)            {lead, rest}: the first three sentences, and what is left where that is worth a tap
import { h } from "./util.js";

const now = new Map(); // by row: whether the player left it open or closed
export function fold(id, title, el, { start = false } = {}) {
  if (!el) return null;
  const row = h("details.cf", { open: now.get(id) ?? start, "data-fold": id }, h("summary", { onclick: () => now.set(id, !row.open) }, h("h3", title)), el);
  return row;
}
export const show = (row) => row && (row.open = true);

const LEAD = 3;
export function leadOf(text) {
  const l = String(text).split(/(?<=[.!?]["\u201d)]?) (?=[A-Z0-9\u201c"])/);
  // A sentence that takes back or finishes the one before it is not cut off from it.
  let n = LEAD;
  while (n < l.length && /^(?:But|And|That is not|This is not|So|Against that|It loses|It does gain)\b/.test(l[n])) n++;
  return l.length > n ? { lead: l.slice(0, n).join(" "), rest: l.slice(n).join(" ") } : { lead: String(text), rest: "" };
}
