// "Your reasons" in Progress: what reasoning.js found, with the player's own hands as proof.
import { drillShut } from "./trust.js";
import { h } from "./util.js";
import { PLAYS, SIZE_ASK, kindSay, overall, proofSay, sizingSay, sizingTitle } from "./reasoning.js";

/** The line on the closed row. */
export const reasoningSay = (r) => (r.lead ? r.lead.title : !r.given ? "Right play, wrong reason? Practice can check why you do it" : r.plays >= PLAYS ? overall(r)[0] : "Too few checked so far to say anything");

/** act: {example(answer, label) -> element, on: does Practice ask for reasons, start()} */
export function reasoningView(r, act) {
  const ask = !act.on && h("button.btn", { type: "button", onclick: act.start }, "Ask me why in Practice");
  if (!r.given) return h("div.stackv", h("p", "A right play for a wrong reason counts as right, and it can still cost you later. Practice can ask why before it shows the answer. Your reason is then checked against the solver's data, and what keeps going wrong shows here."), act.on ? h("p.soft", "It is on. No reason is stored yet.") : ask);
  const [first, ...rest] = overall(r);
  const one = (k) => h("div.stackv.pg-reason", h("p.pg-tag", { class: k.sure ? "sure" : "early" }, k.sure ? "A habit" : "Worth watching, not proven"), h("h3", k.title), h("p", k.truth), h("p", h("b", "Ask yourself: "), k.ask), h("p.soft", kindSay(k)),
    k.proof.length > 0 && h("details.pg-ways", h("summary", h("span", k.proof.length === 1 ? "One of your hands" : "Your hands")), k.proof.map((p) => h("div.stackv", act.example(p.a, proofSay(p)) || h("p", proofSay(p))))));
  return h("div.stackv", h("p", h("b", first), rest.length > 0 && ` ${rest.join(" ")}`),
    r.kinds.length ? r.kinds.slice(0, 3).map(one) : r.plays >= PLAYS && h("p", "No kind of wrong reason comes back often enough to name one."),
    h("p.soft", `Only reasons given before the answer and checked by the solver's data count.${r.open ? ` In ${r.open} of ${r.given} answers the data could not tell, so they count neither way.` : ""}`), ask);
}

/** Turns have no grades now (LATE_PARTS in trust.js), and so no sizes. */
const shut = () => drillShut("how-much");
/** "Your bet sizes": the line on the closed row, and what is behind it. act: {example(answer, label), sizeless: does the player answer without sizes, drill: starts "How much to bet", or null} */
export const sizesSay = (s) => (shut() ? "Not checked for now" : s.lead ? sizingTitle(s.lead) : !s.of ? "Do you bet too big or too small? Nothing checked yet" : `${s.wrong} of ${s.of} right turn bets had a wrong size`);
export function sizesView(s, act) {
  const k = s.kinds[0];
  if (shut()) return h("div.stackv", h("p", "Your bet sizes are not checked for now. This went by turn bets, and turns get no grades while we check them again."));
  return h("div.stackv",
    !s.of ? h("p", "When you bet the turn, the size gets its own verdict. What you do again and again shows here.")
      : k ? h("div.stackv.pg-reason", h("p.pg-tag", { class: k.sure ? "sure" : "early" }, k.sure ? "A habit" : "Worth watching, not proven"), h("h3", sizingTitle(k)), h("p", h("b", "Ask yourself: "), SIZE_ASK[k.id]), h("p.soft", sizingSay(k)),
        h("details.pg-ways", h("summary", h("span", k.proof.length === 1 ? "One of your hands" : "Your hands")), k.proof.map((a) => act.example(a, ""))))
      : h("p", "You do not lean to big or small bets so far."),
    act.sizeless && h("p.soft", "You answer with \u201cAction only\u201d, so most of your bets have no size to check. \u201cExact sizes\u201d is in the practice settings."),
    h("p.soft", "Only right bets on the turn count, and only where the size could be judged. Flops are left out here, because no size is called wrong there. On the river no size is judged."),
    act.drill && h("button.btn", { type: "button", onclick: act.drill }, "Practise: how much to bet"));
}
