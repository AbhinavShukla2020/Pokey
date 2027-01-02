// Told once, after the update of January 2027: grades for turns, rivers, some flops and some decisions before the flop were taken back, and the
// answers that had one count for nothing (guessed-answers.js). They stay stored. Home, Practice and Progress show it at the top until it is closed on one of them.
import { h } from "./util.js";
import * as store from "./store.js";
import { GRADES, counts } from "./model.js";
import { guessedIn } from "./guessed-answers.js";
import { isListed } from "./close-opens.js";
import { FLOP_OPENERS, FLOP_SIZES, canGrade, lateShut, lateVotes, openerShut, sizeOn } from "./trust.js";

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
const either = (l, word = "or") => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} ${word} ${l.at(-1)}`);
const cap = (t) => t && t[0].toUpperCase() + t.slice(1);
/** Which kinds of spots have lost their grades, asked of the switches themselves (trust.js), so that it stays true when one of them comes back. */
export function takenBack() {
  const late = [[2, true, "turns"], [3, false, "rivers with no bet yet"], [3, true, "rivers facing a bet"]].filter(([s, facing]) => lateShut(s, facing) || lateVotes(s, facing)).map(([s, facing, name]) => (lateVotes(s, facing) ? `most ${name}` : name));
  const streets = (late.length === 3 && new Set(late.map((t) => t.startsWith("most"))).size === 1 ? [`${late[0]} and rivers`] : late);
  const [off, on] = [true, false].map((x) => Object.keys(FLOP_OPENERS).filter((who) => who !== "other" && openerShut(who) === x).map((who) => who.toUpperCase()));
  const other = openerShut("other");
  const flops = other && off.length ? `most flops${on.length ? ` except after a raise from ${either(on)}` : ""}` : off.length ? `flops after a raise from ${either(off)}` : other && "flops of less common pots";
  const none = (line, n) => !canGrade(line.split(" ").filter(Boolean), n);
  const [limper, caller, three, four, one, blinds] = ["c", "r2.5 c", "f f f r2.5 f r10", "f f f r2.5 f r10 r22", "f f f r2.5", "f f f f"].map((l) => none(l));
  const few = none("f", 4);
  // Nearly all of it gone is said shorter by what is left.
  const left = limper && caller && three && four && one && !none("f f f") && !none("f f f r2.5 f");
  const spots = [limper && "a limper", caller && "a caller", three && "a 3-bet", four && "a 4-bet", one && "a raise when you are not in the big blind", blinds && "only the blinds left"].filter(Boolean);
  const pre = left ? `before the flop everything but opening the pot and defending the big blind against one raise${few ? ", at tables of six or more" : ""}` : spots.length > 0 && `before the flop most spots with ${either(spots)}`;
  const all = [streets.length > 0 && `${either(streets, "and")} against one player`, flops, pre, !left && few && "tables of fewer than six"].filter(Boolean);
  return `${cap(all.length > 2 ? `${all.slice(0, -1).join(", ")}, and ${all.at(-1)}` : either(all, "and"))}.`;
}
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
      h("p", `${takenBack()} Right or wrong, answers there count for nothing, and your missed hands from there do not come back. So do answers with a few single hands where our chart and our own count disagree.${sizesGone() ? " Where we called only the size of your bet wrong, that no longer counts either." : ""}`),
      h("p", "We deal no such hands for now. Your earlier answers stay stored, and they may count again if their grades come back.")),
    h("button.btn", { type: "button", onclick: () => { store.put("meta", DOC, { kind: DOC, n, of, start: Date.now() }); el.remove(); after?.(); } }, "Got it"));
  return el;
}
