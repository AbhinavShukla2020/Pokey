// Told once, after the update of January 2027: grades for turns, rivers, some flops and some decisions before the flop were taken back, and the
// answers that had one count for nothing (guessed-answers.js). They stay stored. Home, Practice and Progress show it at the top until it is closed on one of them.
import { h } from "./util.js";
import * as store from "./store.js";
import { GRADES, counts, readPreKey } from "./model.js";
import { guessedIn } from "./guessed-answers.js";
import { isListed } from "./close-opens.js";
import { gradedLink, takenBack } from "./graded.js";
import { FLOP_SIZES, sizeOn, tsolverPre } from "./trust.js";
import { CHART_SAY, chartHere } from "./tsolver.js";

const DOC = "recounted";
/**
 * Told once more when TSolver's chart becomes the standard before the flop (trust.js): of the answers first in and in the big blind against one raise, the spots that had grades until then, how many count (`of`) and how many
 * of them do not any more (`n`), because that chart says the opposite, gives no verdict or has no answer.
 */
const SWITCHED = "standard-chart";
export function switched(sessions) {
  const now = guessedIn(sessions);
  let [n, of] = [0, 0];
  for (const s of sessions) for (const a of s?.hands || []) {
    if (a?.s || !GRADES[a?.g] || !counts(a.g) || !/^pf\|/.test(String(a.k))) continue;
    const { line, players = 6 } = readPreKey(a.k) || {};
    const up = line?.findIndex((t) => t !== "f");
    if (!line || (up < 0 ? line.length > players - 3 : line.length !== players - 1 || !/^r/.test(line[up]) || line.slice(up + 1).some((t) => t !== "f"))) continue;
    of++;
    if (now(a)) n++;
  }
  return { n, of };
}
function switchNote(after) {
  if (!tsolverPre() || !chartHere() || store.get("meta", SWITCHED)) return false;
  const { n, of } = switched(store.all("sessions"));
  if (!of) return false; // somebody new has nothing to unlearn
  const el = h("section.rc-note", { "aria-label": "A new chart before the flop" },
    h("h2", "Before the flop we now grade by another chart"),
    h("p", `It is TSolver's, and not our own any more. ${n ? `${count(n)} of your ${count(of)} earlier answers there ${n === 1 ? "does" : "do"} not count now, because the new chart grades them the other way or not at all. That is our change and not your mistake, so your score, level and plan can move although you play the same.` : "Your earlier answers all count as before."}`),
    h("details", h("summary", "What is different?"), h("p", CHART_SAY), h("p", "We chose to trust this chart. We did not test it ourselves. Some hands you learned here are played the other way now, so look at the opening hands again. A play that is wrong but costs next to nothing is called a small slip and gives half the points."),
      h("p", "Your earlier answers stay stored."), h("p", gradedLink())),
    h("button.btn", { type: "button", onclick: () => { store.put("meta", SWITCHED, { kind: SWITCHED, n, of, start: Date.now() }); el.remove(); after?.(); } }, "Got it"));
  return el;
}
/** How many answers counted by the rules of before (`of`), and how many of those do not by the rules of today (`n`). */
export function recounted(sessions) {
  const [was, now] = [guessedIn(sessions, 5), guessedIn(sessions)];
  let [n, of] = [0, 0];
  for (const s of sessions) for (const a of s?.hands || []) {
    if (!GRADES[a?.g] || !counts(a.g) || was(a) || (tsolverPre() && !a.s)) continue; // those before the flop are told by switchNote() then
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
  if (store.get("meta", DOC)) return switchNote(after);
  const sessions = store.all("sessions");
  const at = `${isListed()}|${tsolverPre()}|${sessions.length}|${sessions.reduce((t, s) => t + (s.hands?.length || 0), 0)}`;
  if (last.at !== at) last = { at, x: recounted(sessions) };
  const { n, of } = last.x;
  if (!n) return switchNote(after);
  const el = h("section.rc-note", { "aria-label": "Your earlier answers" },
    h("h2", n === 1 ? "One earlier answer no longer counts" : `${count(n)} of your ${count(of)} graded answers no longer count`),
    h("p", "They had grades that did not pass our check. That was our mistake, not yours. Your score, level, weaknesses and plan now rest on the others, so they can change today although you play the same."),
    h("details", h("summary", "Which ones, and what now?"),
      h("p", `${takenBack()} Right or wrong, answers there count for nothing, and your missed hands from there do not come back.${tsolverPre() ? "" : " The same goes for some hands before the flop, many of them first in from UTG, HJ and CO, where our chart is in doubt: with other ranges the answer changes, or our own count disagrees."}${sizesGone() ? " Where we called only the size of your bet wrong, that no longer counts either." : ""}`),
      h("p", "We deal no such hands for now. Your earlier answers stay stored, and they may count again if their grades come back."), h("p", gradedLink())),
    h("button.btn", { type: "button", onclick: () => { store.put("meta", DOC, { kind: DOC, n, of, start: Date.now() }); el.remove(); after?.(); } }, "Got it"));
  return el;
}
