// The quiet way into the skill test, for the front of Practice and for Progress. Apart from skill-view.js, so that neither has to load the test to show it.
import { h } from "./util.js";
import { go, icon } from "./app.js";
import * as store from "./store.js";
import { LATE_PARTS, lateState } from "./trust.js";
import { LENGTH, LEVELS, PARTS, answersOf, levelOf, standing, testsOf } from "./skill-test.js";

const date = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const lower = (t) => t[0].toLowerCase() + t.slice(1);
/** Almost half of the test is turns and rivers, and its levels were set with them. While any of those has no grades (LATE_PARTS in trust.js) it is not offered: with flops in their place the levels would mean nothing. */
export const skillShut = () => Object.keys(LATE_PARTS).some((p) => lateState(p) === "off");
export const SKILL_SHUT = "The skill test waits until turns and rivers can be graded again.";
export const tests = () => testsOf(store.all("meta"));

/** The level in a few words: one name, or from which to which. */
export const levelName = (l) => (l.low === l.high ? LEVELS[l.low].name : `${LEVELS[l.low].name} to ${lower(LEVELS[l.high].name)}`);
/** The card on the front of Practice and in Progress: [title, line]. */
export function cardWords() {
  const { done, open } = tests();
  if (open) return ["Skill test", `Part ${standing(open).part + 1} of ${PARTS} is waiting for you.`];
  const last = done[0];
  const l = last && levelOf(answersOf(last));
  return ["Skill test", last ? `${l ? levelName(l) : "Taken"}, ${date(last.end)}.` : `How good are you, honestly? ${LENGTH} hands in ${PARTS} parts.`];
}
export const skillRow = (cls = "") => {
  if (skillShut()) return null;
  const [t, w] = cardWords();
  return h("button.morerow.tz-row" + cls, { type: "button", onclick: () => go("practice", { mode: "skill" }) }, h("span", h("b", t), h("small", w)), icon("next"));
};
