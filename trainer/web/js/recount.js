// Told once, after the update of January 2027: grades for turns, rivers, some flops and some decisions before the flop were taken back, and the
// answers that had one count for nothing (guessed-answers.js). They stay stored. Home, Practice and Progress show it at the top until it is closed on one of them.
import { h } from "./util.js";
import * as store from "./store.js";
import { GRADES, counts } from "./model.js";
import { guessedIn } from "./guessed-answers.js";
import { isListed } from "./close-opens.js";
import { gradedLink, takenBack } from "./graded.js";
import { FLOP_SIZES, sizeOn } from "./trust.js";

const DOC = "recounted";
/** How many answers counted by the rules of before (`of`), and how many of those do not by the rules of today (`n`). */
export function recounted(sessions) {
  const [was, now] = [guessedIn(sessions, 5), guessedIn(sessions)];
  let [n, of] = [0, 0];
  for (const s of sessions) for (const a of s?.hands || []) {
    if (!GRADES[a?.g] || !counts(a.g) || was(a)) continue;
    of++;
    if (now(a)) n++;
  }
  return { n, of };
}
export { takenBack }; // the words are in graded.js, where everything is that says what has a grade
/** Answers that lost no more than "too big" keep the grade of the play, and are in no count. */
const sizesGone = () => !Object.keys(FLOP_SIZES).some((who) => sizeOn(who, "wrong"));
let last = { at: "", x: null }; // the pages draw often, and five thousand answers take a moment
const count = (x) => x.toLocaleString("en");
/** The note, or false when there is nothing to tell or it was closed. `after()` is called once it is closed. */
export function recountNote(after) {
  if (store.get("meta", DOC)) return false;
  const sessions = store.all("sessions");
  const at = `${isListed()}|${sessions.length}|${sessions.reduce((t, s) => t + (s.hands?.length || 0), 0)}`;
  if (last.at !== at) last = { at, x: recounted(sessions) };
  const { n, of } = last.x;
  if (!n) return false;
  const el = h("section.rc-note", { "aria-label": "Your earlier answers" },
    h("h2", n === 1 ? "One earlier answer no longer counts" : `${count(n)} of your ${count(of)} graded answers no longer count`),
    h("p", "They had grades that did not pass our check. That was our mistake, not yours. Your score, level, weaknesses and plan now rest on the others, so they can change today although you play the same."),
    h("details", h("summary", "Which ones, and what now?"),
      h("p", `${takenBack()} Right or wrong, answers there count for nothing, and your missed hands from there do not come back. The same goes for some hands before the flop, many of them first in from UTG, HJ and CO, where our chart is in doubt: with other ranges the answer changes, or our own count disagrees.${sizesGone() ? " Where we called only the size of your bet wrong, that no longer counts either." : ""}`),
      h("p", "We deal no such hands for now. Your earlier answers stay stored, and they may count again if their grades come back."), h("p", gradedLink())),
    h("button.btn", { type: "button", onclick: () => { store.put("meta", DOC, { kind: DOC, n, of, start: Date.now() }); el.remove(); after?.(); } }, "Got it"));
  return el;
}
