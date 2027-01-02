// "New": one line on Home, for players who were here before it came. One at a time and one a day, the first of the list not yet closed.
// To announce something put it FIRST: {id: never used before, day: the day it goes out, text: one short sentence, go: [screen, options], open: () -> can it be played now? left out: always}.
import { h } from "./util.js";
import { go, icon } from "./app.js";
import * as store from "./store.js";
import { settings, setSetting } from "./settings.js";
import { lateGraded } from "./trust.js";

export const NEWS = [
  { id: "study-front", day: "2026-12-30", text: "Type a flop and two seats in Study.", go: ["study"] },
  { id: "week-plan", day: "2026-12-30", text: "One thing to work on each week.", go: ["progress"] },
  { id: "late-drills", day: "2026-12-30", text: "New drills for the turn and the river.", go: ["practice", { goal: "late" }], open: lateGraded },
  { id: "blind-side", day: "2026-12-30", text: "Turn cards, now for the big blind too.", go: ["study", { mode: "flops", next: "btn-bb-Kd8c5c", job: "answer" }] },
  { id: "live-log", day: "2026-12-30", text: "Warm up and log your live sessions.", go: ["more", { page: "live" }] },
  { id: "challenge", day: "2026-12-30", text: "Play a friend on the same ten hands.", go: ["practice", { mode: "challenge" }] },
  { id: "practice-doors", day: "2026-12-30", text: "Find any drill by name in Practice.", go: ["practice"] },
];
/** After that long it is not new any more, closed or not. */
const DAYS = 21;
const today = (t) => new Date(t).toDateString();

/** The entry to show, or null. Who has first played on that day or later has never known it otherwise. `seen`: ids that were closed; `shut`: the day of the last one. */
export function newest(list = NEWS, seen = settings().newsSeen, first = Math.min(...store.all("sessions").map((s) => s.start || Infinity)), now = Date.now(), shut = settings().newsShut) {
  const had = [seen].flat();
  if (shut === today(now)) return null;
  return list.find((x) => {
    const t = new Date(x.day + "T00:00").getTime();
    return !had.includes(x.id) && (!x.open || x.open()) && first < t && now < t + DAYS * 864e5;
  }) || null;
}
/** Closed by its cross, and by going there. */
export function newsLine() {
  const x = newest();
  if (!x) return false;
  const done = () => {
    setSetting("newsSeen", [...[settings().newsSeen].flat().filter((id) => id && NEWS.some((y) => y.id === id)), x.id]);
    setSetting("newsShut", today(Date.now()));
  };
  const el = h("div.hm-new", h("button.hm-new-go", { type: "button", onclick: () => (done(), go(...x.go)) }, h("b", "New"), h("span", x.text)),
    h("button.hm-new-x", { type: "button", "aria-label": "Close this news", onclick: () => (done(), el.remove()) }, icon("cross")));
  return el;
}
