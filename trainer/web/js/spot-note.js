// A note of the player's own on a spot in Study: written there, kept on the account and shown again whenever that spot is opened.
//
//   notebook()             {at(spot) -> the panel}: the same element for the same spot, so that words not saved yet stay while the page around them is drawn anew
//   spotNotes(group)       the notes there are, the latest first; with `group` only those of one flop
//   spot: {key: what the spot is, the same words every time, group: the flop it belongs to, name, sub, opts: what go("study", opts) takes, open(opts)}
//
// meta/spotnote-<mark of the key>: {kind: "spotnote", key, group?, text, name, sub, opts, t}. Only the player writes it; nothing counts it and it is no part of any answer.
import { ago, fill, h } from "./util.js";
import * as store from "./store.js";

export const MOST = 600;
const mark = (s) => [2166136261, 84696351].map((seed) => { let n = seed; for (const c of s) n = Math.imul(n ^ c.codePointAt(0), 16777619) >>> 0; return n.toString(36); }).join("");
const idOf = (key) => `spotnote-${mark(key)}`;
/** Two devices, or a mark that two spots share: only a note that says it is for this spot is shown there. */
export const noteOf = (key) => { const d = store.get("meta", idOf(key)); return d?.kind === "spotnote" && d.key === key && typeof d.text === "string" ? d : null; };
export const spotNotes = (group) => store.all("meta").filter((d) => d.kind === "spotnote" && typeof d.text === "string" && d.opts && (!group || d.group === group)).sort((a, b) => (b.t || 0) - (a.t || 0));
export function saveNote({ key, group, name, sub, opts }, text) {
  const t = text.trim().slice(0, MOST);
  if (!t) return void (noteOf(key) && store.remove("meta", idOf(key)));
  store.put("meta", idOf(key), { kind: "spotnote", key, ...(group && { group }), text: t, name, sub, opts: JSON.parse(JSON.stringify(opts)), t: Date.now() });
}

export function notebook() {
  const had = new Map();
  return { at(spot) {
    let one = had.get(spot.key);
    if (!one) had.set(spot.key, (one = panel()));
    one.draw(spot);
    return one.el;
  } };
}
function panel() {
  const el = h("section.fn.sn", { "aria-label": "Your note" });
  let writing = false;
  let gone = null; // a note just deleted
  let spot;
  const area = h("textarea", { rows: 3, maxlength: String(MOST), "aria-label": "Your note on this spot", placeholder: "What do you want to remember here?" });
  const button = (cls, text, f) => h(`button.btn.small${cls}`, { type: "button", onclick: f }, text);
  function draw(s = spot) {
    spot = s;
    const now = noteOf(spot.key);
    const rest = spot.group ? spotNotes(spot.group).filter((x) => x.key !== spot.key) : [];
    if (writing && area.isConnected && el.contains(area)) return;
    fill(el, writing ? [h("h3", "Your note"), area, h("div.wrap", button(".main", "Save", () => { saveNote(spot, area.value); writing = false; redraw(); }), button(".quiet", "Cancel", () => { writing = false; redraw(); }))]
      : now ? [h("h3", "Your note"), h("p.sn-text", now.text), h("div.wrap", button("", "Change", write), button(".quiet", "Delete", () => { gone = { text: now.text }; saveNote(spot, ""); redraw(); }), h("span.soft.small", ago(now.t)))]
        : h("div.wrap", button("", "Write a note", write), gone && button(".quiet", "Undo delete", () => { saveNote(spot, gone.text); gone = null; redraw(); })),
    rest.length > 0 && h("div.sn-rest", h("p.soft.small", now ? "Your other notes on this flop" : "Your notes on this flop"), rest.map((x) => h("button.sn-row", { type: "button", onclick: () => spot.open(x.opts) }, h("b", x.sub), h("span", x.text)))));
  }
  const redraw = () => { draw(); el.querySelector("button")?.focus({ preventScroll: true }); };
  function write() { writing = true; area.value = noteOf(spot.key)?.text || ""; draw(); area.focus(); }
  return { el, draw };
}
