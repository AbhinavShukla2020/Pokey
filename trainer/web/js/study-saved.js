// Spots kept by name, spots visited lately, and the buttons that go with every spot: undo, redo, save, copy, shortcuts.
import { h, fill, ago, toast, uid } from "./util.js";
import * as store from "./store.js";
import { icon } from "./app.js";
import { sheet } from "./study-kit.js";
import { spotNotes } from "./spot-note.js";
export { sheet };

const RECENT = 12;
const IDEAS = { undo: "M9 6.5L4.5 11 9 15.5M5 11h9.5a5 5 0 010 10H12", redo: "M15 6.5l4.5 4.5-4.5 4.5M19 11H9.5a5 5 0 000 10H12", keep: "M7 4h10a1 1 0 011 1v15l-6-4.2L6 20V5a1 1 0 011-1z" };

/** A spot: {name, sub, opts}, where opts are what go("study", opts) takes, as plain JSON. */
export const savedSpots = () => store.all("meta").filter((d) => d.kind === "spot" && d.opts).sort((a, b) => b.created - a.created);
export const recentSpots = () => (store.get("meta", "study")?.recent || []).filter((x) => x.opts);
const keep = (spot, name) => store.put("meta", "spot-" + uid(), { kind: "spot", name: name.slice(0, 80), sub: spot.sub, opts: spot.opts, created: Date.now() });

let waiting;
/** Remember a spot as visited, once the player has stayed for a moment. Steps in the same hand replace one another. */
export function visited(spot) {
  clearTimeout(waiting);
  waiting = setTimeout(() => {
    const { base = spot.name, ...x } = spot;
    const rest = (store.get("meta", "study")?.recent || []).filter((y) => y.base !== base);
    store.put("meta", "study", { kind: "study", recent: [{ base, name: x.name, sub: x.sub, opts: x.opts, t: Date.now() }, ...rest].slice(0, RECENT) });
  }, 2500);
}

async function copy(text, host) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Copied");
  } catch {
    // A page inside another page may not write to the clipboard: show the text, ready to be copied by hand.
    const box = h("textarea", { rows: 8, readonly: true, "aria-label": "The spot as text" });
    box.value = text;
    fill(host, h("p.soft.small", "Copy it from here."), box);
    box.focus();
    box.select();
  }
}

const KEYS = [["1 to 9", "take that action"], ["Backspace", "one step back"], ["Z, Y", "undo, redo"], ["S, E, Q, R", "chart: strategy, EV, equity, range"], ["C, M", "chart: what a mistake costs, cards that matter"], ["P", "the other player's chart"], ["-, +", "the turn or river one card lower, higher"], ["B", "both ranges side by side"], ["F", "filter"], ["Arrows", "move in the chart"], ["Esc", "let go of the hand"], ["K", "save, copy and recent spots"], ["?", "this list"]];
const keyTable = () => h("dl.keys", KEYS.map(([k, t]) => h("div", h("dt", k.split(", ").map((x) => h("kbd", x))), h("dd", t))));

/** The dialog that opens a hand at its key decision. Loaded when it is wanted. */
export const handFinder = (open) => import("./study-hand.js").then((m) => m.openHand(open), () => toast("That could not be loaded. Check the connection."));

/**
 * The buttons for a spot. o: {spot() -> {name, sub, opts}, text() -> string or promise, undo(), redo(), can() -> [undo, redo],
 * open(opts), restart()}. Returns an element with .update(), .spot() and .key(event) -> true when it dealt with the key.
 */
export function toolbar(o) {
  const btn = (k, label, f) => h("button.btn.quiet.tool", { type: "button", class: k, "aria-label": label, title: label, onclick: f }, icon(IDEAS[k]));
  const undo = btn("undo", "Undo", o.undo);
  const redo = btn("redo", "Redo", o.redo);
  const el = h("div.toolbar", undo, redo, btn("keep", "Save and recent spots", more));
  el.update = () => ([undo.disabled, redo.disabled] = o.can().map((x) => !x));
  function more() {
    const spot = o.spot();
    const name = h("input", { type: "text", maxlength: "80", value: spot.name, "aria-label": "Name of the spot" });
    const copied = h("div");
    const lists = h("div.stackv");
    const go = (x) => (dlg.close(), o.open({ ...structuredClone(x.opts), was: x.was || x.sub }));
    const row = (x, end) => h("div.sp-row", h("button.sp-open", { type: "button", onclick: () => go(x) }, h("b", x.name), h("span.soft", x.sub)), end);
    const draw = () => {
      const [mine, seen] = [savedSpots(), recentSpots()];
      fill(lists, h("h3", "Saved"), mine.length ? h("div.sp-list", mine.map((x) => row(x, h("button.btn.quiet.small", { type: "button", "aria-label": `Delete ${x.name}`, onclick: () => (store.remove("meta", x.id), draw()) }, "Delete")))) : h("p.soft", "Nothing saved yet. Give this spot a name to find it again on any device."),
        ((l) => l.length > 0 && [h("h3", "Your notes"), h("div.sp-list", l.map((x) => row({ ...x, sub: `${x.sub}: ${x.text}`, was: x.sub }, h("span.soft.small", ago(x.t)))))])(spotNotes()),
        seen.length > 0 && [h("h3", "Recent"), h("div.sp-list", seen.map((x) => row(x, h("span.soft.small", ago(x.t)))))]);
    };
    draw();
    const dlg = sheet("This spot",
      h("form.sp-save", { onsubmit: (e) => { e.preventDefault(); keep(spot, name.value.trim() || spot.name); toast("Saved"); draw(); } }, name, h("button.btn.main", { type: "submit" }, "Save")),
      h("div.wrap", h("button.btn.small", { type: "button", onclick: async () => copy(await o.text(), copied) }, "Copy as text"),
        ...[["Undo", 0, o.undo], ["Redo", 1, o.redo]].map(([t, i, f]) => h("button.btn.small.phone", { type: "button", disabled: !o.can()[i], onclick: () => (dlg.close(), f()) }, t)),
        o.restart && h("button.btn.small.phone", { type: "button", onclick: () => (dlg.close(), o.restart()) }, "Start over"),
        h("button.btn.small", { type: "button", onclick: () => (dlg.close(), handFinder(o.open)) }, "Open a hand you played"),
        h("button.btn.small.desk", { type: "button", onclick: () => (dlg.close(), sheet("Keyboard", keyTable())) }, "Keyboard")),
      copied, lists);
  }
  el.key = (e) => {
    const k = e.key.toLowerCase();
    if (k === "z" && !e.shiftKey) o.undo();
    else if (k === "y" || k === "z") o.redo();
    else if (k === "k") more();
    else if (k === "?") sheet("Keyboard", keyTable());
    else return false;
    return true;
  };
  el.spot = o.spot;
  el.update();
  return el;
}
