// "What's new": one line on Home, for players who were here before it came. The newest one not yet closed is shown, never a list.
// To announce something put it FIRST: {id: never used before, day: the day it goes out, text: one short sentence, go: [screen, options]}.
import { h } from "./util.js";
import { go, icon } from "./app.js";
import * as store from "./store.js";
import { settings, setSetting } from "./settings.js";

export const NEWS = [
  { id: "practice-doors", day: "2026-12-30", text: "Find any drill by name in Practice.", go: ["practice"] },
];
/** After that long it is not new any more, closed or not. */
const DAYS = 21;

/** The entry to show, or null. Who has first played on that day or later has never known it otherwise. */
export function newest(list = NEWS, seen = settings().newsSeen, first = Math.min(...store.all("sessions").map((s) => s.start || Infinity)), now = Date.now()) {
  const x = list[0];
  const t = x && new Date(x.day + "T00:00").getTime();
  return x && x.id !== seen && first < t && now < t + DAYS * 864e5 ? x : null;
}
/** Closed by its cross, and by going there. */
export function newsLine() {
  const x = newest();
  if (!x) return false;
  const done = () => setSetting("newsSeen", x.id);
  const el = h("div.hm-news", h("button.hm-news-go", { type: "button", onclick: () => (done(), go(...x.go)) }, h("b", "New"), h("span", x.text)),
    h("button.hm-news-x", { type: "button", "aria-label": "Close this news", onclick: () => (done(), el.remove()) }, icon("cross")));
  return el;
}
