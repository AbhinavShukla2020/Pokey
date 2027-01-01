// Study's pages and the answers in Practice say what counts and keep the rest one tap away: a closed row with a plain heading for every other block of text.
//
//   fold(id, title, el)     el in a row that opens. A row opened stays open from one decision, and one flop, to the next until the app is closed.
//                           It has no row while el is hidden or empty (css/study.css), so a block that finds nothing to say leaves no heading behind.
//                           start: open until the player closes it (where there is room for it)
//   show(row)               opens it for this once, for words that come by themselves
//   parted(text)            [reason, later]: the few kinds of sentence under an answer that can wait in a row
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
  while (n < l.length && /^(?:But|And|That is not|This is not|So|Against that|The (?:worse|better) hands that|The hands as good as yours that|Hardly anything speaks)\b/.test(l[n])) n++;
  return l.length > n ? { lead: l.slice(0, n).join(" "), rest: l.slice(n).join(" ") } : { lead: String(text), rest: "" };
}

/** Sentences of a reason that can wait, in a row under it, when it has more than three: each stands alone, and the verdict and what argues for it are whole without them. */
const WAITS = /^(?:Watch the next card: |You act last on the next card too, |This hand wants a cheap showdown, |This is your last chance to get paid\.|If you check, (?:only the river is left to get paid|\S+ mostly checks too, and a chance to get paid is gone)\.|A check would let \S+ see the next card for free\.|What folds was mostly beaten already\.|Your \S+ (?:helps|works against) )/;
export function parted(text) {
  const l = text.split(/(?<=[.!?]) (?=[A-Z])/);
  const later = [];
  for (let k = l.length - 1; k > 0 && l.length > 3; k--) if (WAITS.test(l[k]) && !/^(?:But|And|So|It|That|This|They|Against)\b/.test(l[k + 1] || "")) later.unshift(...l.splice(k, 1));
  return [l.join(" "), later.join(" ")];
}

/**
 * What stands open under an answer before the flop or after it, of the words p = {text, tip, short, more} of plain.js: [the first words, what waits in a row, whether
 * they are set smaller]. After a right answer on a plain hand one sentence is enough, or none, and the rest is a tap away. A new player (`fresh`) still reads all of it.
 * The panel (coach.js) and the words Home brings along (first-spots.mjs) both ask here, so that nothing changes when one takes the place of the other.
 */
export function opened(p, fresh) {
  const brief = !fresh && p.short !== undefined;
  return [...(brief ? [p.short, p.more] : parted(p.text)), (brief ? p.short : p.text).length + p.tip.length > 230];
}
