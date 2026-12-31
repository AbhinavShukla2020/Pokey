// Study's pages say the plan and keep the rest one tap away: a closed row with a plain heading for every other block of text.
//
//   fold(id, title, el)     el in a row that opens. A row opened stays open from one decision, and one flop, to the next until the app is closed.
//                           It has no row while el is hidden or empty (css/study.css), so a block that finds nothing to say leaves no heading behind.
//   leadOf(text)            {lead, rest}: the first three sentences, and what is left where that is worth a tap
import { h } from "./util.js";

const open = new Set();
export function fold(id, title, el) {
  if (!el) return null;
  return h("details.cf", { open: open.has(id), "data-fold": id, ontoggle: (e) => (e.target.open ? open.add(id) : open.delete(id)) }, h("summary", h("h3", title)), el);
}

const LEAD = 3;
export function leadOf(text) {
  const l = String(text).split(/(?<=[.!?]["\u201d)]?) (?=[A-Z0-9\u201c"])/);
  return l.length > LEAD ? { lead: l.slice(0, LEAD).join(" "), rest: l.slice(LEAD).join(" ") } : { lead: String(text), rest: "" };
}
