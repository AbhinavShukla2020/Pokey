// What beginner mode (beginner.js) shows: where the player stands, and words that explain themselves on a tap.
import { h } from "./util.js";
import * as store from "./store.js";
import { STEPS, NEED, OF, isBeginner, narrow, standing } from "./beginner.js";
import { NEW_FOR, cut } from "./beginner-words.js";
import { linkTerms } from "./glossary.js";

const go = (...a) => import("./app.js").then((m) => m.go(...a)); // late, so that this file runs without a page
const answered = () => store.all("sessions").reduce((n, s) => n + (s.hands?.length || 0), 0);
/** Poker words in these elements explain themselves on a tap. Nothing with the mode off. The simplest words only for the first few answers. */
export function explainWords(els) {
  if (!isBeginner()) return;
  const early = answered() <= NEW_FOR;
  linkTerms(els, { by: (t, seen) => cut(t, seen, early), onLesson: (lesson) => go("learn", { lesson }) });
}

/** "Step 1 of 4: Clear hands", or "" with the mode off. */
export const stepName = (at = standing()) => (isBeginner() ? `Step ${at.n} of ${STEPS.length}: ${at.step.name.toLowerCase()}` : "");
/** How far it is to the next step, in one sentence. */
export const stepSays = (at = standing()) => (!at.step.drills ? "The beginner steps are behind you. Hands get harder from here." : `${at.of ? `${at.right} of your last ${at.of} right. ` : ""}Harder hands come once ${NEED} of ${OF} are right.`);
/** Where the player stands, as a small panel: Practice and the end of a run show it. */
export function stepPanel() {
  if (!isBeginner()) return null;
  const at = standing();
  return h("section.bg-step", { "aria-label": "Your step" }, h("div.bg-bar", { "aria-hidden": "true" }, STEPS.map((s) => h("i", { class: s.n < at.n ? "done" : s.n === at.n ? "now" : "" }))),
    h("b", stepName(at)), h("p.soft", at.step.words), h("p.soft", stepSays(at)));
}
/** Watches one run: line(after an answer) says where the player stands, or that the next step has begun and why. */
export function stepWatch() {
  let was = standing().n;
  return (counted) => {
    if (!isBeginner()) return null;
    const at = standing();
    const up = at.n > was;
    was = at.n;
    if (up) return h("p.bg-up", { role: "status" }, h("b", `${stepName(at)}. `), `${NEED} right with no more than ${OF - NEED} wrong, so it gets harder. ${at.step.words}`);
    return counted && narrow() ? h("p.soft.bg-line", `${stepName(at)}. ${stepSays(at)}`) : null;
  };
}
